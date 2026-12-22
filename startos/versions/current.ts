import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

/**
 * Whether users may downgrade from this release to an earlier one. Set it per
 * release: `true` only when earlier versions can still read the data this one
 * leaves behind, `false` when this release is one-way.
 */
const ALLOW_DOWNGRADE = false

export const current = VersionInfo.of({
  version: '1.11.0:4',
  releaseNotes: {
    en_US:
      'Node Settings adds I2P Routing (with the optional I2Pd package) and ZeroMQ Notifications. The Stratum V2 Template Provider supports large blocks, moves to another pool when one fails and prefers the fastest route. After a restore, the node is shown to other services as syncing until it has caught up, instead of as already synced. Backups also remove blockchain data, peer lists and logs that an earlier version left in the backup target. Tor Routing now finds peers; before, the node could stay without any.',
    es_ES:
      'Ajustes del nodo añade Enrutamiento por I2P (con el paquete opcional I2Pd) y Notificaciones ZeroMQ. El proveedor de plantillas Stratum V2 admite bloques grandes, cambia a otro pool cuando uno falla y prefiere la ruta más rápida. Tras una restauración, el nodo aparece ante los demás servicios como en sincronización hasta que se pone al día, en lugar de como ya sincronizado. Las copias de seguridad también eliminan los datos de blockchain, las listas de pares y los registros que una versión anterior dejó en el destino. El enrutamiento por Tor ahora encuentra pares; antes, el nodo podía quedarse sin ninguno.',
    de_DE:
      'Die Knoteneinstellungen enthalten nun I2P-Routing (mit dem optionalen I2Pd-Paket) und ZeroMQ-Benachrichtigungen. Der Stratum-V2-Template-Provider unterstützt große Blöcke, wechselt bei einem Ausfall zu einem anderen Pool und bevorzugt die schnellste Route. Nach einer Wiederherstellung wird der Knoten anderen Diensten als synchronisierend angezeigt, bis er aufgeholt hat, statt als bereits synchronisiert. Backups entfernen außerdem Blockchain-Daten, Peer-Listen und Protokolle, die eine frühere Version im Backup-Ziel hinterlassen hat. Tor-Routing findet jetzt Peers; bisher konnte der Knoten ganz ohne Peers bleiben.',
    pl_PL:
      'Ustawienia węzła zawierają teraz routing przez I2P (z opcjonalnym pakietem I2Pd) i powiadomienia ZeroMQ. Dostawca szablonów Stratum V2 obsługuje duże bloki, przełącza się na inną pulę, gdy jedna zawiedzie, i wybiera najszybszą trasę. Po przywróceniu kopii węzeł jest pokazywany innym usługom jako synchronizujący się, dopóki nie nadrobi zaległości, a nie jako już zsynchronizowany. Kopie zapasowe usuwają też dane blockchain, listy peerów i logi, które wcześniejsza wersja pozostawiła w miejscu docelowym. Trasowanie przez Tor znajduje teraz peerów; wcześniej węzeł mógł pozostać bez żadnego.',
    fr_FR:
      'Les paramètres du nœud ajoutent le routage I2P (avec le paquet facultatif I2Pd) et les notifications ZeroMQ. Le fournisseur de modèles Stratum V2 prend en charge les grands blocs, passe à un autre pool en cas de panne et préfère la route la plus rapide. Après une restauration, le nœud apparaît aux autres services comme en cours de synchronisation jusqu’à ce qu’il ait rattrapé son retard, au lieu de déjà synchronisé. Les sauvegardes suppriment aussi les données de blockchain, les listes de pairs et les journaux qu’une version antérieure a laissés dans la cible. Le routage Tor trouve désormais des pairs ; auparavant, le nœud pouvait rester sans aucun pair.',
  },
  migrations: {
    // Nothing to move: the public volume is written by init from store.json,
    // and the Template Provider, I2P and ZeroMQ settings default to off.
    up: async () => {},
    down: ALLOW_DOWNGRADE ? async () => {} : IMPOSSIBLE,
  },
})
