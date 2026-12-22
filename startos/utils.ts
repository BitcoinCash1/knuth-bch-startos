import { randomBytes } from 'node:crypto'

export const generateRpcPassword = (): string => randomBytes(32).toString('hex')

export const peerInterfaceId = 'peer'
export const rpcInterfaceId = 'rpc'
export const sv2InterfaceId = 'sv2'
// Stratum V2 Template Provider, the same port on every network.
export const sv2Port = 3335
// ZeroMQ notification listeners (block/tx), bridge-only and outside the
// per-network RPC/peer range (testnet4 uses 28332/28333).
export const zmqBlockPort = 28336
export const zmqTxPort = 28337
export const rootDir = '/data'

// ── Network types ─────────────────────────────────────────────────────────────
// Order matches BCHN StartOS: mainnet → testnets → scalenet → chipnet → regtest.
export const NETWORKS = [
  'mainnet',
  'testnet3',
  'testnet4',
  'scalenet',
  'chipnet',
  'regtest',
] as const
export type Network = (typeof NETWORKS)[number]

// Field order matches BCHN utils (rpc, peer).
export const networkPorts: Record<Network, { rpc: number; peer: number }> = {
  mainnet: { rpc: 8332, peer: 8333 },
  testnet3: { rpc: 18332, peer: 18333 },
  testnet4: { rpc: 28332, peer: 28333 },
  scalenet: { rpc: 38332, peer: 38333 },
  chipnet: { rpc: 48332, peer: 48333 },
  regtest: { rpc: 18443, peer: 18444 },
}

// kth v1.3.0 selects the network with a valued option (`--network <name>` / `-n`),
// not per-network boolean flags. The old `--chipnet` style flags are accepted and
// silently ignored, leaving the node on mainnet — verified against the binary:
// `--network chipnet` logs "Network: Chipnet" and seeds chipnet.imaginary.cash:48333,
// while `--chipnet` seeds mainnet on :8333.
export const networkName: Record<Network, string> = {
  mainnet: 'mainnet',
  testnet3: 'testnet',
  testnet4: 'testnet4',
  scalenet: 'scalenet',
  chipnet: 'chipnet',
  regtest: 'regtest',
}

// Same layout as BCHN/BCHD/Flowee on StartOS:
//   mainnet  → chain under /data/blockchain, peers at /data/peers.dat
//   testnets → /data/<network>/… (matches deleteTestNetworkData paths)
// Without this, switching mainnet↔chipnet reuses one chainstate and one hosts
// pool — peers get banned for the wrong network magic.
export const networkDbDir = (network: Network): string =>
  network === 'mainnet' ? `${rootDir}/blockchain` : `${rootDir}/${network}`

const networkPeerDir = (network: Network) =>
  network === 'mainnet' ? rootDir : networkDbDir(network)

export const networkHostsFile = (network: Network): string =>
  `${networkPeerDir(network)}/peers.dat`

// Default peer and mining identities live outside disposable chain directories.
export const nodeIdentityFiles = (network: Network) => {
  const chain = networkDbDir(network)
  const i2pName = 'i2p_private_key'
  const legacyI2pPath = `${networkPeerDir(network)}/${i2pName}`
  const staticName = 'sv2_static_key'
  const authorityName = 'sv2_authority_key'
  return [
    {
      feature: 'i2p',
      option: 'net.i2p_private_key_file',
      legacy: legacyI2pPath,
      path:
        network === 'mainnet'
          ? legacyI2pPath
          : `${rootDir}/${i2pName}-${network}`,
    },
    {
      feature: 'sv2',
      option: 'sv2.static_key_file',
      legacy: `${chain}/${staticName}`,
      path: `${rootDir}/${staticName}-${network}`,
    },
    {
      feature: 'sv2',
      option: 'sv2.authority_key_file',
      legacy: `${chain}/${authorityName}`,
      path: `${rootDir}/${authorityName}-${network}`,
    },
  ] as const
}

// ── Port (mainnet default, kept for backward compat) ──────────────────────────
export const peerPort = networkPorts.mainnet.peer
