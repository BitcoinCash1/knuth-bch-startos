import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

/**
 * Whether users may downgrade from this release to an earlier one. Set it per
 * release: `true` only when earlier versions can still read the data this one
 * leaves behind, `false` when this release is one-way.
 */
const ALLOW_DOWNGRADE = false

export const current = VersionInfo.of({
  version: '1.11.0:1',
  releaseNotes:
    'Upstream v1.11.0. P2P, JSON-RPC and Stratum V2 Template Provider listeners now accept both IPv4 and IPv6 connections.',
  migrations: {
    // Nothing to move: the public volume is written by init from store.json,
    // and the Template Provider setting defaults to off.
    up: async () => {},
    down: ALLOW_DOWNGRADE ? async () => {} : IMPOSSIBLE,
  },
})
