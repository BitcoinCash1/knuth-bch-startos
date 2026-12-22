# Knuth

This package runs a pinned integration fork with features that are not yet in a
Knuth release. The upstream guides below describe Knuth; some features are
specific to this build.

## Documentation

- [Knuth upstream](https://github.com/k-nuth/kth) — source, releases, and operator docs
- [kth.cash](https://kth.cash) — project site
- [JSON-RPC (v1.3.0+)](https://github.com/k-nuth/kth/blob/master/docs/json-rpc.md) — methods including mining (`getblocktemplatelight` / `submitblocklight`)

## What you get on StartOS

- The **Knuth Bitcoin Cash node**, built from a fork with code that is **not yet in a Knuth release** (see [Limitations](#limitations))
- **P2P** (port follows the selected network; inbound TCP is off while Tor Routing is on)
- Optional **JSON-RPC**, served by Knuth itself
- The same multi-network layout as BCHN / BCHD / Flowee: mainnet under `/data/blockchain`, testnets under `/data/<network>/`
- Optional **Tor** package integration; outbound peer traffic uses Tor's SOCKS5 proxy
- Optional **I2P** package integration; connects to BCH peers over I2P through the I2Pd SAM bridge
- Optional **Stratum V2 Template Provider** on port 3335, off by default, with large-template support, TemplateLimits, pool failover and route-latency selection
- Optional **ZeroMQ Notifications** for local indexers and pools (bridge-only ports 28336/28337), off by default
- **Compact block filters** (Neutrino) and **wallet/Electrum** support compiled in

## Getting started

1. Start Knuth — Initial Block Download begins immediately on mainnet.
2. Watch the **Dashboard** health checks — the same rows as BCHN / BCHD / Flowee: **RPC**, **Blockchain Sync** (percent), **Peer Connections**, **Tor** (optional), **I2P** (optional), **Clearnet**, plus **Stratum V2** and **ZeroMQ** when enabled.
3. When a client needs RPC: **Config → Node Settings → JSON-RPC Server**, then **Actions → RPC Credentials**.

## Moving from Knuth 1.4.x or older

Knuth 1.4.0 changed the UTXO-Z database format, and Knuth 1.5.0 moved to LMDB
1.0, which cannot open an older database. So 1.5.0 and later need a fresh
blockchain database when you come from 1.4.x or older. For an existing
installation:

1. Stop Knuth.
2. Run **Actions → Rebuild Blockchain Database** for the active network.
3. Install or sideload the new package, then start Knuth and let it download and
   validate the chain again.

The rebuild deletes chain data for the selected network and preserves your
network settings and RPC credentials. Repeat it before using another network
that still has an older database. A fresh installation already has an empty
database. Keep a 1.4.x or older chain database out of restores into 1.5.0 or
later.

If Knuth stops right after starting with "Error opening LMDB environment:
-30793", its database is older than 1.5.0: stop it and rebuild as above.

To use Chipnet, select **Config → Network → chipnet** and enable JSON-RPC so the
dashboard can verify synchronization. Native x86_64 execution is available;
ARM64 and RISC-V packages emulate the x86_64 node.

## JSON-RPC

Off by default. Credentials are generated from a cryptographic random source at
install and stay stable until you rotate them. Enabling RPC or changing networks
refreshes the corresponding StartOS interface automatically.

| Network  | P2P   | RPC   |
|----------|-------|-------|
| mainnet  | 8333  | 8332  |
| testnet3 | 18333 | 18332 |
| testnet4 | 28333 | 28332 |
| scalenet | 38333 | 38332 |
| chipnet  | 48333 | 48332 |
| regtest  | 18444 | 18443 |

Use the **Interfaces** tab for the RPC endpoint. gRPC is not exposed.

RPC works for clients that read the chain by block hash or height, read the mempool,
or request block templates for mining. Knuth has no transaction ID index: to look up a
confirmed transaction with `getrawtransaction`, the client must pass the block hash as
well as the transaction ID, regardless of database format. **Fulcrum and BCH Explorer look
up transactions by ID alone, so they cannot use Knuth as their node.** Use Bitcoin Cash
Node or another supported node for them.

A service on this server that uses Knuth reads the selected network and the RPC
username and password that Knuth publishes for it; it has no access to Knuth's own
data. Changing the network or the RPC credentials reaches it automatically.

## Configuration

- **Network** — mainnet (default), testnet3, testnet4, scalenet, chipnet, regtest. Switches data directory, P2P port, and RPC port; node restarts automatically. Mainnet data is kept separately when you leave and return.
- **Node Settings** — database format, connections, logging, JSON-RPC, Stratum V2 Template Provider, ZeroMQ Notifications, UTXO-Z, IPC, Tor, I2P.

**Database Format** does not remove old blocks, even if you select **Pruned**.
The size limit applies to the internal database, not to the block files.
To change the format, stop Knuth first. Run **Rebuild Blockchain Database** for
an existing network database before using it with the new format.

## Stratum V2

Turn on **Node Settings → Stratum V2 Template Provider** to serve block templates to
Stratum V2 pools and job declarators on port 3335 (the same port on every network).
The **Stratum V2** row on the dashboard turns green once Knuth listens. The package
build includes BCH large-template support (`k-nuth/kth#879`), the TemplateLimits cap,
pool failover and route-latency selection (`sv2.jd.*`), coinbase-only-first templates,
SV2 Noise, Mining Protocol and Job Declaration; the UI exposes the Template Provider
toggle, and the other `sv2.*` keys can be set in `kth.cfg` if needed. Mining pools that
use JSON-RPC (`getblocktemplatelight` / `submitblocklight`) do not need it.

## Tor

**Tor is optional.** When Tor Routing is on, outbound IP and onion peers use
Tor's SOCKS5 proxy without falling back to a direct connection. Knuth does not
accept inbound TCP peers in this mode, and the Peer Interface is hidden. The
node can still connect to I2P peers through I2Pd if I2P Routing is also on.
Outgoing connections can share Tor circuits.

## I2P

**I2P is optional.** Its dependency on the **I2Pd** package becomes active when I2P
Routing is enabled. Knuth connects to I2Pd's SAM bridge and can dial `.b32.i2p`
BCH peers. On first connection it creates a destination and logs its `.b32.i2p`
address; share that address with other BCH operators as a
`net.peer = <address>.b32.i2p:0` entry. Incoming I2P peers are accepted by default. The **I2P** dashboard row reports whether I2Pd is running and
its SAM bridge is configured; the node's log reports when a session is ready.

## ZeroMQ

**ZeroMQ Notifications** is off by default. When enabled, Knuth publishes new block
tips and transactions using BCHN-compatible topics (`hashblock`, `rawblock`, `hashtx`,
`rawtx`) for local indexers and pools. The ports are bridge-only and never exposed
on the LAN; the **ZeroMQ** dashboard row turns green once both listeners are up.

## Wallet and Electrum

Compact block filters (`neutrino`) and the node's own wallet support (`wallet`) are
compiled in. The local Electrum listener is off by default and accepts only loopback
addresses; enable it in `kth.cfg` with `node.wallet_electrum = 127.0.0.1:50001` (not
on a pruned node). It is not exposed as a StartOS interface.

## Maintenance

- **Delete Peer List** — stop the service first, then run this to reset peer discovery and unban seeds. Stop now kills the node within 45 seconds.
- **Delete Test Network Data** — stop first, then wipe selected test-network chain data (including the network you are currently on). Mainnet is never touched.
- **Rebuild Blockchain Database** — stop first, then delete all chain databases for the active network and download the chain again. Network settings and RPC credentials are kept.
- **RPC Credentials** — username, password, port
- **Node Info** — runtime summary

## Limitations

- Sync health uses Knuth's validated block height and hash. Any gap behind headers
  stays loading. Public networks also require fresh peer status and a recent,
  readable tip. With JSON-RPC disabled, the node may run, but the dashboard cannot
  verify synchronization.
- Native execution is available on x86_64. ARM64 and RISC-V installations use
  emulation of the x86_64 image, which can substantially slow initial sync and
  signature validation.
- JSON-RPC is served by Knuth itself, with no proxy.
- **This node runs code that is not in a Knuth release.** It is built from the
  [CyberAshven/kth](https://github.com/CyberAshven/kth/tree/start9/knuth-integration)
  fork: Knuth 1.11.0 plus pull requests that Knuth has not merged. They add the I2P,
  ZeroMQ, wallet and larger Stratum V2 features, and they change block validation for
  the CHIP-2025-03 one-minute-block upgrade, which has no activation date on mainnet.
  The node still reports version 1.11.0.
- Wallet/Electrum support is loopback-only inside the container; I2P requires the
  I2Pd package, and ZeroMQ is bridge-only for other services on this server.
- After restore, Knuth re-syncs the blockchain. Its default I2P and Stratum V2
  identities survive backup and rebuild. If you set custom key or certificate
  paths, keep them outside a chain data directory.
- If Knuth exits with an incompatible LMDB database error, use **Rebuild
  Blockchain Database** before restarting it.

## Package updates

The BitcoinCash1 repository checks new stable upstream releases daily. A new
version must pass a binary-version check and a running JSON-RPC check before its
package version is updated and a release build is requested. The package
itself adds no transaction-size rule.

Maintainers can build a sideload package from **Actions → Build → Run workflow**.
Choose the branch and architecture target, then download its `.s9pk` and
`SHA256SUMS` artifact. ARM64 and RISC-V targets remain emulated. Future automatic
builds do not automatically erase an installed node's database or prove that a
future database format can be reused.
