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
  version: '1.11.0:4',
  releaseNotes: {
    en_US: `**Updating from 1.4.x or earlier:** Stop Knuth before updating. After the update, run **Rebuild Blockchain Database** before starting Knuth. Rebuild any other network with an old database before using it. Knuth keeps your settings and RPC credentials, but downloads the chain again.

Knuth runs an integration fork with features not yet in an upstream release. The open pull requests that change block validation, parking and pruning for CHIP-2025-03 (#1107 to #1110) are left out until Knuth merges them. Node Settings adds I2P Routing and ZeroMQ Notifications, and the Stratum V2 Template Provider supports large blocks. Tor Routing can find peers without falling back to a direct connection. Other services no longer see an empty chain as synced after a restore or rebuild.

If you use Fulcrum or BCH Explorer with Knuth, switch them to another supported node before updating. Knuth now needs a block hash as well as the transaction ID to look up a confirmed transaction.`,
    es_ES: `**Si actualizas desde 1.4.x o una versión anterior:** Detén Knuth antes de actualizar. Una vez actualizado, ejecuta **Reconstruir la base de datos de la cadena** antes de iniciar Knuth. Repite el proceso para cualquier otra red con una base de datos antigua antes de usarla. Knuth conserva tus ajustes y credenciales RPC, pero vuelve a descargar la cadena.

Knuth ejecuta una bifurcación con funciones que aún no están en una versión oficial. Las solicitudes de incorporación abiertas que cambian la validación de bloques, el aparcamiento y la poda para CHIP-2025-03 (#1107 a #1110) se dejan fuera hasta que Knuth las fusione. Ajustes del nodo añade enrutamiento por I2P y notificaciones ZeroMQ, y el proveedor de plantillas Stratum V2 admite bloques grandes. Tor encuentra pares sin recurrir a una conexión directa. Tras restaurar o reconstruir, los demás servicios ya no ven una cadena vacía como sincronizada.

Si usas Fulcrum o BCH Explorer con Knuth, cámbialos a otro nodo compatible antes de actualizar. Knuth ahora necesita el hash del bloque además del ID de la transacción para buscar una transacción confirmada.`,
    de_DE: `**Update von 1.4.x oder älter:** Stoppen Sie Knuth vor dem Update. Führen Sie nach dem Update **Blockchain-Datenbank neu aufbauen** aus, bevor Sie Knuth starten. Bauen Sie vor der Nutzung alle weiteren Netze mit alten Datenbanken neu auf. Einstellungen und RPC-Zugangsdaten bleiben erhalten, aber Knuth lädt die Chain neu herunter.

Knuth verwendet einen Integrations-Fork mit Funktionen, die noch nicht Teil einer offiziellen Version sind. Die offenen Pull Requests, die Blockvalidierung, Parking und Pruning für CHIP-2025-03 ändern (#1107 bis #1110), bleiben draußen, bis Knuth sie übernimmt. Die Knoteneinstellungen bieten I2P-Routing und ZeroMQ-Benachrichtigungen, und der Stratum-V2-Template-Provider unterstützt große Blöcke. Tor findet Peers ohne Rückfall auf direkte Verbindungen. Nach einer Wiederherstellung oder einem Neuaufbau sehen andere Dienste eine leere Chain nicht mehr als synchronisiert.

Wenn Sie Fulcrum oder BCH Explorer mit Knuth verwenden, wechseln Sie vor dem Update zu einem anderen unterstützten Knoten. Knuth benötigt für die Suche nach bestätigten Transaktionen neben der Transaktions-ID jetzt auch den Blockhash.`,
    pl_PL: `**Aktualizacja z wersji 1.4.x lub starszej:** Zatrzymaj Knuth przed aktualizacją. Po aktualizacji uruchom **Odbuduj bazę danych blockchaina**, zanim ponownie uruchomisz Knuth. Przed użyciem innej sieci ze starą bazą danych również ją odbuduj. Ustawienia i dane logowania RPC zostają zachowane, ale Knuth pobierze łańcuch na nowo.

Knuth działa na forku integracyjnym z funkcjami, których nie ma jeszcze w oficjalnym wydaniu. Otwarte pull requesty, które zmieniają walidację bloków, parkowanie i przycinanie dla CHIP-2025-03 (#1107 do #1110), są pominięte, dopóki Knuth ich nie scali. Ustawienia węzła dodają routing I2P i powiadomienia ZeroMQ, a dostawca szablonów Stratum V2 obsługuje duże bloki. Tor znajduje peerów bez powrotu do połączeń bezpośrednich. Po przywróceniu lub odbudowie inne usługi nie uznają już pustego łańcucha za zsynchronizowany.

Jeśli używasz Fulcrum lub BCH Explorer z Knuth, przed aktualizacją przełącz te usługi na inny obsługiwany węzeł. Do wyszukania potwierdzonej transakcji Knuth wymaga teraz hasha bloku oprócz ID transakcji.`,
    fr_FR: `**Mise à jour depuis la version 1.4.x ou antérieure :** Arrêtez Knuth avant la mise à jour. Une fois la mise à jour effectuée, lancez **Reconstruire la base de données de la chaîne** avant de démarrer Knuth. Reconstruisez aussi tout autre réseau dont la base est ancienne avant de l’utiliser. Knuth conserve vos réglages et vos identifiants RPC, mais télécharge à nouveau la chaîne.

Knuth utilise un fork d’intégration avec des fonctions qui ne figurent pas encore dans une version officielle. Les pull requests ouvertes qui modifient la validation des blocs, le parking et l’élagage pour CHIP-2025-03 (#1107 à #1110) sont laissées de côté jusqu’à ce que Knuth les fusionne. Les paramètres du nœud ajoutent le routage I2P et les notifications ZeroMQ, et le fournisseur de modèles Stratum V2 accepte les grands blocs. Tor trouve des pairs sans revenir à une connexion directe. Après une restauration ou une reconstruction, les autres services ne voient plus une chaîne vide comme synchronisée.

Si vous utilisez Fulcrum ou BCH Explorer avec Knuth, choisissez un autre nœud compatible pour ces services avant la mise à jour. Pour rechercher une transaction confirmée, Knuth demande désormais le hash du bloc en plus de l’identifiant de transaction.`,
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
