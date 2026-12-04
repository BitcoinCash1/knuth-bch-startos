#!/usr/bin/env python3
"""End-to-end: Pickaxe's SV2 Job Declaration client against BCH P2Pool.

Row p5052: Pickaxe (stratum-v2 serve --upstream <P2Pool> --job-declaration
full) declares templates from kth, its node, to BCH P2Pool on BCHN regtest.
It asks P2Pool for payout outputs on Requested Payout Outputs (0x5052) and
sends its scriptSig head, its --pool-tag as the operator name and kth's
subversion; P2Pool answers with the coinbase prefix: Pickaxe's head, then one
push of the tag P2Pool writes. SRI's mining_device mines on Pickaxe's SV2
port. The row passes when P2Pool credits a share and a block on BCHN pays
P2Pool's PPLNS split (jd_p2pool_e2e.pplns_verdict), and that block's
scriptSig is Pickaxe's head, then the tag "P2Poolv2", the operator OPERATOR,
"Knuth <version>" and the chain line P2Pool logs for its own jobs, then the
extranonce.

TEST ONLY: Pickaxe mines Mainnet and Chipnet, and has no regtest. Its node is
kth behind a JSON-RPC relay that answers getblockchaininfo with chain "chip"
and passes every other call and answer through unchanged, as
scripts/jd_pickaxe_e2e.py (test/pickaxe-jd-abla) does with BCHN. Regtest
stays far below Chipnet's fork block (115,252), the height from which Pickaxe
proves the chain by that block's hash. Pickaxe's own payout, which only its
solo fallback pays, is a Chipnet (bchtest) address with the regtest key hash
of the row's solo address. Pickaxe sends the pool login as given (with
",pickaxe-donation=0.00", which P2Pool ignores), so P2Pool gets row 25b's
regtest payout and share address.

Standard library only. Writes <out>/jd-pickaxe-p2pool-e2e.json.
"""

from __future__ import annotations

import json
import math
import os
import re
import shutil
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parent))
import jd_p2pool_e2e as base  # noqa: E402

ROW = os.environ.get("PX_ROW") or "p5052"
base.EVIDENCE["row"] = ROW
PICKAXE_SV2 = 3346
PICKAXE_SV1 = 3343
RELAY_PORT = 18460
PICKAXE_DIR = Path("/tmp/pickaxe-p2pool")
CONFIG = PICKAXE_DIR / "pool.json"
# command.rs status_path: the config's path with the extension sv2-status.json.
STATUS = PICKAXE_DIR / "pool.sv2-status.json"
# --pool-tag: under Job Declaration Pickaxe sends it as the operator name.
OPERATOR = "E2E Pool"
DEVICE_USER = "pickaxe-p2pool-e2e"
ACCEPT_WAIT = 300
# The device mines a block about every BLOCK_EVERY seconds (cap_hex): well
# inside the 20 minutes after which Pickaxe on Chipnet refreshes a template
# (template.rs stale_bits).
BLOCK_EVERY = 90
# Blocks with no credited share before the row gives up: about e^-7, 0.09%.
CREDIT_TAIL = 7

base.EVIDENCE.update({
    "pickaxe": {},
    "relay": {"calls": {}, "rewritten": 0, "chains_seen": [], "errors": []},
})
EVIDENCE = base.EVIDENCE
PICKAXE = None
RELAY_SERVER = None
RELAY_LOCK = threading.Lock()


# CashAddr (the BCH spec's encoding of a P2PKH key hash).
CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l"


def polymod(values: list[int]) -> int:
    generators = (0x98F2BC8E61, 0x79B76D99E2, 0xF33E5FB3C4, 0xAE2EABE2A8, 0x1E4F43E470)
    checksum = 1
    for value in values:
        top = checksum >> 35
        checksum = ((checksum & 0x07FFFFFFFF) << 5) ^ value
        for bit, generator in enumerate(generators):
            if (top >> bit) & 1:
                checksum ^= generator
    return checksum ^ 1


def to_5bit(data: bytes) -> list[int]:
    acc, bits, out = 0, 0, []
    for byte in data:
        acc = (acc << 8) | byte
        bits += 8
        while bits >= 5:
            bits -= 5
            out.append((acc >> bits) & 31)
    if bits:
        out.append((acc << (5 - bits)) & 31)
    return out


