import { FileHelper, z } from '@start9labs/start-sdk'
import { sdk } from '../sdk'
import { NETWORKS } from '../utils'

// The schema Bitcoin Cash Node publishes on its own `public` volume. Field
// names are part of the contract with dependents (Fulcrum BCH, BCH Explorer,
// the mining pools), which read every BCH node's rpc/rpc.json the same way.
export const rpcShape = z.looseObject({
  network: z.enum(NETWORKS),
  fullySynced: z.boolean(),
  rpcUser: z.string(),
  rpcPassword: z.string(),
})
export type RpcJson = z.infer<typeof rpcShape>

// On the `public` volume, which dependent services mount read-only.
export const rpcJson = FileHelper.json(
  { base: sdk.volumes.public, subpath: '/rpc/rpc.json' },
  rpcShape,
)
