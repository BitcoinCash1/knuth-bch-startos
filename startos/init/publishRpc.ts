import { rpcJson } from '../fileModels/rpc.json'
import { storeJson } from '../fileModels/store.json'
import { sdk } from '../sdk'

// Keeps public/rpc/rpc.json a copy of the four store.json fields dependents
// read. The .const() read re-runs this whenever store.json changes: a network
// switch, a credential change, or main marking the chain synced.
export const publishRpc = sdk.setupOnInit(async (effects) => {
  const rpc = await storeJson
    .read((s) => ({
      network: s.network,
      fullySynced: s.fullySynced,
      rpcUser: s.rpcUser,
      rpcPassword: s.rpcPassword,
    }))
    .const(effects)
  if (rpc) await rpcJson.merge(effects, rpc)
})
