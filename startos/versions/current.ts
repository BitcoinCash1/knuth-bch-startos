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
  version: '1.11.0:5',
  releaseNotes: {
    en_US: `Rebuilding a network's blockchain no longer changes the node's Stratum V2 keys or, on test networks, its I2P address. The keys move out of the blockchain folder during this update, and backups keep them.

Other services no longer see an empty blockchain as synced after a rebuild. Peers added by hand to \`kth.cfg\` stay there when settings change. Turning on Tor Routing hides the Peer Interface, because Knuth accepts no inbound TCP peers in that mode. The Tor and I2P health checks now report an error when their service is missing or stopped. Health checks keep working after RPC credentials are deleted.

Node Settings no longer says that Full Indexed mode makes Fulcrum and BCH Explorer work. They look up transactions by ID alone, and Knuth has no transaction ID index.`,
    es_ES: `Reconstruir la cadena de una red ya no cambia las claves Stratum V2 del nodo ni, en las redes de prueba, su dirección I2P. Esta actualización saca las claves de la carpeta de la cadena, y las copias de seguridad las conservan.

Los demás servicios ya no ven una cadena vacía como sincronizada tras una reconstrucción. Los pares añadidos a mano en \`kth.cfg\` se conservan al cambiar los ajustes. Al activar el enrutamiento por Tor se oculta la interfaz de pares, porque Knuth no acepta pares TCP entrantes en ese modo. Las comprobaciones de Tor e I2P ahora muestran un error si su servicio falta o está detenido. Las comprobaciones de estado siguen funcionando tras eliminar las credenciales RPC.

Ajustes del nodo ya no dice que el modo de indexación completa haga funcionar Fulcrum y BCH Explorer. Ambos buscan transacciones solo por su ID, y Knuth no tiene un índice de ID de transacciones.`,
    de_DE: `Der Neuaufbau der Blockchain eines Netzes ändert nicht mehr die Stratum-V2-Schlüssel des Knotens und in Testnetzen auch nicht mehr seine I2P-Adresse. Dieses Update verschiebt die Schlüssel aus dem Blockchain-Ordner, und Backups enthalten sie.

Andere Dienste sehen eine leere Blockchain nach einem Neuaufbau nicht mehr als synchronisiert. Von Hand in \`kth.cfg\` eingetragene Peers bleiben bei Änderungen der Einstellungen erhalten. Tor-Routing blendet die Peer-Schnittstelle aus, weil Knuth dann keine eingehenden TCP-Peers annimmt. Die Prüfungen für Tor und I2P melden jetzt einen Fehler, wenn der Dienst fehlt oder gestoppt ist. Die Zustandsprüfungen funktionieren auch nach dem Löschen der RPC-Zugangsdaten.

Die Knoteneinstellungen behaupten nicht mehr, dass Fulcrum und BCH Explorer im vollständig indexierten Modus funktionieren. Beide suchen Transaktionen nur über ihre ID, und Knuth hat keinen Index für Transaktions-IDs.`,
    pl_PL: `Odbudowa blockchaina danej sieci nie zmienia już kluczy Stratum V2 węzła ani, w sieciach testowych, jego adresu I2P. Ta aktualizacja przenosi klucze poza folder blockchaina, a kopie zapasowe je zachowują.

Po odbudowie inne usługi nie uznają już pustego blockchaina za zsynchronizowany. Peery dodane ręcznie w \`kth.cfg\` pozostają po zmianie ustawień. Włączenie routingu przez Tor ukrywa interfejs peerów, ponieważ Knuth nie przyjmuje wtedy przychodzących połączeń TCP. Kontrole Tor i I2P zgłaszają teraz błąd, gdy usługi brakuje lub jest zatrzymana. Kontrole stanu działają także po usunięciu danych logowania RPC.

Ustawienia węzła nie podają już, że Fulcrum i BCH Explorer działają w trybie pełnego indeksowania. Obie usługi szukają transakcji tylko po ID, a Knuth nie ma indeksu ID transakcji.`,
    fr_FR: `Reconstruire la chaîne d’un réseau ne change plus les clés Stratum V2 du nœud ni, sur les réseaux de test, son adresse I2P. Cette mise à jour sort les clés du dossier de la chaîne, et les sauvegardes les conservent.

Les autres services ne voient plus une chaîne vide comme synchronisée après une reconstruction. Les pairs ajoutés à la main dans \`kth.cfg\` sont conservés quand les réglages changent. Activer le routage Tor masque l’interface des pairs, car Knuth n’accepte alors aucun pair TCP entrant. Les contrôles Tor et I2P signalent désormais une erreur si leur service est absent ou arrêté. Les contrôles d’état fonctionnent toujours après la suppression des identifiants RPC.

Les paramètres du nœud n’indiquent plus que Fulcrum et BCH Explorer fonctionnent en mode d’indexation complète. Ces services cherchent les transactions par leur seul identifiant, et Knuth n’a pas d’index des identifiants de transaction.`,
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
