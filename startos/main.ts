import { utils } from '@start9labs/start-sdk'
import { sdk } from './sdk'
import {
  rootDir,
  networkPorts,
  networkName,
  networkDbDir,
  networkHostsFile,
  Network,
  sv2Port,
  zmqBlockPort,
  zmqTxPort,
} from './utils'
import { storeJson } from './fileModels/store.json'
import { knuthConf } from './fileModels/knuth.conf'
import { mainMounts } from './mounts'
import { i18n } from './i18n'
import { samHostId, samPort } from 'i2pd-startos/startos/utils'
import { socksHostId, socksPort } from 'tor-startos/startos/utils'

export { mainMounts }

export const main = sdk.setupMain(async ({ effects }) => {
  console.log(i18n('Starting Knuth!'))

  const store = await storeJson.read().once()
  const network: Network = store?.network ?? 'mainnet'
  const { rpc: rpcPort } = networkPorts[network]
  const netName = networkName[network]
  const netLabel = network.charAt(0).toUpperCase() + network.slice(1)
  const dataDir = networkDbDir(network)
  const torEnabled = store?.torEnabled ?? false
  const i2pEnabled = store?.i2pEnabled ?? false
  const zmqEnabled = store?.zmqEnabled ?? false
  const rpcEnabled = store?.rpcEnabled ?? false
  const rpcUser = store?.rpcUser ?? ''
  const rpcPassword = store?.rpcPassword ?? ''
  const utxozEnabled = store?.utxozEnabled ?? true
  const ipcEnabled = store?.ipcEnabled ?? true
  const sv2Enabled = store?.sv2Enabled ?? false

  // Tor SOCKS and I2P SAM over their bridges. kth requires a numeric proxy
  // host, so the host is the OS IP and only the port comes from the bridge
  // address. Watch the port alone: the bridge host can differ between the
  // dependency's binding and the fallback, and that must not restart Knuth.
  const osIp = await sdk.getOsIp(effects)
  const torPort = await utils.Watchable.combine(
    effects,
    [
      sdk.host.getBridgeAddress(effects, {
        packageId: 'tor',
        hostId: socksHostId,
        internalPort: socksPort,
        fallbackPort: socksPort,
      }),
    ],
    ([address]) => new URL(`socks5://${address}`).port,
  ).const()
  const torSocks = `${osIp}:${torPort}`
  const i2pPort = await utils.Watchable.combine(
    effects,
    [
      sdk.host.getBridgeAddress(effects, {
        packageId: 'i2pd',
        hostId: samHostId,
        internalPort: samPort,
        fallbackPort: samPort,
      }),
    ],
    ([address]) => new URL(`tcp://${address}`).port,
  ).const()
  const i2pSam = `${osIp}:${i2pPort}`

  let torInstalled = false
  let torRunning = false
  sdk.getStatus(effects, { packageId: 'tor' }).onChange((status) => {
    torInstalled = status !== null
    torRunning = status?.desired.main === 'running'
    return { cancel: false }
  })

  let i2pdInstalled = false
  let i2pdRunning = false
  sdk.getStatus(effects, { packageId: 'i2pd' }).onChange((status) => {
    i2pdInstalled = status !== null
    i2pdRunning = status?.desired.main === 'running'
    return { cancel: false }
  })

  // Knuth: -c config, --init_run, --network <name> (v1.3.0; old --chipnet flags are no-ops)
  const knuthArgs: string[] = [
    '-c',
    `${rootDir}/kth.cfg`,
    '--init_run',
    '--network',
    netName,
  ]

  // kth tells chipnet from testnet4 (same network magic) only by
  // net.inbound_port == 48333, and kth.cfg is read after --network, so a port
  // left over from another network silently runs testnet4 parameters on
  // chipnet. Reassert the active network's port, chain directory and hosts
  // file on every start.
  await knuthConf.merge(effects, {
    'net.inbound_port': networkPorts[network].peer,
    'net.hosts_file': networkHostsFile(network),
    'db.directory': dataDir,
  })

  // kth serves the public per-network RPC port itself. It must bind every
  // interface so dependents can reach it from their own containers.
  if (rpcEnabled) {
    await knuthConf.merge(effects, {
      'rpc.bind': '::',
      'rpc.port': rpcPort,
      'rpc.enabled': true,
    })
  }

  // The Stratum V2 Template Provider binds 127.0.0.1 by default; like RPC, it
  // must bind every interface for pools on this server and the network.
  await knuthConf.merge(
    effects,
    sv2Enabled
      ? { 'sv2.enabled': true, 'sv2.bind': '::', 'sv2.port': sv2Port }
      : { 'sv2.enabled': false },
  )

  // Tor Routing sends all outbound P2P through the SOCKS5 proxy. Absent proxy
  // disables it. Connections share Tor circuits: Knuth dials 32 peers at a time,
  // and with fresh credentials each dial needs its own circuit. That fills Tor's
  // limit of 32 pending circuits with dead addresses, and no peer connects.
  await knuthConf.merge(effects, {
    'net.proxy': torEnabled ? torSocks : undefined,
    'net.proxy_randomize': false,
  })

  // I2P Routing connects through the i2pd SAM bridge. Absent address disables
  // I2P; kth creates its own destination on first connection when incoming is
  // enabled (the default) and logs the resulting .b32.i2p address.
  await knuthConf.merge(effects, {
    'net.i2psam': i2pEnabled ? i2pSam : undefined,
  })

  // ZeroMQ notifications bind every interface so dependent services on the
  // host bridge can subscribe; the package exports the ports bridge-only.
  await knuthConf.merge(
    effects,
    zmqEnabled
      ? {
          'zmq.pubhashblock': `tcp://0.0.0.0:${zmqBlockPort}`,
          'zmq.pubrawblock': `tcp://0.0.0.0:${zmqBlockPort}`,
          'zmq.pubhashtx': `tcp://0.0.0.0:${zmqTxPort}`,
          'zmq.pubrawtx': `tcp://0.0.0.0:${zmqTxPort}`,
        }
      : {
          'zmq.pubhashblock': undefined,
          'zmq.pubrawblock': undefined,
          'zmq.pubhashtx': undefined,
          'zmq.pubrawtx': undefined,
        },
  )

  const knuthSub = await sdk.SubContainer.of(
    effects,
    { imageId: 'knuth' },
    mainMounts,
    'knuth-sub',
  )

  // Helper: JSON-RPC via curl (no knuth-cli). Retry transient attach failures
  // the way BCHN retries bitcoin-cli under mount-namespace pressure.
  async function rpcCall(method: string, params: unknown[] = []) {
    const args = [
      'curl',
      '-s',
      '--max-time',
      '10',
      '--user',
      `${rpcUser}:${rpcPassword}`,
      '-H',
      'content-type: application/json',
      '-d',
      JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      `http://127.0.0.1:${rpcPort}/`,
    ]
    let lastErr: unknown
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await knuthSub.exec(args)
      } catch (err) {
        lastErr = err
        await new Promise((r) => setTimeout(r, 500))
      }
    }
    throw lastErr
  }

  // Read a bounded tail because the debug log can be several gigabytes.
  async function debugLogSnippet(): Promise<string> {
    try {
      const res = await knuthSub.exec([
        'sh',
        '-c',
        "tail -c 2000000 /data/debug.log 2>/dev/null | grep 'Peers:' | tail -n 10 || true",
      ])
      return String(res.stdout ?? '')
    } catch {
      return ''
    }
  }

  function parsePeerCount(log: string): number | null {
    const lines = log.trim().split('\n')
    for (const line of lines.reverse()) {
      const match = line.match(/Peers:\s+(\d+)\s*\/\s*\d+/)
      if (!match) continue
      const timestamp = line.match(
        /^\[(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.\d+)?)\]/,
      )
      if (!timestamp) return null
      const age = Date.now() - Date.parse(timestamp[1].replace(' ', 'T') + 'Z')
      return Number.isFinite(age) && age >= -60_000 && age < 120_000
        ? Number(match[1])
        : null
    }
    return null
  }

  // A node cut off from the chain (no peers, every peer banned, or parked on a
  // stale branch it cannot leave) still finds its tip at the top of its own
  // headers, so the height comparison alone reads "Synced". Before reporting
  // Synced, require a peer and a tip that is not hours old. Regtest only moves
  // when blocks are generated and scalenet idles for long stretches.
  const staleTipSeconds =
    network === 'regtest' ? null : network === 'scalenet' ? 24 * 3600 : 3 * 3600

  function formatAge(seconds: number): string {
    const hours = Math.floor(seconds / 3600)
    return hours >= 48 ? `${Math.floor(hours / 24)} d` : `${hours} h`
  }

  async function tipAgeSeconds(hash: unknown): Promise<number | null> {
    if (typeof hash !== 'string' || !hash) return null
    try {
      const res = await rpcCall('getblockheader', [hash, true])
      const time = Number(JSON.parse(String(res.stdout ?? ''))?.result?.time)
      if (!Number.isFinite(time) || time <= 0) return null
      return Math.floor(Date.now() / 1000) - time
    } catch {
      return null
    }
  }

  async function syncedUnlessCutOff(
    blocks: number,
    peers: number | null,
    tipHash?: unknown,
  ) {
    if (network !== 'regtest' && peers === null) {
      return {
        message: i18n('Waiting for current peer status (${netLabel})', {
          netLabel,
        }),
        result: 'loading' as const,
      }
    }
    if (network !== 'regtest' && peers === 0) {
      return {
        message: i18n(
          'No peers connected — block ${blocks} may not be the tip (${netLabel})',
          { blocks: String(blocks), netLabel },
        ),
        result: 'loading' as const,
      }
    }
    if (staleTipSeconds !== null) {
      const age = await tipAgeSeconds(tipHash)
      if (age === null) {
        return {
          message: i18n(
            'Waiting for a readable validated block tip (${netLabel})',
            { netLabel },
          ),
          result: 'loading' as const,
        }
      }
      if (age !== null && age > staleTipSeconds) {
        return {
          message: i18n(
            'Behind the network — newest block ${blocks} is ${age} old (${netLabel})',
            { blocks: String(blocks), age: formatAge(age), netLabel },
          ),
          result: 'loading' as const,
        }
      }
    }
    return {
      message: i18n('Synced — block ${blocks} (${netLabel})', {
        blocks: String(blocks),
        netLabel,
      }),
      result: 'success' as const,
    }
  }

  // A listening socket on the given TCP port, from /proc/net/tcp (state 0A);
  // the image has no netstat or ss.
  async function portListening(listenPort: number): Promise<boolean> {
    const port = listenPort.toString(16).toUpperCase().padStart(4, '0')
    try {
      const res = await knuthSub.exec([
        'sh',
        '-c',
        `cat /proc/net/tcp /proc/net/tcp6 2>/dev/null | awk '$2 ~ /:${port}$/ && $4 == "0A"' | grep -q .`,
      ])
      return res.exitCode === 0
    } catch {
      return false
    }
  }

  async function nodeIsUp(): Promise<boolean> {
    try {
      const res = await knuthSub.exec(['sh', '-c', 'pgrep -x kth >/dev/null'])
      return res.exitCode === 0
    } catch {
      return false
    }
  }

  return (
    sdk.Daemons.of(effects)
      .addDaemon('primary', {
        subcontainer: knuthSub,
        exec: {
          command: ['kth', ...knuthArgs],
          // 5 min left the UI "Stopped" while kth kept running, so Delete
          // Peer List / Delete Test Network Data never actually took effect.
          sigtermTimeout: 45_000,
        },
        ready: {
          // Same row label as BCHN/BCHD/Flowee. Do not stall the whole health
          // page if RPC is off or still coming up — other checks require this.
          display: i18n('RPC'),
          fn: async () => {
            if (rpcEnabled) {
              try {
                const res = await rpcCall('getblockchaininfo')
                if (res.exitCode === 0 && res.stdout) {
                  const body = JSON.parse(String(res.stdout))
                  if (body?.result) {
                    return {
                      message: i18n(
                        'The Knuth RPC interface is ready (${netLabel})',
                        { netLabel },
                      ),
                      result: 'success' as const,
                    }
                  }
                }
              } catch {
                /* fall through */
              }
              if (await nodeIsUp()) {
                return {
                  message: i18n('The Knuth RPC interface is not ready'),
                  result: 'starting' as const,
                }
              }
              return {
                message: i18n('The Knuth RPC interface is not ready'),
                result: 'starting' as const,
              }
            }

            if (await nodeIsUp()) {
              return {
                message: i18n(
                  'JSON-RPC is off — node is running (${netLabel})',
                  { netLabel },
                ),
                result: 'success' as const,
              }
            }
            return {
              message: i18n('Knuth is starting...'),
              result: 'starting' as const,
            }
          },
        },
        requires: [],
      })
      .addHealthCheck('sync-progress', {
        ready: {
          display: i18n('Blockchain Sync'),
          fn: async () => {
            const log = await debugLogSnippet()
            const peers = parsePeerCount(log)

            if (rpcEnabled) {
              try {
                // In 1.4, blocks/hash describe the validated chain. Raw block
                // files and header heights must never advance that result.
                const res = await rpcCall('getblockchaininfo')
                if (res.exitCode === 0 && res.stdout) {
                  const info = JSON.parse(String(res.stdout))?.result
                  if (info) {
                    const blocks = Number(info.blocks ?? 0)
                    const headers = Number(info.headers ?? 0)
                    if (headers === 0) {
                      return {
                        message: i18n(
                          'Connecting to ${netLabel} peers and fetching headers...',
                          { netLabel },
                        ),
                        result: 'loading' as const,
                      }
                    }
                    if (blocks < headers) {
                      const pct = ((blocks / headers) * 100).toFixed(2)
                      return {
                        message: i18n(
                          'Syncing blocks... ${pct}% (${netLabel})',
                          { pct, netLabel },
                        ),
                        result: 'loading' as const,
                      }
                    }
                    return syncedUnlessCutOff(blocks, peers, info.bestblockhash)
                  }
                }
              } catch {
                /* report that verification is unavailable */
              }
            }

            return {
              message: i18n(
                'Unable to verify synchronization — enable JSON-RPC (${netLabel})',
                { netLabel },
              ),
              result: 'loading' as const,
            }
          },
        },
        requires: ['primary'],
      })
      .addOneshot('synced-true', {
        subcontainer: null,
        exec: {
          fn: async () => {
            const currentStore = await storeJson.read().once()
            if (!currentStore?.fullySynced) {
              await storeJson.merge(effects, { fullySynced: true })
            }
            return null
          },
        },
        requires: ['sync-progress'],
      })
      .addHealthCheck('peer-connections', {
        ready: {
          display: i18n('Peer Connections'),
          fn: async () => {
            const count = parsePeerCount(await debugLogSnippet())
            if (count === null) {
              return {
                message: i18n(
                  'No peers connected — node may be starting up or isolated',
                ),
                result: 'loading' as const,
              }
            }
            if (count === 0) {
              return {
                message: i18n(
                  'No peers connected — node may be starting up or isolated',
                ),
                result: 'loading' as const,
              }
            }
            if (count < 3) {
              return {
                message: i18n(
                  'Only ${count} peer(s) connected — network connectivity may be limited',
                  { count: String(count) },
                ),
                result: 'loading' as const,
              }
            }
            return {
              message: i18n('${count} peers', { count: String(count) }),
              result: 'success' as const,
            }
          },
        },
        requires: ['primary'],
      })
      .addHealthCheck('sv2', {
        ready: {
          display: i18n('Stratum V2'),
          fn: async () => {
            if (!sv2Enabled) {
              return {
                result: 'disabled' as const,
                message: i18n('Stratum V2 Template Provider is off'),
              }
            }
            const port = String(sv2Port)
            return (await portListening(sv2Port))
              ? {
                  result: 'success' as const,
                  message: i18n('Template Provider listening on port ${port}', {
                    port,
                  }),
                }
              : {
                  result: 'starting' as const,
                  message: i18n(
                    'Waiting for the Template Provider on port ${port}',
                    { port },
                  ),
                }
          },
        },
        requires: ['primary'],
      })
      .addHealthCheck('zmq', {
        ready: {
          display: i18n('ZeroMQ'),
          fn: async () => {
            if (!zmqEnabled) {
              return {
                result: 'disabled' as const,
                message: i18n('ZeroMQ notifications are off'),
              }
            }
            if (
              (await portListening(zmqBlockPort)) &&
              (await portListening(zmqTxPort))
            ) {
              return {
                result: 'success' as const,
                message: i18n('Publishing on bridge ports ${block}/${tx}', {
                  block: String(zmqBlockPort),
                  tx: String(zmqTxPort),
                }),
              }
            }
            return {
              result: 'starting' as const,
              message: i18n('Waiting for the ZeroMQ listeners'),
            }
          },
        },
        requires: ['primary'],
      })
      .addHealthCheck('tor', {
        ready: {
          display: i18n('Tor'),
          fn: () => {
            if (!torEnabled) {
              return {
                result: 'disabled' as const,
                message: i18n('Tor is optional and currently off'),
              }
            }
            if (!torInstalled) {
              return {
                result: 'disabled' as const,
                message: i18n('Tor is not installed'),
              }
            }
            if (!torRunning) {
              return {
                result: 'disabled' as const,
                message: i18n('Tor is not running'),
              }
            }
            return {
              result: 'success' as const,
              message: i18n('Peer traffic is routed through Tor'),
            }
          },
        },
        requires: [],
      })
      .addHealthCheck('i2p', {
        ready: {
          display: i18n('I2P'),
          fn: () => {
            if (!i2pEnabled) {
              return {
                result: 'disabled' as const,
                message: i18n('I2P is optional and currently off'),
              }
            }
            if (!i2pdInstalled) {
              return {
                result: 'disabled' as const,
                message: i18n('I2Pd is not installed'),
              }
            }
            if (!i2pdRunning) {
              return {
                result: 'disabled' as const,
                message: i18n('I2Pd is not running'),
              }
            }
            return {
              result: 'success' as const,
              message: i18n(
                'Peer traffic can use I2P through the I2Pd SAM bridge',
              ),
            }
          },
        },
        requires: [],
      })
      .addHealthCheck('clearnet', {
        ready: {
          display: i18n('Clearnet'),
          fn: () => ({
            result: 'success' as const,
            message: i18n(
              'Outbound only. Publish an IP address to enable inbound.',
            ),
          }),
        },
        requires: [],
      })
      // Knuth-specific capability rows. Neither is a network service — UTXO-Z is a
      // storage engine and the C-API is an in-process binding — so they surface
      // here rather than as interfaces (kth listens on exactly two ports: P2P and
      // JSON-RPC, verified against the running node).
      .addHealthCheck('utxoz', {
        ready: {
          display: i18n('UTXO-Z Storage'),
          fn: async () => {
            if (!utxozEnabled)
              return {
                result: 'disabled' as const,
                message: i18n('UTXO-Z capability is disabled in Node Settings'),
              }
            try {
              const res = await knuthSub.exec([
                'test',
                '-d',
                `${dataDir}/utxoz`,
              ])
              if (res.exitCode === 0)
                return {
                  result: 'success' as const,
                  message: i18n('UTXO-Z database active at ${dataDir}/utxoz', {
                    dataDir,
                  }),
                }
              return {
                result: 'loading' as const,
                message: i18n(
                  'Waiting for the UTXO-Z database to be created...',
                ),
              }
            } catch {
              return {
                result: 'loading' as const,
                message: i18n(
                  'Waiting for the UTXO-Z database to be created...',
                ),
              }
            }
          },
        },
        requires: ['primary'],
      })
      .addHealthCheck('ipc-capi', {
        ready: {
          display: i18n('IPC / C-API'),
          fn: () =>
            ipcEnabled
              ? {
                  result: 'success' as const,
                  message: i18n(
                    'C-API capability advertised for dependent services (in-process binding, not a network port)',
                  ),
                }
              : {
                  result: 'disabled' as const,
                  message: i18n(
                    'IPC / C-API capability is disabled in Node Settings',
                  ),
                },
        },
        requires: [],
      })
  )
})
