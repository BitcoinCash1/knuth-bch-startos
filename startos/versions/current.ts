import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

/**
 * Whether users may downgrade from this release to an earlier one. Set it per
 * release: `true` only when earlier versions can still read the data this one
 * leaves behind, `false` when this release is one-way.
 */
const ALLOW_DOWNGRADE = false

export const current = VersionInfo.of({
  version: '1.11.0:3',
  releaseNotes: {
    en_US:
      'Requires StartOS 0.4.3 or newer. Knuth is now built from the project integration branch with BCH large-template and TemplateLimits support, Stratum V2 pool failover and route-latency selection, I2P and Tor routing, compact block filters with wallet support, and BCHN-compatible ZeroMQ notifications. Node Settings adds I2P Routing (with the optional I2Pd package) and ZeroMQ Notifications toggles. Backups continue to remove excluded blockchain data, peer lists and logs from existing backup targets.',
    es_ES:
      'Requiere StartOS 0.4.3 o posterior. Knuth se compila ahora desde la rama de integración del proyecto con soporte de plantillas grandes de BCH y TemplateLimits, conmutación por error y selección por latencia de ruta en Stratum V2, enrutamiento por I2P y Tor, filtros de bloques compactos con soporte de billetera y notificaciones ZeroMQ compatibles con BCHN. Ajustes del nodo añade los interruptores de enrutamiento por I2P (con el paquete opcional I2Pd) y notificaciones ZeroMQ. Las copias de seguridad siguen eliminando de los destinos existentes los datos de blockchain, las listas de pares y los registros excluidos.',
    de_DE:
      'Erfordert StartOS 0.4.3 oder neuer. Knuth wird jetzt aus dem Integrationszweig des Projekts gebaut, mit Unterstützung großer BCH-Templates und TemplateLimits, Stratum-V2-Pool-Failover und Routenlatenz-Auswahl, I2P- und Tor-Routing, kompakten Blockfiltern mit Wallet-Unterstützung und BCHN-kompatiblen ZeroMQ-Benachrichtigungen. Die Knoteneinstellungen enthalten nun Schalter für I2P-Routing (mit dem optionalen I2Pd-Paket) und ZeroMQ-Benachrichtigungen. Backups entfernen weiterhin zuvor ausgeschlossene Blockchain-Daten, Peer-Listen und Protokolle aus bestehenden Backup-Zielen.',
    pl_PL:
      'Wymaga StartOS 0.4.3 lub nowszego. Knuth jest teraz budowany z gałęzi integracyjnej projektu z obsługą dużych szablonów BCH i ograniczeniem TemplateLimits, przełączaniem awaryjnym i wyborem trasy według opóźnienia w Stratum V2, routingiem przez I2P i Tor, kompaktowymi filtrami bloków ze wsparciem portfela oraz powiadomieniami ZeroMQ zgodnymi z BCHN. Ustawienia węzła dodają przełączniki routingu przez I2P (z opcjonalnym pakietem I2Pd) i powiadomień ZeroMQ. Kopie zapasowe nadal usuwają wcześniej wykluczone dane blockchain, listy peerów i logi z istniejących miejsc docelowych.',
    fr_FR:
      'Nécessite StartOS 0.4.3 ou plus récent. Knuth est désormais compilé depuis la branche d’intégration du projet avec la prise en charge des grands modèles BCH et de TemplateLimits, le basculement de pool et le choix de route par latence dans Stratum V2, le routage I2P et Tor, les filtres de blocs compacts avec prise en charge du portefeuille et les notifications ZeroMQ compatibles BCHN. Les paramètres du nœud ajoutent les bascules Routage I2P (avec le paquet facultatif I2Pd) et Notifications ZeroMQ. Les sauvegardes suppriment toujours des cibles existantes les données de blockchain, les listes de pairs et les journaux auparavant exclus.',
  },
  migrations: {
    // Nothing to move: the public volume is written by init from store.json,
    // and the Template Provider, I2P and ZeroMQ settings default to off.
    up: async () => {},
    down: ALLOW_DOWNGRADE ? async () => {} : IMPOSSIBLE,
  },
})
