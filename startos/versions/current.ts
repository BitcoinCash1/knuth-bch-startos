import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'
import { link, lstat } from 'node:fs/promises'
import { sdk } from '../sdk'
import { NETWORKS, nodeIdentityFiles, rootDir } from '../utils'

/**
 * Whether users may downgrade from this release to an earlier one. Set it per
 * release: `true` only when earlier versions can still read the data this one
 * leaves behind, `false` when this release is one-way.
 */
const ALLOW_DOWNGRADE = false

export const current = VersionInfo.of({
  version: '1.11.0:6',
  releaseNotes: {
    en_US: `Node Settings now calls this control Database Format. It chooses the internal database format and does not remove old blocks, even when you select Pruned. The size limit applies to the internal database, not to the block files.

To change the format, stop Knuth first. Run Rebuild Blockchain Database for an existing network database before using it with the new format.`,
    es_ES: `Ajustes del nodo llama ahora a este control Formato de la base de datos. Elige el formato de la base de datos interna y no elimina bloques antiguos, aunque selecciones Podado. El límite de tamaño se aplica a la base de datos interna, no a los archivos de bloques.

Para cambiar el formato, detén Knuth primero. Ejecuta Reconstruir la base de datos de la cadena en una base de red existente antes de usarla con el formato nuevo.`,
    de_DE: `Die Knoteneinstellungen nennen diese Steuerung jetzt Datenbankformat. Sie wählt das interne Datenbankformat und entfernt keine alten Blöcke, auch wenn Sie Gekürzt wählen. Das Größenlimit gilt für die interne Datenbank, nicht für die Blockdateien.

Stoppen Sie Knuth vor einem Formatwechsel. Führen Sie Blockchain-Datenbank neu aufbauen für eine bestehende Netzwerkdatenbank aus, bevor Sie sie mit dem neuen Format verwenden.`,
    pl_PL: `Ustawienia węzła nazywają teraz to ustawienie Format bazy danych. Wybiera ono format wewnętrznej bazy danych i nie usuwa starych bloków, nawet po wybraniu Przycięty. Limit rozmiaru dotyczy wewnętrznej bazy danych, a nie plików bloków.

Aby zmienić format, najpierw zatrzymaj Knuth. Uruchom Odbuduj bazę danych blockchaina dla istniejącej bazy sieci, zanim użyjesz jej w nowym formacie.`,
    fr_FR: `Les paramètres du nœud appellent désormais ce réglage Format de la base de données. Il choisit le format de la base interne et ne supprime pas les anciens blocs, même si vous sélectionnez Élagué. La limite de taille s’applique à la base interne, pas aux fichiers de blocs.

Pour changer de format, arrêtez d’abord Knuth. Lancez Reconstruire la base de données de la chaîne pour une base réseau existante avant de l’utiliser avec le nouveau format.`,
  },
  migrations: {
    up: async () => {
      for (const network of NETWORKS) {
        for (const { legacy, path } of nodeIdentityFiles(network)) {
          if (legacy === path) continue
          const source = sdk.volumes.main.subpath(legacy.slice(rootDir.length))
          const target = sdk.volumes.main.subpath(path.slice(rootDir.length))
          try {
            if ((await lstat(source)).isFile()) await link(source, target)
          } catch (error) {
            const code = (error as NodeJS.ErrnoException).code
            if (code !== 'ENOENT' && code !== 'EEXIST') throw error
          }
        }
      }
    },
    down: ALLOW_DOWNGRADE ? async () => {} : IMPOSSIBLE,
  },
})
