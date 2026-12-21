import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

/**
 * Whether users may downgrade from this release to an earlier one. Set it per
 * release: `true` only when earlier versions can still read the data this one
 * leaves behind, `false` when this release is one-way.
 */
const ALLOW_DOWNGRADE = false

export const current = VersionInfo.of({
  version: '1.11.0:2',
  releaseNotes: {
    en_US:
      'Rebuilt with StartOS SDK 5.0.1. Requires StartOS 0.4.3 or newer. Knuth is built from the project’s SV2 branch with BCH large-template support and the TemplateLimits cap, and Tor Routing now sends outbound peer traffic through the Tor SOCKS5 proxy. Backups now remove previously excluded blockchain data, peer lists and logs from existing backup targets.',
    es_ES:
      'Reconstruido con StartOS SDK 5.0.1. Requiere StartOS 0.4.3 o posterior. Knuth se compila desde la rama SV2 del proyecto con soporte de plantillas grandes de BCH y el límite de TemplateLimits, y el enrutamiento por Tor ahora envía el tráfico saliente con pares a través del proxy SOCKS5 de Tor. Las copias de seguridad ahora eliminan de los destinos existentes los datos de blockchain, las listas de pares y los registros excluidos anteriormente.',
    de_DE:
      'Mit StartOS SDK 5.0.1 neu gebaut. Erfordert StartOS 0.4.3 oder neuer. Knuth wird aus dem SV2-Zweig des Projekts mit Unterstützung großer BCH-Templates und der TemplateLimits-Grenze gebaut, und Tor-Routing leitet ausgehenden Peer-Verkehr jetzt über den SOCKS5-Proxy von Tor. Backups entfernen nun zuvor ausgeschlossene Blockchain-Daten, Peer-Listen und Protokolle aus bestehenden Backup-Zielen.',
    pl_PL:
      'Zbudowano ponownie z StartOS SDK 5.0.1. Wymaga StartOS 0.4.3 lub nowszego. Knuth jest budowany z gałęzi SV2 projektu z obsługą dużych szablonów BCH i ograniczeniem TemplateLimits, a routing przez Tor kieruje teraz wychodzący ruch do peerów przez proxy SOCKS5 Tor. Kopie zapasowe usuwają teraz wcześniej wykluczone dane blockchain, listy peerów i logi z istniejących miejsc docelowych.',
    fr_FR:
      'Reconstruit avec StartOS SDK 5.0.1. Nécessite StartOS 0.4.3 ou plus récent. Knuth est compilé depuis la branche SV2 du projet avec la prise en charge des grands modèles BCH et le plafond TemplateLimits, et le routage Tor envoie désormais le trafic sortant vers les pairs via le proxy SOCKS5 de Tor. Les sauvegardes suppriment désormais des cibles existantes les données de blockchain, les listes de pairs et les journaux auparavant exclus.',
  },
  migrations: {
    // Nothing to move: the public volume is written by init from store.json,
    // and the Template Provider setting defaults to off.
    up: async () => {},
    down: ALLOW_DOWNGRADE ? async () => {} : IMPOSSIBLE,
  },
})