def p2pkh_cashaddr(prefix: str, hash160: bytes) -> str:
    data = to_5bit(bytes([0]) + hash160)
    checksum = polymod([ord(ch) & 31 for ch in prefix] + [0] + data + [0] * 8)
    digits = [(checksum >> (5 * (7 - i))) & 31 for i in range(8)]
    return prefix + ":" + "".join(CHARSET[d] for d in data + digits)


# The spec's own vector, so a wrong encoder fails here and not at Pickaxe.
assert p2pkh_cashaddr("bitcoincash", bytes.fromhex("76a04053bda0a88bda5177b86a15c3b29f559873")) \
    == "bitcoincash:qpm2qsznhks23z7629mms6s4cwef74vcwvy22gdx6a"


def chipnet_address(regtest_address: str) -> str:
    script = json.loads(base.cli("getaddressinfo", regtest_address))["scriptPubKey"]
    if not (script.startswith("76a914") and script.endswith("88ac") and len(script) == 50):
        base.fail(f"row {ROW}: {regtest_address} is not P2PKH ({script})")
    return p2pkh_cashaddr("bchtest", bytes.fromhex(script[6:46]))


# The node relay, Pickaxe's --node-rpc: kth's RPC with chain "chip".
def chipnet_answer(request: bytes, answer: bytes) -> bytes:
    """getblockchaininfo answers with chain "chip"; every other answer as is."""
    try:
        asked = json.loads(request)
        answered = json.loads(answer)
    except ValueError:
        return answer
    calls = asked if isinstance(asked, list) else [asked]
    ids = {json.dumps(call.get("id")) for call in calls
           if isinstance(call, dict) and call.get("method") == "getblockchaininfo"}
    with RELAY_LOCK:
        counts = EVIDENCE["relay"]["calls"]
        for call in calls:
            if isinstance(call, dict):
                method = str(call.get("method"))
                counts[method] = counts.get(method, 0) + 1
    if not ids:
        return answer
    replies = answered if isinstance(answered, list) else [answered]
    changed = False
    for reply in replies:
        if not isinstance(reply, dict) or json.dumps(reply.get("id")) not in ids:
            continue
        result = reply.get("result")
        if not isinstance(result, dict):
            continue
        chain = result.get("chain")
        with RELAY_LOCK:
            seen = EVIDENCE["relay"]["chains_seen"]
            if chain not in seen:
                seen.append(chain)
        if chain in ("regtest", "reg"):
            result["chain"] = "chip"
            changed = True
    if not changed:
        return answer
    with RELAY_LOCK:
        EVIDENCE["relay"]["rewritten"] += 1
    return json.dumps(answered).encode()


class NodeRelay(BaseHTTPRequestHandler):
    def do_POST(self) -> None:  # noqa: N802 (http.server's name)
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        headers = {"Content-Type": "application/json"}
        if self.headers.get("Authorization"):
            headers["Authorization"] = self.headers["Authorization"]
        request = Request(f"http://{base.KTH[0]}:{base.KTH[1]}/", body, headers)
        try:
            with urlopen(request, timeout=600) as response:
                status, raw = response.status, response.read()
        except HTTPError as error:
            status, raw = error.code, error.read() or b""
        except (URLError, OSError) as error:
            with RELAY_LOCK:
                errors = EVIDENCE["relay"]["errors"]
                if len(errors) < 50:
                    errors.append(f"{type(error).__name__}: {error}"[:300])
            self.send_error(502, "kth did not answer")
            return
        raw = chipnet_answer(body, raw)
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def log_message(self, *args) -> None:
        pass


def start_relay() -> None:
    global RELAY_SERVER
    RELAY_SERVER = ThreadingHTTPServer(("127.0.0.1", RELAY_PORT), NodeRelay)
    RELAY_SERVER.daemon_threads = True
    threading.Thread(target=RELAY_SERVER.serve_forever, daemon=True).start()


# Pickaxe.
def pickaxe_log_text() -> str:
    return base.read_text(base.OUT / "pickaxe-console.log")


def ensure_pickaxe() -> None:
    if PICKAXE is not None and PICKAXE.poll() is not None:
        base.fail(f"Pickaxe exited {PICKAXE.returncode}. log tail:\n" + base.tail(pickaxe_log_text(), 40))


