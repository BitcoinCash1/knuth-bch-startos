import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

/**
 * Whether users may downgrade from this release to an earlier one. Set it per
 * release: `true` only when earlier versions can still read the data this one
 * leaves behind, `false` when this release is one-way.
 */
const ALLOW_DOWNGRADE = false

export const current = VersionInfo.of({
  // TEST ONLY: 1.10.1 so a sideload over 1.10.0:x applies. Not a release.
  version: '1.10.1:0',
  releaseNotes:
    'Knuth 1.10.0: sendrawtransaction now says why a transaction was not ' +
    'accepted. Node Settings has a new Stratum V2 Template Provider option, ' +
    'off by default, that serves block templates to Stratum V2 pools on port ' +
    '3335, unencrypted. Knuth now publishes its network and RPC login for ' +
    'the services that use it, so they no longer need access to its data. ' +
    'Existing chain data is kept.',
  migrations: {
    // Nothing to move: the public volume is written by init from store.json,
    // and the Template Provider setting defaults to off.
    up: async () => {},
    down: ALLOW_DOWNGRADE ? async () => {} : IMPOSSIBLE,
  },
})
