export const short = {
  en_US: 'Knuth — High-performance C++ BCH full node',
  es_ES: 'Knuth: nodo completo de BCH de alto rendimiento en C++',
  de_DE: 'Knuth – leistungsstarker BCH-Vollknoten in C++',
  pl_PL: 'Knuth — wydajny pełny węzeł BCH w C++',
  fr_FR: 'Knuth : nœud complet BCH haute performance en C++',
}

export const long = {
  en_US:
    'Knuth is a high-performance Bitcoin Cash full node written in C++. It validates blocks, relays transactions, and syncs the BCH blockchain. This package exposes node settings, an optional Bitcoin-Cash-compatible JSON-RPC interface (Knuth v1.3.0+, including getblocktemplatelight and submitblocklight for mining pools), plus IPC/C-API and UTXOZ compatibility capabilities. gRPC is not exposed in this package version.',
  es_ES:
    'Knuth es un nodo completo de Bitcoin Cash de alto rendimiento escrito en C++. Valida bloques, retransmite transacciones y sincroniza la cadena de bloques de BCH. Este paquete ofrece ajustes del nodo, una interfaz JSON-RPC opcional compatible con Bitcoin Cash (Knuth v1.3.0+, con getblocktemplatelight y submitblocklight para pools de minería), además de las capacidades de compatibilidad IPC/C-API y UTXOZ. Esta versión del paquete no expone gRPC.',
  de_DE:
    'Knuth ist ein leistungsstarker, in C++ geschriebener Bitcoin-Cash-Vollknoten. Er validiert Blöcke, leitet Transaktionen weiter und synchronisiert die BCH-Blockchain. Dieses Paket bietet Knoteneinstellungen, eine optionale Bitcoin-Cash-kompatible JSON-RPC-Schnittstelle (Knuth v1.3.0+, einschließlich getblocktemplatelight und submitblocklight für Mining-Pools) sowie die Kompatibilitätsfunktionen IPC/C-API und UTXOZ. gRPC ist in dieser Paketversion nicht verfügbar.',
  pl_PL:
    'Knuth to wydajny pełny węzeł Bitcoin Cash napisany w C++. Weryfikuje bloki, przekazuje transakcje i synchronizuje blockchain BCH. Ten pakiet udostępnia ustawienia węzła, opcjonalny interfejs JSON-RPC zgodny z Bitcoin Cash (Knuth v1.3.0+, w tym getblocktemplatelight i submitblocklight dla pul wydobywczych), a także funkcje zgodności IPC/C-API i UTXOZ. W tej wersji pakietu gRPC nie jest udostępniane.',
  fr_FR:
    'Knuth est un nœud complet Bitcoin Cash haute performance écrit en C++. Il valide les blocs, relaie les transactions et synchronise la chaîne de blocs BCH. Ce paquet expose les paramètres du nœud, une interface JSON-RPC facultative compatible Bitcoin Cash (Knuth v1.3.0+, avec getblocktemplatelight et submitblocklight pour les pools de minage), ainsi que les capacités de compatibilité IPC/C-API et UTXOZ. gRPC n’est pas exposé dans cette version du paquet.',
}

export const i2pdDescription = {
  en_US:
    'Optional I2Pd package integration. When I2P Routing is on, Knuth connects to BCH peers over I2P through the I2Pd package’s SAM bridge.',
  es_ES:
    'Integración opcional con el paquete I2Pd. Cuando el enrutamiento por I2P está activado, Knuth se conecta con pares de BCH a través de I2P mediante el puente SAM del paquete I2Pd.',
  de_DE:
    'Optionale Integration des I2Pd-Pakets. Wenn I2P-Routing aktiviert ist, verbindet sich Knuth über die SAM-Brücke des I2Pd-Pakets mit BCH-Peers über I2P.',
  pl_PL:
    'Opcjonalna integracja z pakietem I2Pd. Gdy routing przez I2P jest włączony, Knuth łączy się z peerami BCH przez I2P za pomocą mostu SAM pakietu I2Pd.',
  fr_FR:
    'Intégration facultative du paquet I2Pd. Lorsque le routage I2P est activé, Knuth se connecte aux pairs BCH via I2P par le pont SAM du paquet I2Pd.',
}

export const torDescription = {
  en_US:
    'Optional Tor package integration. When Tor Routing is on, all outbound peer traffic is sent through the Tor package’s SOCKS5 proxy.',
  es_ES:
    'Integración opcional con el paquete Tor. Cuando el enrutamiento por Tor está activado, todo el tráfico saliente con pares se envía a través del proxy SOCKS5 del paquete Tor.',
  de_DE:
    'Optionale Integration des Tor-Pakets. Wenn Tor-Routing aktiviert ist, wird der gesamte ausgehende Peer-Verkehr über den SOCKS5-Proxy des Tor-Pakets geleitet.',
  pl_PL:
    'Opcjonalna integracja z pakietem Tor. Gdy routing przez Tor jest włączony, cały wychodzący ruch do peerów jest wysyłany przez proxy SOCKS5 pakietu Tor.',
  fr_FR:
    'Intégration facultative du paquet Tor. Lorsque le routage Tor est activé, tout le trafic sortant vers les pairs passe par le proxy SOCKS5 du paquet Tor.',
}
