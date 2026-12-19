/**
 * P2-1 (Rev.-2-Plan): Direkte Tests für Profilsicherung.
 *
 * Schritt-0-Befund (2026-12-19): `tests/profil-anzeige.test.js` behandelt die
 * Anzeige (anderes Thema), `identity.js` hatte nur indirekte Treffer — die
 * Lücke stand so in der Planung.
 *
 * Was hier drin ist:
 *  - Round-trip Export/Import über `sicherungAlsText` → `sicherungAusText`
 *  - kaputtes JSON, falsches Format, falsche/fehlende Version, fehlende
 *    Felder, falsche Typen, unbekannte Felder, Sortierung der Erfolge
 *  - DOM-Teil (`bindeProfilSicherung`) mit Stub-Dokument: Knöpfe, Dateiwahl,
 *    Lesefehler, Zurücksetzen der Dateiauswahl
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  SICHERUNG_FORMAT,
  SICHERUNG_VERSION,
  erstelleSicherung,
  sicherungAlsText,
  sicherungAusText,
} from '../src/shared/identity.js';
import { bindeProfilSicherung } from '../src/client/profilSicherung.js';

const PROFIL = {
  name: 'Ada',
  fraktion: 'licht',
  partien: 12,
  siege: 7,
  niederlagen: 5,
  serie: 2,
  serieRekord: 4,
  schuesse: 100,
  treffer: 60,
  schaden: 480.5,
  absorbierterSchaden: 120,
  zuege: 300,
  spielzeitSekunden: 3600,
  waffen: { gewehr: 3 },
  fraktionen: { licht: 1 },
  erfolge: ['erster-sieg', 'blitz'],
};

test('Round-trip: Text exportieren und einlesen gibt das Profil zurück', () => {
  const text = sicherungAlsText(PROFIL, { erstelltAm: '2026-12-19T00:00:00.000Z' });
  const pruefung = sicherungAusText(text);
  assert.equal(pruefung.ok, true, pruefung.fehler);
  assert.equal(pruefung.fehler, null);
  assert.deepEqual(pruefung.profil, { ...PROFIL, erfolge: ['blitz', 'erster-sieg'] },
    'bekannte Felder kommen zurück, Erfolge sortiert');
});

test('Round-trip: die Hüllform trägt Format und aktuelle Version', () => {
  const daten = erstelleSicherung(PROFIL, { erstelltAm: '2026-12-19' });
  assert.equal(daten.format, SICHERUNG_FORMAT);
  assert.equal(daten.version, SICHERUNG_VERSION);
  assert.equal(daten.erstelltAm, '2026-12-19');
  assert.deepEqual(daten.profil, PROFIL);
});

test('Kaputtes JSON und fremde Strukturen werden abgewiesen', () => {
  assert.match(sicherungAusText('{kein json').fehler, /kein gültiges JSON/);
  assert.equal(sicherungAusText('"text"').ok, false);
  assert.equal(sicherungAusText('[1,2,3]').ok, false, 'Array ist kein Objekt');
  assert.equal(sicherungAusText(null).ok, false);
});

test('Falsches Format und falsche Version werden abgewiesen', () => {
  const falschFormat = sicherungAusText(JSON.stringify({ format: 'anderes', version: 1, profil: {} }));
  assert.equal(falschFormat.ok, false);
  assert.match(falschFormat.fehler, /keine ProjectArmageddon-Sicherung/);

  const neu = sicherungAusText(JSON.stringify({ format: SICHERUNG_FORMAT, version: 99, profil: {} }));
  assert.equal(neu.ok, false);
  assert.match(neu.fehler, /neueren Fassung/);

  const ohneVersion = sicherungAusText(JSON.stringify({ format: SICHERUNG_FORMAT, version: '1', profil: {} }));
  assert.equal(ohneVersion.ok, false);
  assert.match(ohneVersion.fehler, /keine gültige Version/);

  const ohneProfil = sicherungAusText(JSON.stringify({ format: SICHERUNG_FORMAT, version: 1 }));
  assert.equal(ohneProfil.ok, false);
  assert.match(ohneProfil.fehler, /kein Profil/);
});

test('Falsche Feldtypen werden abgewiesen, unbekannte Felder fallen raus', () => {
  const zahlKaputt = sicherungAusText(JSON.stringify(
    { format: SICHERUNG_FORMAT, version: 1, profil: { partien: 'zwölf' } },
  ));
  assert.equal(zahlKaputt.ok, false);
  assert.match(zahlKaputt.fehler, /Feld „partien" ist keine Zahl/);

  const textKaputt = sicherungAusText(JSON.stringify(
    { format: SICHERUNG_FORMAT, version: 1, profil: { name: 42 } },
  ));
  assert.equal(textKaputt.ok, false);
  assert.match(textKaputt.fehler, /Feld „name" ist kein Text/);

  const waffenKaputt = sicherungAusText(JSON.stringify(
    { format: SICHERUNG_FORMAT, version: 1, profil: { waffen: 'abc' } },
  ));
  assert.equal(waffenKaputt.ok, false);
  assert.match(waffenKaputt.fehler, /Feld „waffen" ist keine Zuordnung/);

  const erfolgeKaputt = sicherungAusText(JSON.stringify(
    { format: SICHERUNG_FORMAT, version: 1, profil: { erfolge: [1, 2] } },
  ));
  assert.equal(erfolgeKaputt.ok, false);
  assert.match(erfolgeKaputt.fehler, /Liste von Kennungen/);

  const mitUnbekannt = sicherungAusText(JSON.stringify(
    { format: SICHERUNG_FORMAT, version: 1, profil: { name: 'Ada', hack: 'danach' } },
  ));
  assert.equal(mitUnbekannt.ok, true);
  assert.deepEqual(Object.keys(mitUnbekannt.profil), ['name'], 'nur bekannte Felder überleben');
});

/*
 * DOM-Teil: Stub-Dokument mit den zwei Knöpfen und der Dateiauswahl.
 * `bindeProfilSicherung` soll nur verdrahten — die Spiellogik liegt im
 * Rückruf (`spiel.profilSichern`/`profilLaden`), deshalb reichen Stubs.
 */
