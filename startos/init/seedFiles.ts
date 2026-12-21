import { sdk } from '../sdk'
import { knuthConf } from '../fileModels/knuth.conf'
import { storeJson } from '../fileModels/store.json'
import {
  generateRpcPassword,
  networkPorts,
  networkDbDir,
  networkHostsFile,
  Network,
} from '../utils'

// BCHN/Flowee pattern: seed once on install; keep credentials stable forever.
export const seedFiles = sdk.setupOnInit(async (effects, kind) => {
  if (kind !== 'install') return

  const rpcPassword = generateRpcPassword()

  await storeJson.merge(effects, {
    network: 'mainnet',
    ipcEnabled: true,
    utxozEnabled: true,
    torEnabled: false,
    i2pEnabled: false,
    zmqEnabled: false,
    sv2Enabled: false,
    rpcEnabled: false,
    rpcUser: 'knuth',
    rpcPassword,
  })

  // rpc.bind must be explicit — kth defaults to 127.0.0.1 (unreachable cross-container).
  // net.hosts_file under /data — kth defaults peers.dat to process CWD (/).
  // db.directory — BCHN-style: mainnet /data/blockchain, testnets /data/<net>.
  const network: Network = 'mainnet'
  const { peer: peerPort, rpc: rpcPort } = networkPorts[network]
  await knuthConf.merge(effects, {
    'net.inbound_port': peerPort,
    'net.hosts_file': networkHostsFile(network),
    'db.directory': networkDbDir(network),
    'db.db_mode': 'full',
    'rpc.bind': '::',
    'rpc.port': rpcPort,
    'rpc.user': 'knuth',
    'rpc.password': rpcPassword,
    'rpc.enabled': false,
  })
})
