import { storeJson } from './fileModels/store.json'
import { sdk } from './sdk'

export const { createBackup, restoreInit } = sdk.setupBackups(async () =>
  sdk.Backups.ofVolumes('main')
    .setOptions({
      // Chain + peer data (BCHN-style layout). Config/credentials stay in backup.
      exclude: [
        '/blockchain',
        '/testnet3',
        '/testnet4',
        '/scalenet',
        '/chipnet',
        '/regtest',
        '/peers.dat',
        '/debug.log',
        '/error.log',
      ],
    })
    // store.json comes back without the chain it describes, and init publishes
    // fullySynced to dependents before the node has synced again.
    .setPostRestore(async (effects) => {
      await storeJson.merge(effects, { fullySynced: false })
    }),
)