function stubElement(ergaenze = {}) {
  return {
    listener: null,
    addEventListener(ereignis, fn) {
      this.ereignis = ereignis;
      this.listener = fn;
    },
    click() { this.geklickt = (this.geklickt ?? 0) + 1; },
    files: [],
    value: 'alt',
    ...ergaenze,
  };
}

function stubDokument() {
  const knoepfe = {
    'profil-export': stubElement(),
    'profil-import': stubElement(),
    'profil-import-datei': stubElement(),
  };
  return { knoepfe, dokument: { getElementById: id => knoepfe[id] ?? null } };
}

test('DOM: Export-Knopf ruft spiel.profilSichern, Import-Knopf öffnet die Dateiauswahl', async () => {
  const { dokument, knoepfe } = stubDokument();
  const aufrufe = { gesichert: 0, geladen: null };
  bindeProfilSicherung(
    { profilSichern: () => { aufrufe.gesichert += 1; }, profilLaden: () => {} },
    { dokument },
  );

  knoepfe['profil-export'].listener();
  assert.equal(aufrufe.gesichert, 1);

  knoepfe['profil-import'].listener();
  assert.equal(knoepfe['profil-import-datei'].geklickt, 1, 'Dateiauswahl wird geöffnet');
  void aufrufe;
});

test('DOM: Dateiwahl liest die Datei und ruft profilLaden mit dem Text', async () => {
  const { dokument, knoepfe } = stubDokument();
  let geladen = null;
  bindeProfilSicherung({ profilSichern() {}, profilLaden: text => { geladen = text; } }, { dokument });

  const dateiAuswahl = knoepfe['profil-import-datei'];
  dateiAuswahl.files = [{ text: () => Promise.resolve('SICHERUNGSTEXT') }];
  dateiAuswahl.listener();
  await new Promise(resolve => setImmediate(resolve));

  assert.equal(geladen, 'SICHERUNGSTEXT');
  assert.equal(dateiAuswahl.value, '', 'dieselbe Datei ist erneut wählbar');
});

test('DOM: ohne Datei passiert nichts, Lesefehler geht ans Protokoll', async () => {
  const { dokument, knoepfe } = stubDokument();
  let geladen = 0;
  const meldungen = [];
  bindeProfilSicherung(
    { profilSichern() {}, profilLaden: () => { geladen += 1; } },
    { dokument, melde: (text, art) => meldungen.push({ text, art }) },
  );

  const dateiAuswahl = knoepfe['profil-import-datei'];
  assert.equal(dateiAuswahl.ereignis, 'change', 'Dateiauswahl lauscht auf change');
  dateiAuswahl.files = [];
  dateiAuswahl.listener();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(geladen, 0, 'ohne gewählte Datei kein Import');

  dateiAuswahl.files = [{ text: () => Promise.reject(new Error('kriegt nicht hin')) }];
  dateiAuswahl.listener();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(geladen, 0, 'fehlgeschlagener Import lädt nichts');
  assert.equal(meldungen.length, 1);
  assert.match(meldungen[0].text, /Sicherung nicht lesbar: kriegt nicht hin/);
  assert.equal(meldungen[0].art, 'danger');
  assert.equal(dateiAuswahl.value, '', 'auch beim Fehler wird zurückgesetzt');
});

test('DOM: ohne Dokument und ohne Elemente wirft bindeProfilSicherung nicht', () => {
  assert.doesNotThrow(() => bindeProfilSicherung({ profilSichern() {}, profilLaden() {} }, { dokument: null }));
  assert.doesNotThrow(() => bindeProfilSicherung({ profilSichern() {}, profilLaden() {} }, {
    dokument: { getElementById: () => null },
  }));
});
