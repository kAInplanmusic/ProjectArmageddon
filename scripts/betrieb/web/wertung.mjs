/**
 * Bestenliste der Webseite (docs/konto-und-bestenliste.md): Elo-Wertung und Bestwerte, dauerhaft in der
 * Nutzerdatenbank. Der Spielserver meldet nur das Ergebnis der Partie (signiert); gerechnet wird HIER, mit denselben
 * Funktionen wie im Spielserver (`src/server/bestenliste.js`). So übersteht die Liste jede Neueinrichtung des Servers.
 *
 * Gewertet wird eine Partie mit mindestens zwei verschiedenen bekannten Web-Konten; Gäste zählen nicht.
 *
 * ## Genau einmal
 * `partien/<hash>` hält beim ersten Eintreffen die Elo-Änderungen fest (atomar per `neu`). Eine wiederholte Meldung
 * rechnet nicht neu, sondern nimmt diese Werte. Jeder Datensatz `wertung/<id>` merkt sich die zuletzt verbuchten
 * Partien im selben Schreibvorgang: Bricht die Verbuchung mittendrin ab, holt die Wiederholung nur das Fehlende nach.
 */
import { bestwerte, ELO_START, eloAenderung, rangliste, ranglistenStand } from '../../../src/server/bestenliste.js';
import { schluesselHash } from './speicher.mjs';

const PUNKTE = { sieg: 1, unentschieden: 0.5, niederlage: 0 };
const GRENZE = 10_000_000;
const GEMERKT = 50;
const zahl = w => { const n = Math.floor(Number(w)); return Number.isFinite(n) && n > 0 ? Math.min(n, GRENZE) : 0; };

const leereWertung = (id, name) => ({
  id, name, elo: ELO_START, partien: 0, siege: 0, niederlagen: 0, kills: 0, tode: 0, schaden: 0, schuesse: 0, treffer: 0,
  besteSchuesse: 0, zuletztAm: null, verbucht: [],
});

/**
 * Wertet eine geprüfte Meldung. @returns {Promise<{gewertet: boolean, vollstaendig: boolean}>}
 * `vollstaendig: false` heißt: Der Absender soll die Meldung wiederholen.
 */
export async function wertungVerbuchen(speicher, meldung, jetztMs) {
  const spieler = new Map();
  for (const sp of meldung.spieler) {
    const id = String(sp?.nutzerId ?? '');
    if (!/^[A-Za-z0-9-]{8,64}$/.test(id) || !Object.hasOwn(PUNKTE, sp?.ergebnis ?? '') || spieler.has(id)) continue;
    const nutzer = await speicher.lies('nutzer', id);
    if (nutzer) spieler.set(id, { id, name: nutzer.wert.name, ergebnis: sp.ergebnis, werte: sp.werte ?? {} });
  }
  if (spieler.size < 2) return { gewertet: false, vollstaendig: true };

  const partie = schluesselHash(meldung.meldungsId);
  const elo = new Map();
  for (const id of spieler.keys()) elo.set(id, (await speicher.lies('wertung', id))?.wert.elo ?? ELO_START);
  const deltas = {};
  for (const s of spieler.values()) {
    const andere = [...elo].filter(([id]) => id !== s.id).map(([, wert]) => wert);
    deltas[s.id] = eloAenderung(elo.get(s.id), andere, PUNKTE[s.ergebnis]);
  }
  const eintrag = { zeit: jetztMs, modus: String(meldung.modus ?? 'unbekannt').slice(0, 40), deltas };
  const gilt = await speicher.neu('partien', partie, eintrag) ? eintrag : (await speicher.lies('partien', partie))?.wert ?? eintrag;

  let vollstaendig = true;
  for (const s of spieler.values()) {
    let fertig = false;
    for (let i = 0; i < 5 && !fertig; i++) {
      const r = await speicher.lies('wertung', s.id);
      const alt = r?.wert ?? leereWertung(s.id, s.name);
      if (alt.verbucht.includes(partie)) { fertig = true; break; }
      const schuesse = zahl(s.werte.schuesse);
      const neu = {
        ...alt, name: s.name, elo: Math.max(0, alt.elo + (gilt.deltas[s.id] ?? 0)), partien: alt.partien + 1,
        siege: alt.siege + (s.ergebnis === 'sieg' ? 1 : 0), niederlagen: alt.niederlagen + (s.ergebnis === 'niederlage' ? 1 : 0),
        kills: alt.kills + zahl(s.werte.kills), tode: alt.tode + zahl(s.werte.tode), schaden: alt.schaden + zahl(s.werte.schaden),
        schuesse: alt.schuesse + schuesse, treffer: alt.treffer + zahl(s.werte.treffer), besteSchuesse: Math.max(alt.besteSchuesse, schuesse),
        zuletztAm: jetztMs, verbucht: [...alt.verbucht, partie].slice(-GEMERKT),
      };
      fertig = r ? await speicher.ersetze('wertung', s.id, neu, r.etag) : await speicher.neu('wertung', s.id, neu);
    }
    vollstaendig &&= fertig;
  }
  return { gewertet: true, vollstaendig };
}

/** Dieselbe Antwortform wie `GET /api/bestenliste` des Spielservers. */
export async function bestenliste(speicher) {
  const konten = await speicher.liste('wertung');
  const quelle = { kontenAlle: () => konten };
  return { eintraege: rangliste(quelle), bestwerte: bestwerte(quelle), stand: ranglistenStand(quelle) };
}
