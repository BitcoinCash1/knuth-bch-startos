import { FileHelper, z } from '@start9labs/start-sdk'
import { sdk } from '../sdk'
import { i18n } from '../i18n'

export const iniNumber = z
  .union([z.string().transform(Number), z.number()])
  .pipe(z.number().finite())

const iniList = z
  .union([z.string().transform((value) => [value]), z.array(z.string())])
  .catch([])

function flattenSections(
  data: Record<string, unknown>,
  prefix = '',
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(data).flatMap(([key, value]): [string, unknown][] => {
      const name = prefix + key
      if (Array.isArray(value) && value.length === 1) return [[name, value[0]]]
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        return Object.entries(
          flattenSections(value as Record<string, unknown>, `${name}.`),
        )
      }
      return [[name, value]]
    }),
  )
}

// Knuth uses repeated keys without brackets and treats sections as prefixes.
export function knuthIni<A extends Record<string, unknown>>(
  schema: z.ZodType<A>,
) {
  return FileHelper.ini(
    { base: sdk.volumes.main, subpath: 'kth.cfg' },
    schema,
    { bracketedArray: false },
    { onRead: flattenSections, onWrite: (values) => values },
  )
}

// Key names follow kth v1.3.0 (k-nuth/kth#515 shortened them: network.* -> net.*,
// database.* -> db.*, blockchain.* -> chain.*, and relay_transactions moved to
// [node]). kth calls allow_config_extras(), so stale keys are silently ignored
// rather than rejected — a wrong name here fails quietly. Checked against
// kth v1.11.0 plus the optional features compiled into the package fork
// (I2P, Neutrino/wallet and ZeroMQ).
// looseObject: a key set by hand that is not modelled here survives a merge.
export const shape = z.looseObject({
  // [log]
  'log.debug_file': z.string().catch('/data/debug.log'),
  'log.error_file': z.string().catch('/data/error.log'),
  'log.verbose': z.boolean().catch(false),
  'log.archive_directory': z.string().catch('/data/log-archive'),
  'log.rotation_size': iniNumber.catch(0),
  'log.minimum_free_space': iniNumber.catch(0),
  'log.maximum_archive_size': iniNumber.catch(0),
  'log.maximum_archive_files': iniNumber.catch(0),
  // Endpoint-valued: kth rejects an empty string ("illegal value"), so this must
  // be omitted entirely rather than written blank. Same for net.self below.
  'log.statistics_server': z.string().optional(),

  // [net]
  'net.inbound_port': iniNumber.catch(8333),
  'net.inbound_connections': iniNumber.catch(32),
  'net.outbound_connections': iniNumber.catch(8),

  // [net] hosts pool — kth defaults peers.dat to process CWD (/), which is
  // outside the StartOS volume. Pin it under /data (BCHN-style layout) so
  // bans/peers survive rebuilds and Delete Peer List works.
  'net.hosts_file': z.string().catch('/data/peers.dat'),
  // Outbound SOCKS5 proxy (Tor), numeric IP:port. Absent disables proxying.
  'net.proxy': z.string().optional(),
  'net.proxy_randomize': z.boolean().catch(false),
  // I2P peers through the i2pd SAM bridge, numeric IP:port. Absent disables I2P.
  'net.i2psam': z.string().optional(),
  'net.i2p_accept_incoming': z.boolean().catch(true),
  'net.i2p_private_key_file': z.string().optional(),

  // [db]
  // Mainnet: /data/blockchain. Testnets: /data/<network> (same schema as
  // BCHN/BCHD/Flowee + deleteTestNetworkData).
  'db.directory': z.string().catch('/data/blockchain'),
  'db.db_max_size': iniNumber.catch(600000000000),
  'db.safe_mode': z.boolean().catch(true),
  'db.cache_capacity': iniNumber.catch(10000),
  // v1.3.0 accepts pruned|blocks|full (verified against the binary; the old
  // full_indexed/normal spellings are rejected with "illegal value").
  'db.db_mode': z.enum(['full', 'blocks', 'pruned']).catch('full'),

  // [net] peers/tuning — exposed via "RPC & Peers Settings" (BCHN parity).
  'net.threads': iniNumber.catch(0),
  'net.protocol_maximum': iniNumber.catch(70016),
  'net.protocol_minimum': iniNumber.catch(70012),
  'net.host_pool_capacity': iniNumber.catch(10000),
  'net.connect_batch_size': iniNumber.catch(5),
  'net.connect_timeout_seconds': iniNumber.catch(5),
  'net.channel_handshake_seconds': iniNumber.catch(30),
  'net.channel_heartbeat_minutes': iniNumber.catch(5),
  'net.channel_inactivity_minutes': iniNumber.catch(10),
  'net.channel_expiration_minutes': iniNumber.catch(60),
  'net.channel_germination_seconds': iniNumber.catch(30),
  'net.manual_attempt_limit': iniNumber.catch(0),
  'net.validate_checksum': z.boolean().catch(false),
  // Protocol-level service bits and network magic. kth sets correct values per
  // network; declared so a hand-edited kth.cfg round-trips, not exposed in the UI.
  'net.services': iniNumber.optional(),
  'net.invalid_services': iniNumber.optional(),
  'net.identifier': iniNumber.optional(),
  'net.use_ipv6': z.boolean().catch(true),
  // Advertised public address. Endpoint-valued — omit rather than write blank.
  'net.self': z.string().optional(),
  'net.peer': iniList,
  'net.seed': iniList,
  'net.blacklist': iniList,
  'net.user_agent_blacklist': iniList,

  // [chain]
  'chain.cores': iniNumber.catch(0),
  'chain.priority': z.boolean().catch(true),
  'chain.reorganization_limit': iniNumber.catch(256),
  'chain.gbt_template_refresh_seconds': iniNumber.catch(5),
  'chain.fix_checkpoints': z.boolean().catch(true),
  'chain.checkpoint': iniList,

  // [fork] — consensus activation parameters. Deliberately NOT exposed in any
  // action: kth derives correct values per network, and overriding them would
  // fork this node off the real chain. Declared only so a user-supplied kth.cfg
  // round-trips instead of being silently dropped on the next merge.
  'fork.easy_blocks': z.boolean().optional(),
  'fork.retarget': z.boolean().optional(),
  'fork.asert_half_life': iniNumber.optional(),
  'fork.leibniz_activation_time': iniNumber.optional(),
  'fork.cantor_activation_time': iniNumber.optional(),
  // kth v1.10.0. Unscheduled on every network by default; kth refuses to start
  // with a date, as the official build lacks the hybrid_signatures option.
  'fork.peano_activation_time': iniNumber.optional(),

  // [db] mempool/reorg pool — "Mempool & Block Policy"
  'db.reorg_pool_limit': iniNumber.catch(100),

  // [node]
  'node.compact_blocks_high_bandwidth': z.boolean().catch(true),
  'node.refresh_transactions': z.boolean().catch(true),
  'node.ds_proofs': z.boolean().catch(true),
  'node.relay_transactions': z.boolean().catch(true),
  'node.block_latency_seconds': iniNumber.catch(60),
  'node.notify_limit_hours': iniNumber.catch(24),
  // kth takes these as FLOAT (satoshis per byte / per sigop). Both defaults
  // are kth's own for BCH: 1 sat/byte, and no fee per sigop (BCH bounds
  // signature work with the SigChecks limits, as BCHN does).
  'node.byte_fee_satoshis': iniNumber.catch(1),
  'node.sigop_fee_satoshis': iniNumber.catch(0),
  // kth's own BCH default: no output value is refused as dust.
  'node.minimum_output_satoshis': iniNumber.catch(0),
  // Display mode: tui | log | daemon. Must stay "log" under StartOS — the TUI
  // expects a terminal and would break log capture.
  'node.display': z.enum(['tui', 'log', 'daemon']).catch('log'),
  // Local Electrum listener compiled in with the wallet option. Loopback only
  // (127.0.0.0/8 or [::1]); absent turns it off. Refused on a pruning node.
  'node.wallet_electrum': z.string().optional(),
  'node.wallet_birthday': iniNumber.catch(0),

  // [fork] BIP activation toggles — consensus, never exposed (see note below).
  'fork.bip16': z.boolean().optional(),
  'fork.bip30': z.boolean().optional(),
  'fork.bip34': z.boolean().optional(),
  'fork.bip66': z.boolean().optional(),
  'fork.bip65': z.boolean().optional(),
  'fork.bip90': z.boolean().optional(),
  'fork.bip68': z.boolean().optional(),
  'fork.bip112': z.boolean().optional(),
  'fork.bip113': z.boolean().optional(),

  // [rpc] — added in kth v1.3.0. The server is also gated at compile time behind
  // the `rpc` conan option; rpc.enabled only works on a binary built with it.
  'rpc.enabled': z.boolean().catch(false),
  'rpc.bind': z.string().catch('::'),
  'rpc.port': iniNumber.catch(8332),
  'rpc.user': z.string().catch(''),
  'rpc.password': z.string().catch(''),
  'rpc.gbt_cache_size': iniNumber.catch(10),
  'rpc.gbt_store_time': iniNumber.catch(3600),

  // [sv2] — the Stratum V2 Template Provider, compiled in with the sv2 Conan
  // option. main writes all three on every start from store.json.
  'sv2.enabled': z.boolean().catch(false),
  'sv2.bind': z.string().optional(),
  'sv2.port': iniNumber.optional(),

  // [zmq] — BCHN-compatible ZeroMQ notifications, compiled in with the zmq
  // Conan option. main writes the four topic addresses from store.json.
  'zmq.pubhashblock': z.string().optional(),
  'zmq.pubrawblock': z.string().optional(),
  'zmq.pubhashtx': z.string().optional(),
  'zmq.pubrawtx': z.string().optional(),
  'zmq.pubhashblockhwm': iniNumber.optional(),
  'zmq.pubrawblockhwm': iniNumber.optional(),
  'zmq.pubhashtxhwm': iniNumber.optional(),
  'zmq.pubrawtxhwm': iniNumber.optional(),
})

