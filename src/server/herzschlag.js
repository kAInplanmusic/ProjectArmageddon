/**
 * Herzschlag der WebSocket-Verbindungen.
 *
 * Verschwindet ein Gerät ohne Abschied (WLAN weg, Telefon aus), bleibt die TCP-Verbindung halb offen: Der
 * Server hielt den Spieler bis zum TCP-Timeout für verbunden. Die Sitzung blieb stehen, und die
 * Leerlauf-Abschaltung des Knotens (`scripts/betrieb/idle-watch.sh`) sah weiter Spieler. Browser beantworten
 * das Ping-Rahmenpaket von selbst, der Client braucht dafür keinen Code.
 *
 * @module server/herzschlag
 */

/** Abstand der Pings (ms). */
export const HERZSCHLAG_MS = 30_000;
/** So viele unbeantwortete Pings in Folge beenden die Verbindung. */
export const HERZSCHLAG_FEHLEND_MAX = 2;

/**
 * @param {import('ws').WebSocketServer} wsServer
 * @param {{intervallMs?: number, fehlendMax?: number, logger?: object|null}} [optionen]
 * @returns {() => void} hält den Herzschlag an
 */
export function starteHerzschlag(wsServer, { intervallMs = HERZSCHLAG_MS, fehlendMax = HERZSCHLAG_FEHLEND_MAX, logger = null } = {}) {
  /** Unbeantwortete Pings je Verbindung. */
  const offen = new WeakMap();
  const zeitgeber = setInterval(() => {
    for (const socket of wsServer.clients) {
      if (!offen.has(socket)) socket.on('pong', () => offen.set(socket, 0));
      const fehlend = offen.get(socket) ?? 0;
      if (fehlend >= fehlendMax) {
        logger?.info('herzschlag_verloren', 'Verbindung antwortet nicht mehr — beendet', { fehlend });
        socket.terminate(); // löst `close` aus: Platz frei, Mitspieler erfahren es
        continue;
      }
      offen.set(socket, fehlend + 1);
      if (socket.readyState === 1) socket.ping();
    }
  }, intervallMs);
  zeitgeber.unref?.();
  return () => clearInterval(zeitgeber);
}