def start_pickaxe(binary: str, payout: str, identity: str) -> str:
    """Starts Pickaxe at P2Pool and gives the authority key it prints for
    its own SV2 listener."""
    global PICKAXE
    PICKAXE_DIR.mkdir(parents=True, exist_ok=True)
    for stale in PICKAXE_DIR.glob("pool*"):
        stale.unlink()
    upstream = f"stratum2+tcp://127.0.0.1:{base.P2POOL_SV2}/{base.SV2_PUBLIC}"
    argv = [
        binary, "--chipnet", "--config", str(CONFIG), "--address", payout,
        "--node-rpc", f"http://{base.AUTH}:{base.AUTH}@127.0.0.1:{RELAY_PORT}",
        "--node-zmq", "off", "--no-update-check", "--no-tui",
        "stratum-v2", "serve",
        "--listen", f"127.0.0.1:{PICKAXE_SV2}", "--sv1-listen", f"127.0.0.1:{PICKAXE_SV1}",
        "--donation", "0", "--start-difficulty", "1",
        "--upstream", upstream, "--upstream-user", identity,
        "--job-declaration", "full", "--pool-tag", OPERATOR,
    ]
    EVIDENCE["pickaxe"]["argv"] = [arg.replace(f"{base.AUTH}:{base.AUTH}@", "") for arg in argv]
    env = os.environ.copy()
    env.setdefault("RUST_LOG", "info")
    PICKAXE = base.spawn(argv, base.OUT / "pickaxe-console.log", env)
    deadline = time.monotonic() + 180
    while time.monotonic() < deadline:
        ensure_pickaxe()
        for line in pickaxe_log_text().splitlines():
            line = line.strip()
            if not line.startswith("{") or '"authority"' not in line:
                continue
            try:
                started = json.loads(line)
            except ValueError:
                continue
            EVIDENCE["pickaxe"]["started"] = started
            key = started.get("authority")
            if not key:
                base.fail(f"Pickaxe printed no authority key: {line[:400]}")
            return key
        time.sleep(1)
    base.fail("Pickaxe did not print its start line within 180s. log tail:\n" + base.tail(pickaxe_log_text(), 40))


