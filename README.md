<div align="center">
  <img src="icon.svg" alt="Knuth logo" width="21%" />
  <h1>Knuth</h1>
</div>

> **Upstream docs:** [github.com/k-nuth/kth](https://github.com/k-nuth/kth) · [kth.cash](https://kth.cash)
>
> Knuth is a high-performance Bitcoin Cash full node written in C++. This StartOS
> package mirrors the BCHN / BCHD / Flowee schema: per-network ports, optional
> JSON-RPC (v1.3.0+), Tor and I2P dependencies, and test-network data isolation
> under `/data/<network>/`.
>
> **This package runs a fork, not a Knuth release.** It builds
> [`CyberAshven/kth`](https://github.com/CyberAshven/kth/tree/start9/knuth-integration),
> which adds pull requests that Knuth has not merged. See
> [Limitations and Differences](#12-limitations-and-differences).
>
> The number before `:` is the upstream version reported by the binary, not
> its exact source. `KNUTH_COMMIT` in `Dockerfile` pins the source.

---

## Table of Contents

1. [Image and Container Runtime](#1-image-and-container-runtime)
2. [Volume and Data Layout](#2-volume-and-data-layout)
3. [Installation and First-Run Flow](#3-installation-and-first-run-flow)
4. [Default Networking](#4-default-networking)
5. [Configuration Management](#5-configuration-management)
6. [Network Access and Interfaces](#6-network-access-and-interfaces)
7. [Actions (StartOS UI)](#7-actions-startos-ui)
8. [Backups and Restore](#8-backups-and-restore)
9. [Health Checks](#9-health-checks)
10. [Dependencies](#10-dependencies)
11. [Default Overrides](#11-default-overrides)
12. [Limitations and Differences](#12-limitations-and-differences)
13. [What Is Unchanged from Upstream](#13-what-is-unchanged-from-upstream)
14. [Contributing](#14-contributing)
15. [Quick Reference for AI Consumers](#15-quick-reference-for-ai-consumers)

---

## 1. Image and Container Runtime

| Field | Value |
|---|---|
| **Image ID** | `knuth` |
| **Build** | `Dockerfile` builds a pinned commit of the `CyberAshven/kth` fork, which is not a Knuth release, with JSON-RPC, Stratum V2 (Template Provider, Noise, Mining, Job Declaration, failover and route-latency selection), SOCKS5 (Tor), I2P SAM, compact block filters (Neutrino), wallet/Electrum support and ZeroMQ, and copies its matching GCC runtime |
| **Architectures** | Native `x86_64`; `aarch64` and `riscv64` use StartOS emulation of that image (`emulateMissing`). They are not native ARM or RISC-V builds. |
| **Command** | `kth -c /data/kth.cfg --init_run --network <name>` |

The node build follows the upstream recipe in
[k-nuth/docker-images](https://github.com/k-nuth/docker-images) `kth/Dockerfile`, commit
`8a75ca809d2cb8b25d13c8f58a8b8ea0fc8a5b56`, with its pinned GCC 16.2 toolchain and
`rpc=jsonrpc` / `tests=False` Conan options (kth 1.6.0 and later need both), and builds
the pinned integration commit `6c811660e435d88e121a65a9dbbee5e308aaee01` of
`CyberAshven/kth` (`start9/knuth-integration`), described in
[Limitations and Differences](#12-limitations-and-differences). It is built
with `sv2=True`, `socks5=True`, `i2p=True`, `neutrino=True`,
`wallet=True` and `zmq=True` (`wallet` requires `neutrino`). The build stage upgrades
Conan to the newest 2.x release, as kth's own CI does (the pinned toolchain ships Conan
2.24.0, and kth 1.5.0 pulls `openssl/4.1.0`, whose recipe requires Conan 2.25 or later).
The build has no `hybrid_signatures`, so kth refuses to start with a
`fork.peano_activation_time` date. The package adds runtime utilities; it does not
patch the Knuth node or put anything between it and its RPC clients. `KTH_BUILD_JOBS` in
the environment caps the compile jobs of a local build; unset, the build uses every CPU.
The SDK is pinned to `@start9labs/start-sdk` 5.0.1.

---

## 2. Volume and Data Layout

| Volume Name | Mount Point | Purpose |
|---|---|---|
| `main` | `/data` | Config, store, and all chain data |
| `public` | — | `rpc/rpc.json`, for dependents to mount read-only |

**StartOS-managed files:**

| Path | Managed By | Purpose |
|---|---|---|
| `kth.cfg` | `knuth.conf` file model | Node INI config (v1.3.0 key names: `net.*`, `db.*`, `chain.*`, `node.*`, `rpc.*`) |
| `store.json` | `store.json` file model | network, rpcEnabled, credentials, IPC/UTXOZ/Tor/I2P/ZeroMQ flags |
| `rpc/rpc.json` (on `public`) | `rpc.json` file model | `network`, `fullySynced`, `rpcUser`, `rpcPassword`, copied from `store.json` |

**`rpc/rpc.json`** is kept current by an init handler that watches `store.json`, so a
network switch or a credential change reaches it at once. A dependent mounts `public`
read-only to learn the chain and the RPC login, without access to `main`; its schema is
the one Bitcoin Cash Node publishes.
`store.json` is unchanged, so dependents that still read it keep working.

`kth.cfg` and `store.json` are modelled loosely: a key set by hand that the model does
not name survives the package's next write. kth itself ignores unknown keys, so a
misspelled key falls back to kth's default without an error.

**Chain layout (same schema as BCHN/BCHD/Flowee):**

| Path | Network |
|---|---|
| `/data/blockchain` | mainnet chain DB |
| `/data/peers.dat` | mainnet hosts pool |
| `/data/testnet3`, `/data/testnet4`, `/data/scalenet`, `/data/chipnet`, `/data/regtest` | per-testnet chain + peers |

---

## 3. Installation and First-Run Flow

1. Seed `store.json` + `kth.cfg` (mainnet, RPC off, IPC/UTXOZ on, generated RPC creds).
2. Launch `kth -c /data/kth.cfg --init_run --network mainnet`.
3. Health: process liveness when RPC is off; native RPC + sync checks when RPC is on.
4. Enable JSON-RPC in Node Settings for clients that read blocks or request block templates.

**Upgrading from 1.4.x or older requires fresh chain data.** The UTXO-Z
database format changed in 1.4.0, and 1.5.0 moved kth to LMDB 1.0, which cannot
open an older database (kth exits with "Error opening LMDB environment: -30793").
Stop Knuth and run **Rebuild Blockchain Database** for the active network before
starting the new version, then allow a full download and validation. The action
preserves `kth.cfg`, network settings, and RPC credentials. Repeat the rebuild
before using any other network that still has an older database. A fresh
installation starts with an empty database and does not need this action.

---

## 4. Default Networking

| Transport | Default | How to Change |
|---|---|---|
| **Clearnet** | Enabled | StartOS interfaces |
| **Tor** | Off | Node Settings + Tor package |
| **I2P** | Off | Node Settings + I2Pd package |

---

## 5. Configuration Management

| Group | Settings |
|---|---|
| **Network** | mainnet / testnet3 / testnet4 / scalenet / chipnet / regtest — rewrites peer port, RPC port, `db.directory`, `net.hosts_file` (the peer port, `db.directory` and `net.hosts_file` are also reasserted on every start, because kth tells chipnet from testnet4 only by peer port 48333) |
| **Node Settings** | internal database format and size limit, connections, latency, verbose log, **JSON-RPC toggle**, **Stratum V2 Template Provider toggle**, **ZeroMQ Notifications toggle**, IPC, UTXOZ, Tor, I2P |

`db.db_mode` must match the format stored in each network’s internal database.
Changing it requires rebuilding any existing database in the old format.
`db.db_max_size` limits the internal LMDB database, not the block files.
Block retention is independent: only `db.prune_keep_blocks` controls it, and
Knuth keeps all blocks by default. Node Settings does not change this setting.

The Stratum V2 toggle (`sv2Enabled` in `store.json`, off by default) makes `main` write
`sv2.enabled=true`, `sv2.bind=::` and `sv2.port=3335` to `kth.cfg` on every start,
or `sv2.enabled=false` when it is off.

Tor Routing (`torEnabled` in `store.json`) writes `net.proxy=<OS IP>:<Tor SOCKS port>`
and `net.proxy_randomize=false` to `kth.cfg` on every start, and removes `net.proxy`
when the toggle is off. Peer connections share Tor circuits: Knuth dials 32 peers at a
time, and a separate circuit for each dial fills Tor's limit of 32 pending circuits, so
no peer connects. The proxy host is numeric (kth requires `IP:port`) and the
port comes from the Tor service bridge address. Knuth disables inbound TCP in
this mode; the package hides the Peer Interface until Tor Routing is off again.

I2P Routing (`i2pEnabled` in `store.json`) writes `net.i2psam=<OS IP>:<I2Pd SAM port>`
to `kth.cfg` when the I2Pd SAM binding is available, and omits it when the toggle
is off or the binding is absent. The port comes from `sam-multi` (internal port
7656), not a fixed external port. `net.i2p_accept_incoming` defaults to true, so the
node creates a destination and logs its `.b32.i2p` address on first connection.

ZeroMQ Notifications (`zmqEnabled` in `store.json`, off by default) writes
`zmq.pubhashblock`/`zmq.pubrawblock` for internal TCP port 28336 and
`zmq.pubhashtx`/`zmq.pubrawtx` for 28337, and removes those keys when the toggle
is off. Resolve the bridge address for the `zmq` and `zmq-tx` hosts to get the
assigned ports. Neither binding has a LAN interface.

The wallet support compiled into the node can be enabled by hand in `kth.cfg` with
`node.wallet_electrum = 127.0.0.1:<port>` (loopback only; refused on a pruned node).
It is not exposed by a package interface because kth refuses non-loopback listen
addresses.

Interfaces are refreshed when the selected network or an interface setting
changes. New RPC passwords use the operating system's cryptographic random
source. Existing credentials remain stable until the credential action rotates them.
Malformed or non-finite numeric config values use their declared defaults.

---

## 6. Network Access and Interfaces

| Interface | Port (mainnet) | Purpose | Condition |
|---|---|---|---|
| Peer | 8333 | P2P | When Tor Routing is off |
| JSON-RPC | 8332 | API | When `rpcEnabled` |
| Stratum V2 Template Provider (`sv2`) | 3335 (every network) | Template Distribution Protocol, unencrypted by default | When `sv2Enabled` |

Per-network peer/RPC ports match the shared BitcoinCash1 table (see Quick Reference).

---

## 7. Actions (StartOS UI)

| Action ID | Name | Group |
|---|---|---|
| `runtime-info` | Node Info | Info |
| `network-config` | Network | Configuration |
| `node-settings` | Node Settings | Configuration |
| `rpc-credentials` | RPC Credentials | Credentials |
| `delete-peer-list` | Delete Peer List | Maintenance (stopped only) |
| `delete-test-network-data` | Delete Test Network Data | Maintenance (stopped only; can wipe the active testnet) |
| `rebuild-chain-data` | Rebuild Blockchain Database | Maintenance (stopped only) |
| `autoconfig` | Auto-Configure | Hidden (cross-package) |

---

## 8. Backups and Restore

**Backed up:** the `main` volume holds `kth.cfg`, `store.json`, and the default
I2P and Stratum V2 key files for each network. The defaults live outside the
chain directories and survive rebuilds too. Keep custom key and certificate
paths outside those directories. The `public` volume is regenerated from
`store.json` after restore.

**Excluded:** chain directories, `peers.dat`, logs, and the temporary RPC cookie.
Restoring or deleting the selected chain clears its stored sync flag.

---

## 9. Health Checks

| Check | When | Method |
|---|---|---|
| **RPC** (daemon ready) | Always | `getblockchaininfo` when JSON-RPC is on; otherwise the `kth` process |
| **Blockchain Sync** | Always | Native `getblockchaininfo` validated height/hash; any gap behind headers stays loading. On public networks, a current positive peer count and readable recent tip are also required. A tip older than 3 hours (24 hours on scalenet) stays loading. Regtest has no peer or tip-age requirement. With RPC off or unreadable, sync is unverifiable and stays loading. |
| **Peer Connections** | Always | Knuth `Peers: n/m` status log, accepted only when its timestamp is less than 2 minutes old; missing or stale status stays loading. |
| **Tor** | Always | Optional — when Tor Routing is on, reports whether the Tor service is installed and running; outbound peer traffic uses its SOCKS5 proxy |
| **I2P** | Always | Optional — checks whether I2Pd is running and advertises its SAM binding; this does not prove that a peer connected |
| **Clearnet** | Always | Disabled under Tor Routing; otherwise outbound unless a public address is published |
| **Stratum V2** | Always | Disabled while the toggle is off; otherwise success once a socket listens on 3335 |
| **ZeroMQ** | Always | Disabled while the toggle is off; otherwise success once sockets listen on internal ports 28336 and 28337 |
| **UTXO-Z Storage** / **IPC / C-API** | Always | Knuth-specific capability rows |

The stored `fullySynced` flag records a successful check and is not proof of
current connectivity or synchronization.

---

## 10. Dependencies

| Package | Optional | Purpose |
|---|---|---|
| `tor` | yes (optional) | Declared in the package manifest and activated as a running dependency when **Node Settings → Tor Routing** is enabled. Outbound IP and onion peers use its SOCKS5 proxy; I2P uses SAM separately. |
| `i2pd` | yes (optional) | Declared in the package manifest (`>=3.0.0:4`) and activated as a running dependency when **Node Settings → I2P Routing** is enabled. Knuth connects to the `i2pd` package's SAM bridge (`sam-multi`, port 7656) for I2P peers. |

---

## 11. Default Overrides

| Setting | StartOS value | Reason |
|---|---|---|
| `--init_run` | always | init chain then run |
| `--network` | from store | v1.3.0 network select |
| `db.db_mode` | `full` | default internal database format |
| `rpc.enabled` | false | opt-in; credentials pre-generated |
| `rpc.bind` | `::` | kth serves the per-network RPC port to dependent containers itself |
| `net.hosts_file` | under `/data` | kth defaults to CWD `/` |
| `net.proxy` | Tor SOCKS `IP:port` when Tor Routing is on; absent otherwise | kth requires a numeric proxy host; Tor resolves peer hostnames |
| `net.i2psam` | I2Pd SAM `IP:port` when I2P Routing is on; absent otherwise | numeric SAM bridge address; I2P disabled when absent |
| `zmq.pub*` | `tcp://[::]:28336` (block) and `:28337` (tx) when ZeroMQ Notifications is on; absent otherwise | bridge-only listeners for dependent services |
| IPC / UTXOZ | true | capability flags for dependents |

---

## 12. Limitations and Differences

1. **The node is a fork with code that is not in any Knuth release.** The `Dockerfile` builds `CyberAshven/kth` commit `6c811660e435d88e121a65a9dbbee5e308aaee01`: Knuth `v1.11.0`, 4 later commits from upstream `master`, and 371 commits that upstream has not merged. They come from these `k-nuth/kth` pull requests, all still open on 2026-12-22. Some have changed since the commit was pinned:
   - Stratum V2: #807, #817, #832, #834, #835, #879, #1005, #1184
   - I2P: #808, #1129
   - Wallet support and compact block filters: #1087–#1091, #1093, #1160–#1162
   - JSON-RPC and mining RPC: #1007, #1009, #1083, #1169, #1181, #1183, #1185
   - ZeroMQ notifications: #1182
   - Header inclusion proofs: #805
   - Block validation, parking and pruning rules for the CHIP-2025-03 one-minute-block upgrade: #1107–#1110. Mainnet has no activation date set for it.

   The node still reports version 1.11.0.
2. **The build supports SV2 Noise, Mining Protocol, Job Declaration, failover and route-latency selection.** The package UI exposes the Template Provider toggle (`sv2.enabled`, `sv2.bind`, `sv2.port`); additional `sv2.*` keys (including `sv2.jd.*`, `sv2.noise` and `sv2.mining.*`) can be set by hand and survive package writes, matching the fork build.
3. **Synchronization requires JSON-RPC.** Native validated height/hash, fresh peer status, and tip time determine health. Raw block files and old log heights do not establish validation progress.
4. **gRPC not exposed** in this package.
5. **Tor and I2P routing are outbound-first.** Tor uses the SOCKS5 proxy (`net.proxy` / `net.proxy_randomize`) and inbound onion addresses are not exposed by this package. I2P uses the optional I2Pd package's SAM bridge (`net.i2psam`); knuth rejects a SAM address that is not a numeric IP and port.
6. **Wallet and Electrum support are compiled in but not exposed as an interface.** `node.wallet_electrum` accepts loopback addresses only; set it in `kth.cfg` for on-host use, not on a pruning node. ZeroMQ notifications are exposed bridge-only (ports 28336/28337), not on the LAN.
7. **JSON-RPC is kth's own.** Dependents talk to kth directly on the per-network RPC port. Supported clients read the chain by block hash or height, read the mempool, or request block templates (`getblocktemplate`, `getblocktemplatelight`). Knuth has no transaction ID index, so `getrawtransaction` requires a block hash for confirmed transactions, regardless of database format. Fulcrum and BCH Explorer look those up by ID alone and are not supported. After deleting RPC credentials, Knuth uses its local cookie for internal health checks.
8. **Database compatibility.** Knuth 1.4.0 and later cannot reuse a 1.3.x UTXO-Z database, and 1.5.0 and later cannot reuse a 1.4.x database (LMDB 1.0). Rebuild before starting them; automatic version builds do not make future database formats compatible.

---

## 13. What Is Unchanged from Upstream

- The package itself adds no patch, size cap, relay policy or consensus rule. What the fork changes is listed in [Limitations and Differences](#12-limitations-and-differences).
- Config key names and `db_mode` values from v1.3.0
- IPC/C-API and UTXOZ behavior

---

## 14. Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md)

`check-upstream.yml` checks the latest stable `k-nuth/kth` release daily on
`master`. Before editing pins, `scripts/auto-bump.sh` checks the requested binary
version and starts an isolated regtest JSON-RPC smoke test. It tries the official
image first and builds from the package's upstream recipe if the image cannot be
pulled. A failed check leaves the existing pins intact. Older releases never
downgrade the package.

After validation, the updater sets `ARG KNUTH_VERSION` and
`startos/versions/current.ts` to the new upstream release at revision `:0`, resets
`ALLOW_DOWNGRADE` to `false`, commits to `master`, and pushes with the
repository's `AUTO_BUMP_DEPLOY_KEY` deploy key (the ruleset blocks other direct
pushes); that push starts Tag and Release. A later daily run dispatches Tag and
Release again if the package release is still missing. Tag and Release
checks the binary/RPC again, builds the signed packages with the newest
`start-cli` (installed by `Start9Labs/start-technologies`' build environment), and
publishes the GitHub release without moving an existing tag to another commit. A
push or dispatch whose version already has a release ends without building, so
docs and CI changes on `master` do not fail it, and a dispatch that arrives during
a build waits instead of cancelling it. Package-only revisions remain a maintainer
decision. The schedule uses the workflow on `master`; PR changes do not activate
it before merge.

For a sideload artifact from a branch, run **Actions → Build → Run workflow** and
select the branch and target (`x86`, `arm`, `riscv`, or `all`). The manual job also
runs for draft PR branches and uploads `.s9pk` files with `SHA256SUMS`; it does not
publish a release. A successful package build is not live sync or mining proof.

---

## 15. Quick Reference for AI Consumers

```yaml
package_id: knuth-bch
upstream_repo: https://github.com/k-nuth/kth
package_repo: https://github.com/BitcoinCash1/knuth-bch-startos
command: [kth, -c, /data/kth.cfg, --init_run, --network, <name>]
networks:
  mainnet:  { peer: 8333,  rpc: 8332,  db: /data/blockchain, hosts: /data/peers.dat }
  testnet3: { peer: 18333, rpc: 18332, db: /data/testnet3 }
  testnet4: { peer: 28333, rpc: 28332, db: /data/testnet4 }
  scalenet: { peer: 38333, rpc: 38332, db: /data/scalenet }
  chipnet:  { peer: 48333, rpc: 48332, db: /data/chipnet }
  regtest:  { peer: 18444, rpc: 18443, db: /data/regtest }
config_keys_v1_3_0: [net.*, db.*, chain.*, node.*, rpc.*, log.*, sv2.*, zmq.*]
db_mode: [full, blocks, pruned]   # not full_indexed/normal
rpc_available: true               # built with rpc=jsonrpc; toggle must be on
sv2_template_provider: { port: 3335, default: off, encryption: none }  # built with sv2=True; failover/route-latency via sv2.jd.*
i2p: { toggle: i2pEnabled, dependency: i2pd, sam_host: sam-multi, sam_port: 7656 }  # built with i2p=True
tor: { toggle: torEnabled, dependency: tor, socks_port: 9050 }  # built with socks5=True
zmq: { toggle: zmqEnabled, block_port: 28336, tx_port: 28337, bridge_only: true }  # built with zmq=True
wallet_electrum: { key: node.wallet_electrum, loopback_only: true }  # built with neutrino=True, wallet=True
volumes:
  main: /data
  public: rpc/rpc.json for dependents; not backed up
public_rpc_json: { network, fullySynced, rpcUser, rpcPassword }
schema_reference: bitcoin-cash-node-startos
```
