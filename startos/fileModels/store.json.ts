import { FileHelper, T, z } from '@start9labs/start-sdk'
import { sdk } from '../sdk'
import { NETWORKS, Network } from '../utils'

export const shape = z.looseObject({
  // Enum order matches BCHN store / Network action dropdown.
  network: z.enum(NETWORKS).catch('mainnet'),
  // Records a completed sync for the selected chain data, not live health.
  fullySynced: z.boolean().catch(false),
  ipcEnabled: z.boolean().catch(true),
  utxozEnabled: z.boolean().catch(true),
  torEnabled: z.boolean().catch(false),
  i2pEnabled: z.boolean().catch(false),
  zmqEnabled: z.boolean().catch(false),
  sv2Enabled: z.boolean().catch(false),
  rpcEnabled: z.boolean().catch(false),
  rpcUser: z.string().catch(''),
  rpcPassword: z.string().catch(''),
})

export const storeJson = FileHelper.json(
  {
    base: sdk.volumes.main,
    subpath: 'store.json',
  },
  shape,
)

export function resetChainSync(effects: T.Effects, network?: Network) {
  return storeJson.merge(effects, {
    ...(network === undefined ? {} : { network }),
    fullySynced: false,
  })
}
