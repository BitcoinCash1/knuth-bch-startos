import { sdk } from './sdk'
import {
  peerInterfaceId,
  rpcInterfaceId,
  sv2InterfaceId,
  sv2Port,
  zmqBlockPort,
  zmqTxPort,
  networkPorts,
  Network,
} from './utils'
import { storeJson } from './fileModels/store.json'
import { i18n } from './i18n'

export const setInterfaces = sdk.setupInterfaces(async ({ effects }) => {
  const store = await storeJson
    .read((s) => ({
      network: s.network,
      rpcEnabled: s.rpcEnabled,
      rpcUser: s.rpcUser,
      torEnabled: s.torEnabled,
      sv2Enabled: s.sv2Enabled,
      zmqEnabled: s.zmqEnabled,
    }))
    .const(effects)
  const network: Network = store?.network ?? 'mainnet'
  const { peer: peerPort, rpc: rpcPort } = networkPorts[network]
  const rpcEnabled = store?.rpcEnabled ?? false

  const receipts = []

  // Knuth stops accepting inbound TCP peers when a proxy is set.
  if (!store?.torEnabled) {
    const peerOrigin = await sdk.MultiHost.of(effects, peerInterfaceId).bindPort(
      peerPort,
      {
        protocol: null,
        transport: 'tcp',
        preferredExternalPort: peerPort,
        addSsl: null,
        secure: { ssl: false },
      },
    )
    const peer = sdk.createInterface(effects, {
      name: i18n('Peer Interface'),
      id: peerInterfaceId,
      description: i18n('Peer-to-peer connections on the Bitcoin Cash network'),
      type: 'p2p',
      masked: false,
      schemeOverride: { ssl: null, noSsl: null },
      username: null,
      path: '',
      query: {},
    })
    receipts.push(await peerOrigin.export([peer]))
  }

  // ── JSON-RPC (kth v1.3.0+) ───────────────────────────────────────────────
  if (rpcEnabled) {
    const rpcMulti = sdk.MultiHost.of(effects, 'rpc')
    const rpcOrigin = await rpcMulti.bindPort(rpcPort, {
      protocol: null,
      transport: 'tcp',
      preferredExternalPort: rpcPort,
      addSsl: null,
      secure: { ssl: false },
    })
    const rpc = sdk.createInterface(effects, {
      name: i18n('JSON-RPC Interface'),
      id: rpcInterfaceId,
      description: i18n(
        'Bitcoin-Cash-compatible JSON-RPC for mining pools and other services',
      ),
      type: 'api',
      masked: true,
      schemeOverride: { ssl: null, noSsl: null },
      username: store?.rpcUser || null,
      path: '',
      query: {},
    })
    receipts.push(await rpcOrigin.export([rpc]))
  }

  // ── Stratum V2 Template Provider (sv2 build option) ───────────────────────
  if (store?.sv2Enabled) {
    const sv2Multi = sdk.MultiHost.of(effects, 'sv2')
    const sv2Origin = await sv2Multi.bindPort(sv2Port, {
      protocol: null,
      transport: 'tcp',
      preferredExternalPort: sv2Port,
      addSsl: null,
      secure: { ssl: false },
    })
    const sv2 = sdk.createInterface(effects, {
      name: i18n('Stratum V2 Template Provider'),
      id: sv2InterfaceId,
      description: i18n(
        'Block templates for Stratum V2 pools and job declarators; unencrypted by default',
      ),
      type: 'api',
      masked: false,
      schemeOverride: { ssl: null, noSsl: null },
      username: null,
      path: '',
      query: {},
    })
    receipts.push(await sv2Origin.export([sv2]))
  }

  // ── ZeroMQ notifications (bridge-only, like BCHN) ─────────────────────────
  // ZeroMQ is unauthenticated and carries the node's own transactions, so no
  // interface puts it on the LAN.
  if (store?.zmqEnabled) {
    const zmqBlockMulti = sdk.MultiHost.of(effects, 'zmq')
    const zmqBlockOrigin = await zmqBlockMulti.bindPort(zmqBlockPort, {
      protocol: null,
      transport: 'tcp',
      preferredExternalPort: zmqBlockPort,
      addSsl: null,
      secure: { ssl: false },
    })
    receipts.push(await zmqBlockOrigin.export([]))

    const zmqTxMulti = sdk.MultiHost.of(effects, 'zmq-tx')
    const zmqTxOrigin = await zmqTxMulti.bindPort(zmqTxPort, {
      protocol: null,
      transport: 'tcp',
      preferredExternalPort: zmqTxPort,
      addSsl: null,
      secure: { ssl: false },
    })
    receipts.push(await zmqTxOrigin.export([]))
  }

  return receipts
})
