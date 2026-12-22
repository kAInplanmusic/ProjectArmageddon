/**
 * Grenzen und Einstellungen der Leitung Server → Client.
 *
 * @module server/netzGrenzen
 */

/**
 * Stau eines Empfängers in Byte (`socket.bufferedAmount`), ab dem ihm KEIN Snapshot mehr nachgeschoben wird.
 * Ein Snapshot ist nach 50 ms veraltet; in den Stau gehängt käme er nur verspätet an. 64 KiB sind bei den
 * gemessenen 3–8 KB/s je Client schon gut 8 s Rückstand. Ereignisse tragen Zustand und gehen weiter raus.
 */
export const SNAPSHOT_STAU_BYTE = 64 * 1024;

/** Stau, ab dem die Verbindung beendet wird: Der Empfänger liest nicht mehr, der Puffer wüchse ohne Ende. */
export const ABBRUCH_STAU_BYTE = 4 * 1024 * 1024;

/**
 * `permessage-deflate` nur für große Nachrichten (Wasserfeld, Bestände, Lobby-Zustand, Kraterliste). Snapshots
 * und Ereignisse liegen unter der Schwelle und bleiben unkomprimiert. Ohne Kontextübernahme: je Verbindung
 * bleibt kein zlib-Speicher stehen.
 */
export const WS_KOMPRESSION = Object.freeze({
  threshold: 1024,
  serverNoContextTakeover: true,
  clientNoContextTakeover: true,
  zlibDeflateOptions: { level: 6, memLevel: 7 },
});