def jd_client() -> dict:
    try:
        status = json.loads(STATUS.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return status.get("jd_client") or {}


def wait_accepted() -> dict:
    """Waits for P2Pool to accept a job Pickaxe declared."""
    deadline = time.monotonic() + ACCEPT_WAIT
    while time.monotonic() < deadline:
        ensure_pickaxe()
        base.ensure_kth()
        base.ensure_p2pool()
        client = jd_client()
        if int(client.get("custom_jobs") or 0) > 0 and client.get("state") == "active":
            return client
        time.sleep(1)
    base.fail(
        f"row {ROW}: P2Pool accepted no job Pickaxe declared within {ACCEPT_WAIT}s. "
        f"jd_client: {json.dumps(jd_client())}\nP2Pool: "
        + "; ".join(base.matching_lines(base.p2pool_log_text(),
                                        ("Rejected", "refus", "invalid", "0x5052", "payout"), 10))
        + "\nPickaxe log tail:\n" + base.tail(pickaxe_log_text(), 30)
    )


def fresh_tip(funder: str) -> int:
    """One more block on BCHN A, and kth on it. Pickaxe on Chipnet refreshes
    a template whose parent is over 20 minutes old (template.rs stale_bits),
    and the setup can take that long."""
    base.bitcoin_cli(base.BCHN_DIR, base.BCHN[1], ["generatetoaddress", "1", funder], timeout=120)
    target = int(base.cli("getblockcount"))
    deadline = time.monotonic() + 120
    while (base.kth_height() or 0) < target:
        base.ensure_kth()
        if time.monotonic() > deadline:
            base.fail(f"row {ROW}: kth did not reach height {target}")
        time.sleep(1)
    return target


def script_pushes(script: bytes, start: int) -> list[tuple[int, int, bytes]]:
    """(offset, opcode, data) of each push from `start`, up to the first
    byte that is not a push."""
    found = []
    i = start
    while i < len(script):
        op = script[i]
        if op == 0 or op == 0x4F or 0x51 <= op <= 0x60:
            found.append((i, op, b""))
            i += 1
        elif 1 <= op <= 0x4B:
            found.append((i, op, script[i + 1:i + 1 + op]))
            i += 1 + op
        elif op == 0x4C and i + 1 < len(script):
            size = script[i + 1]
            found.append((i, op, script[i + 2:i + 2 + size]))
            i += 2 + size
        else:
            break
    return found


def require_pickaxe_tag(block: dict) -> dict:
    """The PPLNS block's scriptSig: Pickaxe's head (the height push and any
    pushes of the node's flags), then one push of P2Pool's tag, then the
    extranonce."""
    script = bytes.fromhex(block["script_sig"])
    height = base.height_push(block["height"])
    where = f"block {block['height']} scriptSig {script.hex()}"
    if not script.startswith(height):
        base.fail(f"{where} does not start with the height push {height.hex()}")
    tag_at = None
    for offset, op, data in script_pushes(script, len(height)):
        if 1 <= op <= 0x4B and data.startswith(base.TAG_MARKER):
            tag_at = (offset, data)
            break
    if tag_at is None:
        base.fail(f"{where} has no push of P2Pool's tag after the height")
    offset, tag = tag_at
    head = script[:offset]
    extranonce = script[offset + 1 + len(tag):]
    lines = tag.split(base.TAG_SEPARATOR)
    chain = base.pool_chain_line()
    texts = [line.decode("utf-8", "replace") for line in lines]
    checks = {
        "head_within_23_bytes": len(head) <= base.MAX_SCRIPT_HEAD,
        "tag_within_64_bytes": len(tag) <= base.MAX_TAG,
        "four_lines": len(lines) == 4,
        "marker": lines[0] == base.TAG_MARKER,
        "operator_line": len(lines) > 1 and lines[1] == OPERATOR.encode(),
        "knuth_node_line": len(lines) > 2 and re.fullmatch(rb"Knuth \S+", lines[2]) is not None,
        "pool_chain_line": len(lines) > 3 and lines[3] == chain.encode(),
        "extranonce_follows": len(extranonce) > 0,
    }
    found = {
        "script_sig": script.hex(),
        "head": head.hex(),
        "head_pushes": [data.hex() for _, _, data in script_pushes(head, 0)],
        "tag_lines": texts,
        "pool_chain_line": chain,
        "extranonce_bytes": len(extranonce),
        "checks": checks,
    }
    if not all(checks.values()):
        base.fail(f"{where}: P2Pool's tag is not as expected: {json.dumps(found)}")
    base.progress(f"row {ROW}: block {block['height']} carries Pickaxe's head {head.hex()} "
                  f"and P2Pool's tag {' | '.join(texts)}")
    return found


def machine() -> dict:
    """Free disk and memory, and the largest files the row writes: run
    47352178616 was stopped with SIGTERM after 8 minutes of mining and
    left nothing else behind."""
    usage = shutil.disk_usage("/")
    available = None
    try:
        for line in Path("/proc/meminfo").read_text(encoding="utf-8").splitlines():
            if line.startswith("MemAvailable:"):
                available = int(line.split()[1]) // 1024
    except OSError:
        pass
    files = []
    for folder in (base.OUT, base.DATA, PICKAXE_DIR):
        try:
            files += [(path.stat().st_size, str(path)) for path in folder.rglob("*") if path.is_file()]
        except OSError:
            continue
    largest = sorted(files, reverse=True)[:3]
    return {"disk_free_gb": round(usage.free / 1e9, 1), "mem_available_mb": available,
            "largest_mb": [f"{size / 1e6:.0f} {name}" for size, name in largest]}


def cap_hex(difficulty: float) -> str:
    """MINING_DEVICE_TARGET_CAP (scripts/patch_mining_device.py) for
    `difficulty`, at P2Pool's 2^32 hashes per difficulty: little-endian hex.

    TEST ONLY. Pickaxe gives a device the block target whenever it is easier
    than the share target (channel.rs settle), and about every second hash
    meets regtest's, so an uncapped device sends a block for nearly every
    hash: run 47358500842 logged 3.3 GB a minute and Pickaxe pushed 3058
    blocks to P2Pool in two minutes. The device's max_target cannot hold it
    back: Pickaxe refuses a device whose max_target is harder than the block
    target (max-target-out-of-range)."""
    target = (1 << 224) * 10**9 // max(1, round(difficulty * 10**9))
    return min(target, (1 << 256) - 1).to_bytes(32, "little").hex()


def ensure_on_bchn(height: int, wait: int = 20) -> dict:
    """jd_p2pool_e2e.ensure_on_bchn, and when BCHN holds an equal-work
    sibling of kth's block, BCHN's preciousblock on kth's.

    TEST ONLY. A PushSolution names no job, so P2Pool rebuilds it from the
    newest of the client's declarations on that parent whose header meets
    the target (session.rs push_solution). About every second header meets
    regtest's, so with two declarations on one parent P2Pool can submit a
    valid block Pickaxe never mined. BCHN keeps the first of the two
    equal-work blocks, and Pickaxe waits for P2Pool's node to follow its own
    ("the pool's node is on another block"; run 47358500842, block 107). On
    a real network the next block settles it; nothing else mines here, so
    the row settles it for kth's block and records the sibling."""
    kth_hash, error = base.call(base.KTH, "getblockhash", height)
    if error or not kth_hash:
        base.fail(f"kth has no block at height {height}: {error}")
    deadline = time.monotonic() + wait
    while time.monotonic() < deadline:
        if base.bchn_hash(height) == kth_hash:
            return {"height": height, "hash": kth_hash, "path": "already on BCHN"}
        time.sleep(1)
    raw, error = base.call(base.KTH, "getblock", kth_hash, 0, timeout=max(60, wait))
    if error or not isinstance(raw, str) or not raw:
        base.fail(f"kth getblock {kth_hash} did not return raw hex: {error}")
    accepted, submit_error = base.call(base.BCHN, "submitblock", raw, timeout=max(60, wait))
    landed = {
        "height": height,
        "hash": kth_hash,
        "path": "submitblock",
        "submitblock": accepted if submit_error is None else submit_error,
    }
    got = base.bchn_hash(height)
    if got != kth_hash and accepted == "duplicate":
        _, precious_error = base.call(base.BCHN, "preciousblock", kth_hash, timeout=60)
        landed.update({"path": "preciousblock", "bchn_sibling": got,
                       "preciousblock_error": precious_error})
        EVIDENCE.setdefault("ties", []).append(dict(landed))
        base.progress(f"row {ROW}: BCHN held {got} at {height}, an equal-work sibling of "
                      f"kth's {kth_hash}; preciousblock on kth's")
        got = base.bchn_hash(height)
    if got != kth_hash:
        base.fail(
            f"BCHN did not accept kth block {height} {kth_hash}: "
            f"submitblock={landed['submitblock']!r} height_hash={got!r}"
        )
    return landed


base.ensure_on_bchn = ensure_on_bchn


def mine(device_bin: str, pubkey: str, solo: str) -> None:
    """Row 25b's mining loop (jd_p2pool_e2e.row25b), with the device on
    Pickaxe's SV2 port and capped (cap_hex)."""
    original = base.device_command

    def on_pickaxe(binary, key, cores, multiplier, port=PICKAXE_SV2, user=DEVICE_USER):
        return original(binary, key, cores, multiplier, port, user)

    base.device_command = on_pickaxe
    # The probe mines at difficulty 1 at the easiest.
    os.environ["MINING_DEVICE_TARGET_CAP"] = cap_hex(1.0)
    before_probe = int(base.cli("getblockcount"))
    printed = base.probe_hashrate(device_bin, pubkey, before_probe)
    multiplier, expected, margin = base.plan_multiplier(printed)
    EVIDENCE["hashrate"] = {
        "printed_mh_s": printed,
        "margin": round(margin, 4),
        "nominal_hashrate_multiplier": multiplier,
        "expected_seconds": round(expected, 1),
    }
    caught = base.kth_height()
    if caught is None:
        base.fail("kth RPC stopped answering after the hashrate probe")
    base.pull_blocks(before_probe, caught, "probe")
    before = base.kth_height()
    if before is None:
        base.fail("kth RPC stopped answering after the hashrate probe")
    EVIDENCE["heights"]["before_device"] = before
    budget, pool_difficulty = base.mine_budget(printed)
    EVIDENCE["hashrate"]["pool_difficulty"] = pool_difficulty
    EVIDENCE["hashrate"]["mine_budget_s"] = budget
    # Every device share is a block, and one in pool_difficulty /
    # cap_difficulty is also a P2Pool share.
    cap_difficulty = BLOCK_EVERY * (printed - 0.5) * 1_000_000 / base.DIFF1_HASHES
    easy_limit = max(base.EASY_BLOCK_LIMIT,
                     math.ceil(CREDIT_TAIL * max(pool_difficulty, 1.0) / cap_difficulty))
    EVIDENCE["hashrate"].update({
        "device_cap_difficulty": round(cap_difficulty, 4),
        "block_every_s": BLOCK_EVERY,
        "easy_block_limit": easy_limit,
    })
    base.progress(f"row {ROW}: measured {printed} MH/s, pool difficulty {pool_difficulty:g}, "
                  f"device capped at difficulty {cap_difficulty:.3g}, {easy_limit} blocks "
                  f"for a credited share, mining budget {budget}s")
    os.environ["MINING_DEVICE_TARGET_CAP"] = cap_hex(cap_difficulty)
    proc = base.start_device(base.device_command(device_bin, pubkey, None, multiplier),
                             base.OUT / "mining-device.log")
    cursor = before
    matched = None
    deadline = time.monotonic() + budget
    next_report = 0.0
    while time.monotonic() < deadline:
        base.ensure_kth()
        base.ensure_p2pool()
        ensure_pickaxe()
        if time.monotonic() >= next_report:
            next_report = time.monotonic() + 60
            client = jd_client()
            base.progress(
                f"row {ROW}: kth {base.kth_height()}, landed {cursor}, P2Pool shares "
                f"{EVIDENCE['p2pool']['shares_accepted_total']}, jd_client "
                + json.dumps({key: client.get(key) for key in
                              ("state", "custom_jobs", "refused", "forwarded", "accepted", "rejected",
                               "fallbacks", "last_error")})
                + f", {json.dumps(machine())}"
            )
        if proc.poll() is not None:
            base.fail("mining_device exited before a credited share and a PPLNS block. log:\n"
                      + base.read_text(base.OUT / "mining-device.log")[-2000:])
        shares = base.share_credit()
        height = base.kth_height() or before
        if shares == 0 and height > before + easy_limit:
            base.pull_blocks(cursor, before + easy_limit)
            base.fail(
                f"row {ROW}: Pickaxe's node connected {height - before} blocks while P2Pool's "
                "shares_accepted_total stayed 0, so Pickaxe forwarded none of the device's shares. "
                f"jd_client: {json.dumps(jd_client())}"
            )
        stop_at = cursor + easy_limit
        if shares == 0:
            stop_at = min(stop_at, before + easy_limit)
        cursor, blocks = base.pull_blocks(cursor, stop_at)
        for block in blocks:
            verdict = base.pplns_verdict(block, solo)
            block["pplns"] = verdict
            if verdict["match"] and matched is None:
                matched = block
        if shares > 0 and matched is not None:
            EVIDENCE["assertions"] = {
                "pool_accepted": True,
                "shares_accepted_total": EVIDENCE["p2pool"]["shares_accepted_total"],
                "accepted_work": EVIDENCE["p2pool"]["accepted_work"],
                "pplns_block": {"height": matched["height"], "hash": matched["hash"]},
                "metrics_sats_matched": matched["pplns"]["metrics_sats_matched"],
                "coinbase_tag": require_pickaxe_tag(matched),
            }
            base.progress(f"row {ROW}: share credited and block {matched['height']} pays the PPLNS split")
            return
        time.sleep(2)
    base.fail(
        f"row {ROW}: no credited share and PPLNS block within {budget}s "
        f"(shares_accepted_total={EVIDENCE['p2pool']['shares_accepted_total']}, "
        f"accepted_work={EVIDENCE['p2pool']['accepted_work']}). jd_client: {json.dumps(jd_client())}\n"
        "blocks:\n" + json.dumps(EVIDENCE["blocks"], indent=2)[:3000]
    )


def run() -> None:
    if ROW != "p5052":
        base.fail(f"PX_ROW must be p5052, got {ROW!r}")
    image = base.require_env("KTH_IMAGE")
    src = Path(base.require_env("KTH_SRC")).resolve()
    binary = base.find_kth(src)
    p2pool_bin = base.require_file(base.require_env("P2POOL_BIN"), "p2poolv2 binary")
    p2pool_cli = base.require_file(base.require_env("P2POOL_CLI"), "p2poolv2_cli binary")
    device_bin = base.require_file(base.require_env("KTH_MINING_DEVICE"), "mining_device binary")
    pickaxe_bin = base.require_file(base.require_env("PICKAXE_BIN"), "Pickaxe binary")
    EVIDENCE["pickaxe"]["commit"] = os.environ.get("PICKAXE_COMMIT")
    EVIDENCE["binaries"] = {"kth": binary, "p2pool": p2pool_bin, "p2pool_cli": p2pool_cli,
                            "mining_device": device_bin, "pickaxe": pickaxe_bin, "image": image}

    base.progress("starting BCHN regtest")
    base.start_bchn()
    addresses = [base.wallet_address() for _ in range(4)]
    if len(set(addresses)) != 4:
        base.fail(f"BCHN did not return four distinct addresses: {addresses}")
    funder, solo, payout, share_source = addresses
    base.progress("mining 101 blocks")
    base.bitcoin_cli(base.BCHN_DIR, base.BCHN[1], ["generatetoaddress", "101", funder], timeout=180)
    base.start_bchn_b()
    share = base.share_address(p2pool_cli, share_source)
    identity = f"{payout},p2p={share}"
    pickaxe_payout = chipnet_address(solo)
    EVIDENCE["addresses"] = {"funder": funder, "solo": solo, "payout": payout,
                             "share_source": share_source, "share": share,
                             "user_identity": identity, "pickaxe_payout": pickaxe_payout}

    EVIDENCE["settings"] = base.write_p2pool_config(payout)
    EVIDENCE["settings"]["user_identity"] = identity
    base.progress("starting P2Pool")
    base.start_p2pool(p2pool_bin, base.OUT / "p2pool.toml")
    base.progress("starting kth, Pickaxe's node")
    base.start_kth(image, src, binary, solo, None)
    start_relay()
    base.progress("starting Pickaxe")
    pubkey = start_pickaxe(pickaxe_bin, pickaxe_payout, identity)
    if not base.port_open(PICKAXE_SV2):
        base.fail(f"Pickaxe SV2 port {PICKAXE_SV2} is not accepting connections")
    EVIDENCE["heights"]["fresh_tip"] = fresh_tip(funder)
    base.progress(f"row {ROW}: waiting for P2Pool to accept a job Pickaxe declared")
    EVIDENCE["pickaxe"]["jd_client_accepted"] = wait_accepted()
    mine(device_bin, pubkey, solo)
    EVIDENCE["pickaxe"]["jd_client_end"] = jd_client()
    base.record_p2pool_api()
    EVIDENCE["heights"]["bchn_after"] = int(base.cli("getblockcount"))
    EVIDENCE["heights"]["kth_after"] = base.kth_height()
    EVIDENCE["ok"] = True
    EVIDENCE["error"] = None


def write_evidence() -> None:
    try:
        (base.OUT / "jd-pickaxe-p2pool-e2e.json").write_text(json.dumps(EVIDENCE, indent=2) + "\n",
                                                             encoding="utf-8")
    except OSError as error:
        print(f"could not write evidence: {error}", flush=True)


def main() -> None:
    if len(sys.argv) > 2:
        raise SystemExit("usage: jd_pickaxe_p2pool_e2e.py <output-directory>")
    base.OUT.mkdir(parents=True, exist_ok=True)
    write_evidence()
    try:
        run()
    except SystemExit as error:
        EVIDENCE["ok"] = False
        if str(error):
            EVIDENCE["error"] = str(error)
        raise
    except Exception as error:
        EVIDENCE["ok"] = False
        EVIDENCE["error"] = f"{type(error).__name__}: {error}"
        raise SystemExit(EVIDENCE["error"]) from error
    finally:
        try:
            EVIDENCE["pickaxe"].setdefault("jd_client_end", jd_client())
        except Exception as error:
            EVIDENCE["pickaxe"]["status_error"] = f"{type(error).__name__}: {error}"
        try:
            base.stop_process(PICKAXE)
        except Exception as error:
            EVIDENCE["pickaxe"]["stop_error"] = f"{type(error).__name__}: {error}"
        try:
            base.cleanup()
        except Exception as error:
            EVIDENCE["cleanup_error"] = f"{type(error).__name__}: {error}"
        if RELAY_SERVER is not None:
            RELAY_SERVER.shutdown()
        try:
            base.attach_logs()
            EVIDENCE["pickaxe_log_lines"] = base.matching_lines(
                pickaxe_log_text(),
                ("Job Declaration", "declar", "payout", "refus", "reject", "P2Pool",
                 "error", "Error", "listening", "fallback"),
            )
        except Exception as error:
            EVIDENCE["log_error"] = f"{type(error).__name__}: {error}"
        write_evidence()
        print(f"evidence: {base.OUT / 'jd-pickaxe-p2pool-e2e.json'}", flush=True)


if __name__ == "__main__":
    main()
