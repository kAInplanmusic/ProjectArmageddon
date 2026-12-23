/**
 * Bestenliste der Webseite (scripts/betrieb/web/wertung.mjs): Elo und Bestwerte liegen dauerhaft in der
 * Nutzerdatenbank. Läuft gegen den Arbeitsspeicher UND die D1-Hülle über echtem SQLite.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { erzeugeD1Speicher, SpeicherImSpeicher } from '../scripts/betrieb/web/speicher.mjs';
import { NutzerDienst } from '../scripts/betrieb/web/nutzer.mjs';
import { bestenliste, wertungVerbuchen } from '../scripts/betrieb/web/wertung.mjs';
import { behandle } from '../scripts/betrieb/web/gateway-kern.mjs';
import { eloAenderung } from '../src/server/bestenliste.js';
import { signiereMeldung } from '../src/server/webAnbindung.js';
import { fakeD1 } from './helfer/fake-d1.mjs';

const T = 1_800_000_000_000;
const werte = (extra = {}) => ({ schuesse: 5, treffer: 3, fehlschuesse: 2, kills: 1, schaden: 100, tode: 0, ...extra });
const speicher = { Arbeitsspeicher: async () => new SpeicherImSpeicher(), D1: () => erzeugeD1Speicher(fakeD1()) };

async function aufbau(bau) {
  const s = await bau(); const dienst = new NutzerDienst({ speicher: s, jetzt: () => T });
  const ids = {};
  for (const name of ['Wodan', 'Frigg', 'Donar']) {
    ids[name] = (await dienst.nutzerAnlegen({ name, email: `${name}@example.org`, passwortHash: 'pbkdf2$1$00$00' })).nutzer.id;
  }
  const meldung = (meldungsId, ...sp) => ({ v: 1, meldungsId, beendetAm: T, modus: '2x1', spieler: sp.map(([n, ergebnis, w]) => ({ nutzerId: ids[n] ?? n, ergebnis, werte: w ?? werte() })) });
  return { s, dienst, ids, meldung };
}

for (const [name, bau] of Object.entries(speicher)) {
  test(`Web-Bestenliste ${name}: Elo wie im Spielserver, Reihenfolge, Bestwerte; wiederholte Meldung zählt einmal`, async () => {
    const { s, dienst, meldung } = await aufbau(bau);
    const m = meldung('L1-1', ['Wodan', 'sieg', werte({ schuesse: 9 })], ['Frigg', 'niederlage', werte({ kills: 0, tode: 1 })]);
    assert.equal((await dienst.statistikVerbuchen(m)).gewertet, true);
    await dienst.statistikVerbuchen(m);
    const b = await bestenliste(s);
    assert.deepEqual(b.eintraege.map(e => [e.platz, e.name, e.elo, e.partien, e.siege, e.niederlagen]), [[1, 'Wodan', 1016, 1, 1, 0], [2, 'Frigg', 984, 1, 0, 1]]);
    assert.deepEqual([b.bestwerte.meisteSchuesse.name, b.bestwerte.meisteSchuesse.wert], ['Wodan', 9]);
    assert.equal(b.bestwerte.schlechtesteKd.name, 'Frigg');
    await dienst.statistikVerbuchen(meldung('L2-1', ['Frigg', 'sieg'], ['Wodan', 'niederlage']));
    const nach = await bestenliste(s);
    assert.deepEqual(nach.eintraege.map(e => [e.name, e.elo]), [['Frigg', 1001], ['Wodan', 999]], 'Außenseitersieg bringt mehr');
    assert.doesNotMatch(JSON.stringify(nach), /example\.org|pbkdf2|verbucht/, 'keine Adressen, Hashes oder Interna');
  });

  test(`Web-Bestenliste ${name}: unter zwei bekannten Konten wird nicht gewertet`, async () => {
    const { s, dienst, meldung } = await aufbau(bau);
    for (const m of [meldung('a', ['Wodan', 'sieg']), meldung('b', ['Wodan', 'sieg'], ['unbekannt-1234', 'niederlage']), meldung('c', ['Wodan', 'sieg'], ['Wodan', 'niederlage'])]) {
      assert.equal((await dienst.statistikVerbuchen(m)).gewertet, false);
    }
    assert.deepEqual((await bestenliste(s)).eintraege, []);
  });

  test(`Web-Bestenliste ${name}: Abbruch mittendrin — die Wiederholung holt nur das Fehlende nach, mit denselben Elo-Werten`, async () => {
    const { s, ids, meldung } = await aufbau(bau);
    const m = meldung('L9-1', ['Wodan', 'sieg'], ['Frigg', 'niederlage'], ['Donar', 'niederlage']);
    const neu = s.neu.bind(s); let wertungen = 0;
    s.neu = async (bereich, ...rest) => { if (bereich === 'wertung' && ++wertungen === 2) throw new Error('D1 weg'); return neu(bereich, ...rest); };
    await assert.rejects(wertungVerbuchen(s, m, T), /D1 weg/);
    s.neu = neu;
    assert.equal((await s.lies('wertung', ids.Wodan)).wert.elo, 1016);
    assert.deepEqual(await wertungVerbuchen(s, m, T), { gewertet: true, vollstaendig: true });
    // Soll aus der Regel des Spielservers: alle drei starten gleich, jeder Verlierer verliert voll (-16).
    const verlierer = 1000 + eloAenderung(1000, [1000, 1000], 0);
    assert.equal(verlierer, 984);
    assert.deepEqual((await bestenliste(s)).eintraege.map(e => [e.name, e.elo, e.partien]).sort(), [['Donar', verlierer, 1], ['Frigg', verlierer, 1], ['Wodan', 1016, 1]]);
  });
}

test('Web-Bestenliste: Endpunkt nur für Angemeldete; die signierte Meldung füllt ihn; Dauerkonflikt meldet 503 zum Wiederholen', async () => {
  const { s, dienst, meldung } = await aufbau(speicher.Arbeitsspeicher);
  const { hashePasswort } = await import('../scripts/betrieb/web/hash.mjs');
  const env = { PA_WEB_GEHEIMNIS: 'g'.repeat(40), PA_SPIEL_GEHEIMNIS: 's'.repeat(40), PA_REGISTRIER_HASH: await hashePasswort('Anmeldung-1') };
  const d = { env, speicher: s, jetzt: () => T, sleep: async () => {} };
  const url = 'https://www.projectarmageddon.de/api/web/';
  assert.equal((await behandle(new Request(`${url}bestenliste`), d)).status, 401);
  const body = JSON.stringify(meldung('L1-1', ['Wodan', 'sieg'], ['Frigg', 'niederlage']));
  const gesendet = await behandle(new Request(`${url}statistik`, { method: 'POST', body, headers: { 'x-pa-zeit': String(T), 'x-pa-signatur': signiereMeldung(env.PA_SPIEL_GEHEIMNIS, T, body) } }), d);
  assert.equal((await gesendet.json()).gewertet, true);
  const reg = await behandle(new Request(`${url}registrieren`, { method: 'POST', body: JSON.stringify({ email: 'z@example.org', name: 'Zaungast', passwort: 'geheim-1234', anmeldepasswort: 'Anmeldung-1' }), headers: { origin: 'https://www.projectarmageddon.de', 'x-pa-web': '1' } }), d);
  const r = await behandle(new Request(`${url}bestenliste`, { headers: { cookie: reg.headers.get('set-cookie').split(';')[0] } }), d);
  assert.equal(r.status, 200);
  assert.deepEqual((await r.json()).eintraege.map(e => e.name), ['Wodan', 'Frigg']);

  const ersetze = s.ersetze.bind(s);
  s.ersetze = async (bereich, ...rest) => (bereich === 'wertung' ? false : ersetze(bereich, ...rest));
  assert.equal((await dienst.statistikVerbuchen(meldung('L2-1', ['Wodan', 'sieg'], ['Frigg', 'niederlage']))).status, 503);
});
