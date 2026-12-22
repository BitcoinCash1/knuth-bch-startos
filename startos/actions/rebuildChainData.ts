import { sdk } from '../sdk'
import { mainMounts } from '../mounts'
import { networkDbDir, Network } from '../utils'
import { resetChainSync, storeJson } from '../fileModels/store.json'
import { i18n } from '../i18n'

// BCHN offers "Reindex Blockchain" (re-verify from existing blocks) and
// "Reindex Chainstate" (rebuild the UTXO set without re-downloading). kth v1.3.0
// has neither — its only chain-init flag is `--initchain`, which builds a fresh
// database. So the honest equivalent is a destructive rebuild that re-downloads,
// and the copy says so rather than implying an in-place reindex.
export const rebuildChainData = sdk.Action.withoutInput(
  'rebuild-chain-data',

  async ({ effects: _effects }) => ({
    name: i18n('Rebuild Blockchain Database'),
    description: i18n(
      'Delete the blockchain, UTXO-Z and block-store databases for the active network so the node rebuilds them from scratch. Use this if the database is corrupted. Knuth has no in-place reindex, so this re-downloads the chain.',
    ),
    warning: i18n(
      'This deletes all chain data for the ACTIVE network and triggers a full re-sync, which can take hours. On test networks the peer list is cleared too. RPC credentials are preserved.',
    ),
    allowedStatuses: 'only-stopped' as const,
    group: i18n('Maintenance'),
    visibility: 'enabled' as const,
  }),

  async ({ effects }) => {
    const store = await storeJson.read().once()
    const network: Network = store?.network ?? 'mainnet'
    const dir = networkDbDir(network)

    await resetChainSync(effects)
    await sdk.SubContainer.withTemp(
      effects,
      { imageId: 'knuth' },
      mainMounts,
      'rebuild-chain-data',
      async (sub) => {
        // Remove the whole network directory. kth's --init_run only creates a
        // fresh database when the directory is absent, and its header index
        // lives in internal_db/ inside it, so a partial delete either keeps the
        // old header chain or leaves a directory kth cannot open. Mainnet's
        // hosts file lives outside it; a test network's lives inside.
        const result = await sub.exec(['rm', '-rf', dir], { timeout: null })
        if (result.exitCode !== 0) {
          throw new Error(String(result.stderr || result.stdout || 'rm failed'))
        }
      },
    )

    return {
      version: '1' as const,
      title: i18n('Blockchain Database Deleted'),
      message: i18n(
        'Chain data for ${network} removed from ${dir}. Start the node to rebuild it — this performs a full re-sync.',
        { network, dir },
      ),
      result: null,
    }
  },
)
