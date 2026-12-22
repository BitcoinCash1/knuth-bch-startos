# Knuth

Knuth is a high-performance Bitcoin Cash full node written in C++. This page covers
what is specific to running it on StartOS once it is installed.

## Documentation

- [Knuth upstream](https://github.com/k-nuth/kth) — source, releases, and operator docs
- [kth.cash](https://kth.cash) — project site
- [JSON-RPC (v1.3.0+)](https://github.com/k-nuth/kth/blob/master/docs/json-rpc.md) — methods including mining (`getblocktemplatelight` / `submitblocklight`)

## What you get on StartOS

- The **Knuth Bitcoin Cash node**, built from a fork with code that is **not yet in a Knuth release** (see [Limitations](#limitations))
- **P2P** (port follows the selected network)
- Optional **JSON-RPC**, served by Knuth itself
- The same multi-network layout as BCHN / BCHD / Flowee: mainnet under `/data/blockchain`, testnets under `/data/<network>/`
- Optional **Tor** package integration; outbound peer traffic uses Tor's SOCKS5 proxy
- Optional **I2P** package integration; connects to BCH peers over I2P through the I2Pd SAM bridge
- Optional **Stratum V2 Template Provider** on port 3335, off by default, with large-template support, TemplateLimits, pool failover and route-latency selection
- Optional **ZeroMQ Notifications** for local indexers and pools (bridge-only ports 28336/28337), off by default
- **Compact block filters** (Neutrino) and **wallet/Electrum** support compiled in

## Getting started

1. Install and start Knuth — Initial Block Download begins immediately on mainnet.
2. Watch the **Dashboard** health checks — the same rows as BCHN / BCHD / Flowee: **RPC**, **Blockchain Sync** (percent), **Peer Connections**, **Tor** (optional), **I2P** (optional), **Clearnet**, plus **Stratum V2** and **ZeroMQ** when enabled.
3. When you need RPC (pools, Fulcrum, Explorer): **Config → Node Settings → JSON-RPC Server**, then **Actions → RPC Credentials**.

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

Use the **Interfaces** tab for the RPC endpoint other services should call. gRPC is not exposed in this package.

Services on this server that use Knuth (Fulcrum BCH, BCH Explorer, the mining
pools) read the selected network and the RPC username and password that Knuth
publishes for them; they have no access to Knuth's own data. Changing the network
or the RPC credentials reaches them automatically.

## Configuration

- **Network** — mainnet (default), testnet3, testnet4, scalenet, chipnet, regtest. Switches data directory, P2P port, and RPC port; node restarts automatically. Mainnet data is kept separately when you leave and return.
- **Node Settings** — database mode (`full` / `blocks` / `pruned`), connections, logging, JSON-RPC, Stratum V2 Template Provider, ZeroMQ Notifications, UTXO-Z, IPC, Tor, I2P.

`full` database mode is required for Fulcrum and BCH Explorer.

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

**Tor is optional.** Its dependency becomes active when Tor Routing is enabled.
When it is on, all outbound peer connections go through the Tor package's SOCKS5
proxy; Tor resolves peer hostnames and a proxy failure never
falls back to clearnet. Inbound onion addresses are not exposed by this package.

## I2P

**I2P is optional.** Its dependency on the **I2Pd** package becomes active when I2P
Routing is enabled. Knuth connects to I2Pd's SAM bridge (port 7656) and can dial
`.b32.i2p` BCH peers. On first connection it creates a destination, saves the key
next to `peers.dat`, and logs its `.b32.i2p` address; share that address with other
BCH operators as a `net.peer = <address>.b32.i2p:0` entry. Incoming I2P peers are
accepted by default. The **I2P** dashboard row reports whether I2Pd is installed and
running.

## ZeroMQ

**ZeroMQ Notifications** is off by default. When enabled, Knuth publishes new block
tips and transactions using BCHN-compatible topics (`hashblock`, `rawblock`, `hashtx`,
`rawtx`) on internal bridge ports 28336 (blocks) and 28337 (transactions) for local
indexers and pools. The ports are bridge-only and never exposed on the LAN; the
**ZeroMQ** dashboard row turns green once both listeners are up.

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
- JSON-RPC is served by Knuth itself, with no proxy. A method the Knuth release
  does not implement returns Knuth's own error.
- **This node runs code that is not in a Knuth release.** It is built from the
  [CyberAshven/kth](https://github.com/CyberAshven/kth/tree/start9/knuth-integration)
  fork: Knuth 1.11.0 plus pull requests that Knuth has not merged. They add the I2P,
  ZeroMQ, wallet and larger Stratum V2 features, and they change block validation for
  the CHIP-2025-03 one-minute-block upgrade, which has no activation date on mainnet.
  The node still reports version 1.11.0.
- Wallet/Electrum support is loopback-only inside the container; I2P requires the
  I2Pd package, and ZeroMQ is bridge-only for other services on this server.
- Blockchain data is not included in StartOS backups — after restore the node re-syncs.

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
