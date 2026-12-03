#!/usr/bin/env python3
"""End-to-end: kth's SV2 Job Declaration client against a Pickaxe pool.

Row px: kth declares a Full-Template job with BCH large templates (0x4C54) and
Requested Payout Outputs (0x5052) to a Pickaxe public pool
(stratum-v2 serve --public --accept-job-declaration full). kth's mempool is
row 25c's from jd_p2pool_e2e.py: 100,000 spends, 18,700,000 bytes, that BCHN
A, the pool's node, never sees. Every one of them is missing at the pool, so
the pool must ask kth for all 100,000 before it can check the template.

Pickaxe before the change (dev at f6e66b9) asks for at most 2,048 at a time
for at most 16 requests, 32,768 in all, and then refuses the declaration with
missing-txs. Pickaxe after it asks for up to 65,535 at a time (U16 positions,
then ProvideMissingTransactions.Positions with U32 past 65,535) for as long as
each reply carries one, and accepts. PX_EXPECT names the outcome the Pickaxe
binary under test must show: refused or accepted.

TEST ONLY: Pickaxe mines Mainnet and Chipnet, and has no regtest. Its node here
is BCHN A behind a JSON-RPC relay that answers getblockchaininfo with chain
"chip" and passes every other call and answer through unchanged. Regtest stays
far below Chipnet's fork block (115,252), the height from which Pickaxe proves
the chain by that block's hash, so nothing else needs to change. The miner's
identity is a Chipnet (bchtest) address with a regtest key hash: the pool
checks the coinbase by its scripts, which are the same on both.

Standard library only. Writes <out>/jd-pickaxe-e2e.json.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parent))
import jd_p2pool_e2e as base  # noqa: E402

ROW = "px"
# BCHN A's relay floor keeps kth's spends out of the pool's node (row 25c).
base.LARGE_ROWS = (*base.LARGE_ROWS, ROW)
base.EVIDENCE["row"] = ROW
# kth's JD client dials P2POOL_SV2 for both of its upstreams; Pickaxe listens there.
PICKAXE_SV2 = base.P2POOL_SV2
RELAY_PORT = 18460
PICKAXE_DIR = Path("/tmp/pickaxe-jd")
CONFIG = PICKAXE_DIR / "pool.json"
# command.rs status_path: the config's path with the extension sv2-status.json.
STATUS = PICKAXE_DIR / "pool.sv2-status.json"
EXPECT = os.environ.get("PX_EXPECT", "").strip()

base.EVIDENCE.update({
    "pickaxe": {},
    "relay": {"calls": {}, "rewritten": 0, "errors": []},
})
EVIDENCE = base.EVIDENCE
PICKAXE = None
RELAY_SERVER = None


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


# The spec's own vector, so a wrong encoder fails here and not at the pool.
assert p2pkh_cashaddr("bitcoincash", bytes.fromhex("76a04053bda0a88bda5177b86a15c3b29f559873")) \
    == "bitcoincash:qpm2qsznhks23z7629mms6s4cwef74vcwvy22gdx6a"


def chipnet_address(regtest_address: str) -> str:
    script = json.loads(base.cli("getaddressinfo", regtest_address))["scriptPubKey"]
    if not (script.startswith("76a914") and script.endswith("88ac") and len(script) == 50):
        base.fail(f"row px: {regtest_address} is not P2PKH ({script})")
    return p2pkh_cashaddr("bchtest", bytes.fromhex(script[6:46]))


# The node relay.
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
        if isinstance(result, dict) and result.get("chain") == "regtest":
            result["chain"] = "chip"
            changed = True
    if not changed:
        return answer
    with RELAY_LOCK:
        EVIDENCE["relay"]["rewritten"] += 1
    return json.dumps(answered).encode()


RELAY_LOCK = threading.Lock()


class NodeRelay(BaseHTTPRequestHandler):
    def do_POST(self) -> None:  # noqa: N802 (http.server's name)
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        headers = {"Content-Type": "application/json"}
        if self.headers.get("Authorization"):
            headers["Authorization"] = self.headers["Authorization"]
        request = Request(f"http://{base.BCHN[0]}:{base.BCHN[1]}/", body, headers)
        try:
            with urlopen(request, timeout=600) as response:
                status, raw = response.status, response.read()
        except HTTPError as error:
            status, raw = error.code, error.read() or b""
        except (URLError, OSError) as error:
            with RELAY_LOCK:
                EVIDENCE["relay"]["errors"].append(f"{type(error).__name__}: {error}"[:300])
            self.send_error(502, "BCHN A did not answer")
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


def start_pickaxe(binary: str, fee_address: str) -> str:
    """Starts the pool and gives the authority key it prints."""
    global PICKAXE
    PICKAXE_DIR.mkdir(parents=True, exist_ok=True)
    for stale in PICKAXE_DIR.glob("pool*"):
        stale.unlink()
    argv = [
        binary, "--chipnet", "--config", str(CONFIG), "--address", fee_address,
        "--node-rpc", f"http://{base.AUTH}:{base.AUTH}@127.0.0.1:{RELAY_PORT}",
        "--node-zmq", base.ZMQ, "--no-update-check", "--no-tui",
        "stratum-v2", "serve", "--listen", f"127.0.0.1:{PICKAXE_SV2}",
        "--public", "--accept-job-declaration", "full",
    ]
    EVIDENCE["pickaxe"]["argv"] = [arg.replace(f"{base.AUTH}:{base.AUTH}@", "") for arg in argv]
    env = os.environ.copy()
    env.setdefault("RUST_LOG", "info")
    PICKAXE = base.spawn(argv, base.OUT / "pickaxe-console.log", env)
    base.P2POOL = PICKAXE  # base.cleanup stops it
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


def jd_status() -> dict:
    try:
        status = json.loads(STATUS.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    jd = status.get("jd_server") or {}
    full = jd.get("full_template") or {}
    return {
        "clients": jd.get("clients"),
        "tokens": jd.get("tokens"),
        "custom_jobs": jd.get("custom_jobs") or 0,
        "refused": jd.get("refused") or 0,
        "last_refusal": jd.get("last_refusal"),
        "declared": full.get("declared") or 0,
        "missing_rounds": full.get("missing_rounds") or 0,
        "validations": full.get("validations") or 0,
        "validator": full.get("validator"),
    }


def wait_status(seconds: int) -> dict:
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        ensure_pickaxe()
        status = jd_status()
        if status.get("validator"):
            return status
        time.sleep(1)
    base.fail(f"Pickaxe wrote no Full-Template JD status to {STATUS} within {seconds}s. log tail:\n"
              + base.tail(pickaxe_log_text(), 40))


def delta(after: dict, before: dict, key: str) -> int:
    return int(after.get(key) or 0) - int(before.get(key) or 0)


def run() -> None:
    if EXPECT not in ("refused", "accepted"):
        base.fail(f"PX_EXPECT must be refused or accepted, got {EXPECT!r}")
    image = base.require_env("KTH_IMAGE")
    src = Path(base.require_env("KTH_SRC")).resolve()
    binary = base.find_kth(src)
    pickaxe_bin = base.require_file(base.require_env("PICKAXE_BIN"), "Pickaxe binary")
    EVIDENCE["expect"] = EXPECT
    EVIDENCE["pickaxe"]["commit"] = os.environ.get("PICKAXE_COMMIT")
    EVIDENCE["binaries"] = {"kth": binary, "pickaxe": pickaxe_bin, "image": image}

    base.progress("starting BCHN regtest")
    base.start_bchn()
    addresses = [base.wallet_address() for _ in range(3)]
    if len(set(addresses)) != 3:
        base.fail(f"BCHN did not return three distinct addresses: {addresses}")
    funder, solo, miner = addresses
    base.progress("mining 101 blocks")
    base.bitcoin_cli(base.BCHN_DIR, base.BCHN[1], ["generatetoaddress", "101", funder], timeout=180)
    base.fund_large_mempool(funder)
    base.start_bchn_b()
    identity = chipnet_address(miner)
    fee = chipnet_address(funder)
    EVIDENCE["addresses"] = {"funder": funder, "solo": solo, "miner": miner,
                             "user_identity": identity, "pool_fee_address": fee}

    start_relay()
    base.progress("starting Pickaxe")
    key = start_pickaxe(pickaxe_bin, fee)
    if not base.port_open(PICKAXE_SV2):
        base.fail(f"Pickaxe SV2 port {PICKAXE_SV2} is not accepting connections")
    EVIDENCE["pickaxe"]["status_at_start"] = wait_status(120)

    base.progress("starting kth")
    base.SV2_PUBLIC = key
    base.start_kth(image, src, binary, solo, identity)
    EVIDENCE["kth_authority_public_key"] = base.authority_key()

    base.progress("row px: waiting for Pickaxe to accept a small declared template")
    deadline = time.monotonic() + 180
    while not base.ACCEPTED.search(base.kth_log_text()):
        base.ensure_kth()
        ensure_pickaxe()
        if time.monotonic() > deadline:
            line = base.fallback_line(base.kth_log_text())
            base.fail("row px: Pickaxe accepted no template kth declared within 180s, before the large "
                      "mempool. " + (f"fallback: {line}" if line else "no fallback line either")
                      + "\nPickaxe: " + json.dumps(jd_status()))
        time.sleep(1)
    EVIDENCE["pickaxe"]["status_small"] = jd_status()

    EVIDENCE["large_mempool"] = base.fill_large_mempool(funder)
    accepted_before = len(base.ACCEPTED.findall(base.kth_log_text()))
    before = jd_status()
    EVIDENCE["pickaxe"]["status_before_large"] = before
    EVIDENCE["large_mempool"]["declaration_tip"] = base.empty_tip("the pool has the declaration")
    base.progress(f"row px: kth declares {EVIDENCE['large_mempool']['spends']} missing transactions; "
                  f"expecting Pickaxe to have {EXPECT} them")
    started = time.monotonic()
    outcome = None
    while outcome is None:
        base.ensure_kth()
        ensure_pickaxe()
        now = jd_status()
        if delta(now, before, "refused") > 0:
            outcome = "refused"
        elif len(base.ACCEPTED.findall(base.kth_log_text())) > accepted_before \
                and delta(now, before, "missing_rounds") > 0:
            outcome = "accepted"
        elif time.monotonic() - started > 900:
            base.fail("row px: Pickaxe neither accepted nor refused the large declaration within 900s. "
                      + json.dumps(now))
        else:
            time.sleep(2)
    seconds = round(time.monotonic() - started, 1)
    time.sleep(3)  # the status file is written every second
    after = jd_status()
    EVIDENCE["pickaxe"]["status_after_large"] = after
    result = {
        "outcome": outcome,
        "seconds": seconds,
        "missing_requests": delta(after, before, "missing_rounds"),
        "node_checks": delta(after, before, "validations"),
        "refused": delta(after, before, "refused"),
        "last_refusal": after.get("last_refusal"),
        "custom_jobs": delta(after, before, "custom_jobs"),
    }
    EVIDENCE["large_declaration"] = result
    base.progress(f"row px: {json.dumps(result)}")
    if outcome != EXPECT:
        base.fail(f"row px: expected Pickaxe to have {EXPECT} the declaration, it {outcome} it: "
                  + json.dumps(result))
    if EXPECT == "refused":
        if after.get("last_refusal") != "missing-txs" or result["missing_requests"] != 16:
            base.fail("row px: the refusal is not the fixed cap (missing-txs after 16 requests): "
                      + json.dumps(result))
    else:
        if result["refused"] != 0 or result["missing_requests"] < 2 or result["node_checks"] < 1:
            base.fail("row px: the acceptance did not ask for every missing transaction and check "
                      "the template with the node: " + json.dumps(result))
    EVIDENCE["ok"] = True
    EVIDENCE["error"] = None


def write_evidence() -> None:
    try:
        (base.OUT / "jd-pickaxe-e2e.json").write_text(json.dumps(EVIDENCE, indent=2) + "\n",
                                                      encoding="utf-8")
    except OSError as error:
        print(f"could not write evidence: {error}", flush=True)


def main() -> None:
    if len(sys.argv) > 2:
        raise SystemExit("usage: jd_pickaxe_e2e.py <output-directory>")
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
            base.cleanup()
        except Exception as error:
            EVIDENCE["cleanup_error"] = f"{type(error).__name__}: {error}"
        if RELAY_SERVER is not None:
            RELAY_SERVER.shutdown()
        try:
            base.attach_logs()
            EVIDENCE["pickaxe_log_lines"] = base.matching_lines(
                pickaxe_log_text(),
                ("Job Declaration", "declar", "missing", "refus", "validateblocktemplate",
                 "error", "Error", "listening"),
            )
        except Exception as error:
            EVIDENCE["log_error"] = f"{type(error).__name__}: {error}"
        write_evidence()
        print(f"evidence: {base.OUT / 'jd-pickaxe-e2e.json'}", flush=True)


if __name__ == "__main__":
    main()
