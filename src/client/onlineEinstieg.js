/**
 * Weg in die Online-Partie (Audit 2026-12-25, F4 bis F9, F13).
 *
 * Es gibt kein lokales Spiel und keine Bots: Jedes Team braucht einen Menschen am eigenen Gerät. Diese Datei
 * entscheidet, wohin „Spielen“ führt, und sagt, was fehlt, wenn kein Server da ist. Den Stand des Spielservers meldet
 * im Web-Build `webStart.js` über `setzeServerstand`; liefert der Spielserver die Seite selbst aus, ist er das Ziel.
 *
 * Der lokale Startweg bleibt nur im Entwicklungsserver (Tests, Werkzeuge); Replays laufen über einen eigenen Weg.
 *
 * @module onlineEinstieg
 */
import { oeffneReiter } from './menueReiter.js';

const LOBBY_ID = /^[A-Za-z0-9-]{4,64}$/;

const STAND = {
  '': { fehlt: 'Noch keine Verbindung zum Spielserver. Einen Moment, bitte.', home: 'Spielserver wird abgefragt …', knopf: 'Spielen' },
  aus: { fehlt: 'Der Spielserver ist aus. Mit dem Startcode kannst du ihn starten.', home: 'Spielserver: aus. Zum Spielen erst starten.', knopf: 'Server starten' },
  startet: { fehlt: 'Der Spielserver startet noch. Das dauert etwa 2 bis 4 Minuten.', home: 'Spielserver startet (etwa 2 bis 4 Minuten) …', knopf: 'Serverstand' },
  sichert: { fehlt: 'Der Spielserver sichert sich gerade und schaltet ab. Danach kannst du ihn neu starten.', home: 'Spielserver schaltet gerade ab.', knopf: 'Serverstand' },
  bereit: { fehlt: '', home: 'Spielserver: bereit.', knopf: 'Online spielen' },
};

/** Lobby-ID aus einem Einladungslink (`?lobby=…`), sonst null. */
export function leseEinladung(ort = globalThis.location) {
  const id = new URLSearchParams(ort?.search ?? '').get('lobby')?.trim() ?? '';
  return LOBBY_ID.test(id) ? id : null;
}

/** Einladungslink zu einer Lobby: dieselbe Seite, nur mit der Lobby-ID. */
export function einladungslink(lobbyId, ort = globalThis.location) {
  return `${ort.origin}${ort.pathname}?lobby=${encodeURIComponent(lobbyId)}`;
}

/** Übernimmt eine Einladung ins Menü. Liefert die Lobby-ID oder null. */
export function uebernimmEinladung(doc = document, ort = globalThis.location) {
  const id = leseEinladung(ort);
  const feld = doc.getElementById('cfg-lobby');
  if (!id || !feld) return null;
  feld.value = id;
  oeffneReiter('online', doc);
  zeigeKnopf(doc);
  return id;
}

/** Nimmt die Lobby-ID aus dem Menü und leert Feld und Adresse: Sie gilt für EINEN Beitritt, nicht für die nächste Partie. */
export function nimmLobbyId(doc = document, fenster = globalThis.window) {
  const feld = doc.getElementById('cfg-lobby');
  const id = feld?.value?.trim() ?? '';
  if (feld) feld.value = '';
  if (leseEinladung(fenster?.location)) fenster.history.replaceState(null, '', fenster.location.pathname);
  zeigeKnopf(doc);
  return id;
}

/** Beschriftung des Hauptknopfs auf dem Startbildschirm. */
function zeigeKnopf(doc) {
  const knopf = doc.getElementById('home-start');
  if (!knopf) return;
  const web = doc.documentElement.dataset.paWeb === '1';
  const stand = STAND[doc.documentElement.dataset.paServer ?? ''] ?? STAND[''];
  const eingeladen = Boolean(doc.getElementById('cfg-lobby')?.value?.trim());
  knopf.textContent = web && stand !== STAND.bereit ? stand.knopf : eingeladen ? 'Partie beitreten' : web ? stand.knopf : 'Spielen';
}

/** Meldet den Stand des Spielservers (nur Web-Build). `zustand`: aus | startet | bereit | sichert | '' (unbekannt). */
export function setzeServerstand(zustand, doc = document) {
  const daten = doc.documentElement.dataset;
  const neu = STAND[zustand] ? zustand : '';
  const zeile = doc.getElementById('home-status');
  if (daten.paWeb === '1' && daten.paServer === neu) return;
  daten.paWeb = '1';
  daten.paServer = neu;
  if (zeile) { zeile.hidden = false; zeile.textContent = STAND[neu].home; zeile.dataset.zustand = neu; }
  const hinweis = doc.getElementById('start-hinweis');
  if (hinweis) hinweis.textContent = '';
  zeigeKnopf(doc);
}

/**
 * Wohin führt ein Start aus dem Menü?
 * @returns {{serverUrl: string} | {lokal: true} | {fehlt: string}}
 */
export function startZiel(doc = document, { entwicklung = Boolean(import.meta.env?.DEV), ort = globalThis.location } = {}) {
  const serverUrl = doc.getElementById('cfg-server')?.value?.trim() ?? '';
  if (serverUrl) return { serverUrl };
  if (doc.documentElement.dataset.paWeb === '1') {
    return { fehlt: (STAND[doc.documentElement.dataset.paServer ?? ''] ?? STAND['']).fehlt || STAND[''].fehlt };
  }
  // Ohne Web-Zugang liefert der Spielserver die Seite selbst aus: Er ist das Ziel.
  return entwicklung ? { lokal: true } : { serverUrl: ort.origin };
}

/** Sagt, was zum Start fehlt, und führt dorthin, wo es sich beheben lässt. */
export function meldeFehlt(text, doc = document) {
  oeffneReiter('online', doc);
  const hinweis = doc.getElementById('start-hinweis');
  if (hinweis) hinweis.textContent = text;
  const code = doc.getElementById('pa-startcode');
  if (code && code.offsetParent !== null) code.focus();
  return { ok: false, error: text };
}

/** Rückfrage des Browsers beim Neuladen oder Schließen, solange eine Online-Partie läuft (F9). */
export function schuetzeVorNeuladen(laeuft, fenster = globalThis.window) {
  fenster?.addEventListener?.('beforeunload', e => {
    if (!laeuft()) return;
    e.preventDefault();
    e.returnValue = '';
  });
}
