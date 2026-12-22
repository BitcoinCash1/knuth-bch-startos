import { FileHelper, z } from '@start9labs/start-sdk'
import { sdk } from '../sdk'
import { NETWORKS } from '../utils'

// Matches Bitcoin Cash Node’s file format, not its RPC method coverage.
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