export const knuthConf = knuthIni(shape)

// Config spec for user-facing settings
export const fullConfigSpec = sdk.InputSpec.of({
  verboseLogging: sdk.Value.toggle({
    name: i18n('Verbose Logging'),
    description: i18n('Enable verbose debug logging.'),
    default: false,
  }),
  outboundConnections: sdk.Value.number({
    name: i18n('Outbound Connections'),
    description: i18n('Target number of outbound peer connections.'),
    required: true,
    default: 8,
    min: 0,
    max: 100,
    integer: true,
    units: null,
  }),
  inboundConnections: sdk.Value.number({
    name: i18n('Inbound Connections'),
    description: i18n('Target number of inbound peer connections.'),
    required: true,
    default: 32,
    min: 0,
    max: 1000,
    integer: true,
    units: null,
  }),
  blockLatencySeconds: sdk.Value.number({
    name: i18n('Block Latency Seconds'),
    description: i18n('Block processing latency threshold used by the node.'),
    required: true,
    default: 60,
    min: 1,
    max: 600,
    integer: true,
    units: 'seconds',
  }),
  databaseMode: sdk.Value.select({
    name: i18n('Database Mode'),
    description: i18n(
      'Controls the indexing level of the Knuth blockchain database. Full Indexed is required for Fulcrum and BCH Explorer to work.',
    ),
    warning: i18n(
      'Switching from Full Indexed to Pruned will prevent Fulcrum and BCH Explorer from connecting.',
    ),
    default: 'full',
    values: {
      full: i18n('Full Indexed (required for Fulcrum and BCH Explorer)'),
      blocks: i18n('Blocks (standard node, no full tx index)'),
      pruned: i18n(
        'Pruned (saves disk space, incompatible with Fulcrum and BCH Explorer)',
      ),
    },
  }),
  dbMaxSize: sdk.Value.number({
    name: i18n('Max Database Size'),
    description: i18n(
      'Maximum blockchain database size in GB. Only applies when Database Mode is set to Pruned.',
    ),
    warning: null,
    required: false,
    default: null,
    min: 100,
    max: null,
    integer: true,
    units: 'GB',
    placeholder: '600',
  }),
  rpcEnabled: sdk.Value.toggle({
    name: i18n('JSON-RPC Server'),
    description: i18n(
      'Expose the Bitcoin-Cash-compatible JSON-RPC interface (added in Knuth v1.3.0). Required by mining pools for getblocktemplatelight/submitblocklight. Credentials are generated automatically — see the RPC Credentials action.',
    ),
    default: false,
  }),
  ipcEnabled: sdk.Value.toggle({
    name: i18n('IPC (C-API) Capability'),
    description: i18n(
      'Expose Knuth IPC/C-API capability for compatibility checks in dependent services.',
    ),
    default: true,
  }),
  utxozEnabled: sdk.Value.toggle({
    name: i18n('UTXOZ Capability'),
    description: i18n(
      'Expose UTXOZ support capability for compatibility checks in dependent services.',
    ),
    default: true,
  }),
  sv2Enabled: sdk.Value.toggle({
    name: i18n('Stratum V2 Template Provider'),
    description: i18n(
      'Serve block templates to Stratum V2 pools and job declarators (Template Distribution Protocol) on port 3335. Knuth serves it unencrypted, so use it only on a network you trust.',
    ),
    default: false,
  }),
  zmqEnabled: sdk.Value.toggle({
    name: i18n('ZeroMQ Notifications'),
    description: i18n(
      'Publish new block tips and transactions over ZeroMQ (BCHN-compatible topics) for local indexers and pools on the internal bridge ports 28336 (blocks) and 28337 (transactions). Not exposed on the LAN.',
    ),
    default: false,
  }),
  torEnabled: sdk.Value.toggle({
    name: i18n('Tor Routing'),
    description: i18n(
      'Route outbound IP and onion peers through Tor without a direct fallback. Inbound TCP peers are disabled. I2P peers use I2Pd separately.',
    ),
    default: false,
  }),
  i2pEnabled: sdk.Value.toggle({
    name: i18n('I2P Routing'),
    description: i18n(
      'Connect to BCH peers over I2P through the I2Pd package’s SAM bridge. Requires the I2Pd service; Knuth creates a destination and logs its .b32.i2p address when incoming I2P is enabled.',
    ),
    default: false,
  }),
})
