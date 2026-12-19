/**
 * P1-2 (Rev.-2-Plan): `sitzungenAufraeumen` ist verdrahtet.
 *
 * Vorher: Die Methode existierte in BEIDEN Speichern (SQLite, JSON) und hatte
 * KEINEN Aufrufer — abgelaufene Sitzungszeilen wuchsen unbegrenzt (beim
 * Benutzen fielen sie durch die Prüfung in `konto.js`, die Zeilen blieben).
 * Jetzt: eigener Zeitgeber im GameServer (`PA_SESSION_SWEEP_MIN`, Default
 * 60 min, `0` = aus), Log-Ereignis `sitzungen_aufgeraeumt` mit `entfernt`,
 * Intervall und Env in `docs/betrieb.md`.
 *
 * K7: Die Datei liegt flach in `tests/` (kein `tests/server/`).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { GameServer } from '../src/server/gameServer.js';
import { KontoDienst } from '../src/server/konto.js';
import { oeffneSpeicher } from '../src/server/kontoSpeicher.js';
import { createCaptureLogger } from '../src/server/logger.js';

/** Legt einen Speicher mit einer abgelaufenen und einer gültigen Sitzung an. */
function dienstMitSitzungen(t, { art = 'json' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pa-sweep-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const speicher = oeffneSpeicher({ pfad: path.join(dir, 'konten.db'), art });
  const dienst = new KontoDienst({ speicher, logger: null });
  const jetzt = Date.now();
  // Das Konto zuerst: die Sitzungszeile hängt in SQLite an einer Fremdschlüssel.
  speicher.kontoAnlegen({
    id: 'konto-1', name: 'Sweep', nameKlein: 'sweep', passwortHash: 'scrypt$1$1$1$00$00', jetzt,
  });
  speicher.sitzungAnlegen({ tokenHash: 'abgelaufen', kontoId: 'konto-1', angelegtAm: jetzt - 10_000, laeuftAb: jetzt - 1_000 });
  speicher.sitzungAnlegen({ tokenHash: 'gueltig', kontoId: 'konto-1', angelegtAm: jetzt, laeuftAb: jetzt + 600_000 });
  return { dienst, speicher };
}

/** `intervalMs` nur setzen, wenn es genannt ist — sonst greift der Env-Default. */
function serverBauen({ dienst = null, logger, intervalMs } = {}) {
  const optionen = {
    konten: dienst, logger, serveStatic: () => false, persistence: null,
  };
  if (intervalMs !== undefined) optionen.sessionSweepIntervalMs = intervalMs;
  return new GameServer(optionen);
}

const warte = ms => new Promise(resolve => setTimeout(resolve, ms));

test('sitzungenAufraeumen entfernt nur Abgelaufenes und meldet entfernt:N', t => {
  const { dienst, speicher } = dienstMitSitzungen(t);
  const erfassung = createCaptureLogger();
  const server = serverBauen({ dienst, logger: erfassung.logger, intervalMs: 0 });

  const entfernt = server.sitzungenAufraeumen();

  assert.equal(entfernt, 1, 'genau die abgelaufene Sitzung fällt');
  assert.equal(speicher.sitzungFinden('gueltig') !== null, true, 'die gültige bleibt');
  assert.equal(speicher.sitzungFinden('abgelaufen'), null, 'die abgelaufene ist weg');
  const saetze = erfassung.datensaetze().filter(d => d.event === 'sitzungen_aufgeraeumt');
  assert.equal(saetze.length, 1, 'genau eine Meldung');
  assert.equal(saetze[0].entfernt, 1, 'Feld entfernt: N im Log');
});

test('SQLite-Fassung: gleiche Wirkung (auto, falls node:sqlite da)', t => {
  const { dienst, speicher } = dienstMitSitzungen(t, { art: 'auto' });
  const server = serverBauen({ dienst, logger: createCaptureLogger().logger, intervalMs: 0 });
  assert.equal(server.sitzungenAufraeumen(), 1);
  assert.equal(speicher.sitzungFinden('gueltig') !== null, true);
});

test('Periodik: startSessionSweep räumt im Takt, stopSessionSweep beendet', async t => {
  const { dienst } = dienstMitSitzungen(t);
  const erfassung = createCaptureLogger();
  const server = serverBauen({ dienst, logger: erfassung.logger, intervalMs: 25 });

  server.startSessionSweep();
  t.after(() => server.stopSessionSweep());
  await warte(150);
  const mitlauf = erfassung.datensaetze().filter(d => d.event === 'sitzungen_aufgeraeumt');
  assert.ok(mitlauf.length >= 1, `die Runde muss gelaufen sein (${mitlauf.length} Meldungen)`);
  assert.equal(mitlauf[0].entfernt, 1, 'der erste Takt entfernt die abgelaufene Zeile');

  server.stopSessionSweep();
  const stand = erfassung.zeilen.length;
  await warte(120);
  assert.equal(erfassung.zeilen.length, stand, 'nach stopSessionSweep läuft nichts mehr');
});

test('Intervall 0 (PA_SESSION_SWEEP_MIN=0) lässt den Zeitgeber stehen', async t => {
  const { dienst } = dienstMitSitzungen(t);
  const erfassung = createCaptureLogger();
  const server = serverBauen({ dienst, logger: erfassung.logger, intervalMs: 0 });

  server.startSessionSweep();
  t.after(() => server.stopSessionSweep());
  await warte(80);
  assert.equal(
    erfassung.datensaetze().filter(d => d.event === 'sitzungen_aufgeraeumt').length, 0,
    'bei Intervall 0 wird nichts angestoßen',
  );
});

test('PA_SESSION_SWEEP_MIN: Default 60 min, 5 -> 300000 ms, 0 -> aus', () => {
  const vorher = process.env.PA_SESSION_SWEEP_MIN;
  try {
    delete process.env.PA_SESSION_SWEEP_MIN;
    assert.equal(serverBauen().sessionSweepIntervalMs, 60 * 60_000, 'Default 60 min');
    process.env.PA_SESSION_SWEEP_MIN = '5';
    assert.equal(serverBauen().sessionSweepIntervalMs, 300_000, '5 Minuten');
    process.env.PA_SESSION_SWEEP_MIN = '0';
    assert.equal(serverBauen().sessionSweepIntervalMs, 0, '0 schaltet ab');
    process.env.PA_SESSION_SWEEP_MIN = 'unsinn';
    assert.equal(serverBauen().sessionSweepIntervalMs, 60 * 60_000, 'ungültig -> Default');
  } finally {
    if (vorher === undefined) delete process.env.PA_SESSION_SWEEP_MIN;
    else process.env.PA_SESSION_SWEEP_MIN = vorher;
  }
});

test('abgeschaltete Konten (konten: null): kein Öffnen, kein Log', () => {
  const erfassung = createCaptureLogger();
  const server = serverBauen({ dienst: null, logger: erfassung.logger, intervalMs: 0 });
  assert.equal(server.sitzungenAufraeumen(), 0, 'ohne Konten gibt es nichts zu räumen');
  assert.equal(
    erfassung.datensaetze().filter(d => d.event === 'sitzungen_aufgeraeumt').length, 0,
    'keine Meldung ohne Arbeit',
  );
});

test('close() stoppt den Sweep (kein Leck nach dem Herunterfahren)', async t => {
  const { dienst } = dienstMitSitzungen(t);
  const erfassung = createCaptureLogger();
  const server = serverBauen({ dienst, logger: erfassung.logger, intervalMs: 25 });
  const { url } = await server.listen(0);
  t.after(() => server.close().catch(() => {}));
  server.startSessionSweep();
  await warte(80);
  assert.ok(
    erfassung.datensaetze().filter(d => d.event === 'sitzungen_aufgeraeumt').length >= 1,
    'vor close läuft die Runde',
  );

  await server.close();
  const stand = erfassung.zeilen.length;
  await warte(120);
  assert.equal(erfassung.zeilen.length, stand, 'nach close läuft kein Sweep mehr');
  assert.ok(url, 'Server lief (Listen-Beleg)');
});
