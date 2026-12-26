/**
 * Online-Einstieg (`client/onlineEinstieg.js`, `client/warteraum.js`; Audit 2026-12-25, F4 bis F10):
 * kein lokaler Start in der ausgelieferten Seite, Einladungslink, Plätze im Warteraum.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { einladungslink, leseEinladung, nimmLobbyId, startZiel } from '../src/client/onlineEinstieg.js';
import { plaetzeJeTeam, warteText } from '../src/client/warteraum.js';

const ort = { origin: 'https://spiel.example', pathname: '/', search: '' };
const seite = ({ server = '', lobby = '', daten = {} } = {}) => {
  const felder = { 'cfg-server': { value: server }, 'cfg-lobby': { value: lobby } };
  return { felder, documentElement: { dataset: daten }, getElementById: id => felder[id] ?? null };
};

test('Ausgelieferte Seite: nie ein lokaler Start', () => {
  assert.deepEqual(startZiel(seite(), { entwicklung: false, ort }), { serverUrl: ort.origin }, 'der Spielserver liefert die Seite aus');
  for (const stand of ['', 'aus', 'startet', 'sichert', 'bereit']) {
    // `entwicklung: true` mit Web-Zugang: Auch dann gilt der Zugang, nicht der lokale Weg.
    const ziel = startZiel(seite({ daten: { paWeb: '1', paServer: stand } }), { entwicklung: true, ort });
    assert.ok(ziel.fehlt?.length > 0, `Stand „${stand}“ ohne Adresse muss sagen, was fehlt`);
  }
  assert.deepEqual(startZiel(seite({ server: ' https://s.example ', daten: { paWeb: '1', paServer: 'bereit' } }), { ort }), { serverUrl: 'https://s.example' });
  assert.deepEqual(startZiel(seite(), { entwicklung: true, ort }), { lokal: true }, 'nur im Entwicklungsserver');
});

test('Einladungslink führt zur selben Lobby, Unsinn wird verworfen', () => {
  const link = new URL(einladungslink('a1b2-c3', ort));
  assert.equal(link.href, 'https://spiel.example/?lobby=a1b2-c3');
  assert.equal(leseEinladung(link), 'a1b2-c3');
  for (const search of ['', '?lobby=', '?lobby=<script>', `?lobby=${'a'.repeat(99)}`]) assert.equal(leseEinladung({ search }), null, search);
});

test('Eine Lobby-ID gilt für einen Beitritt, danach sind Feld und Adresse leer', () => {
  const doc = seite({ lobby: ' a1b2c3 ' });
  let adresse = null;
  const fenster = { location: { search: '?lobby=a1b2c3', pathname: '/' }, history: { replaceState: (a, b, url) => { adresse = url; } } };
  assert.equal(nimmLobbyId(doc, fenster), 'a1b2c3');
  assert.equal(doc.felder['cfg-lobby'].value, '');
  assert.equal(adresse, '/');
});

test('Warteraum: ein Eintrag je Team, auch ohne `seats` vom Server', () => {
  const seats = [
    { seatIndex: 0, teamId: 0, name: 'Wodan', connected: true }, { seatIndex: 1, teamId: 0, name: 'Wodan', connected: true },
    { seatIndex: 2, teamId: 2, name: 'Frigg', connected: false },
  ];
  assert.deepEqual(plaetzeJeTeam({ teams: 3, besetzteTeams: 1, seats }, 0), [
    { team: 0, name: 'Wodan', verbunden: true, du: true },
    { team: 1, name: null, verbunden: false, du: false },
    { team: 2, name: 'Frigg', verbunden: false, du: false },
  ]);
  assert.deepEqual(plaetzeJeTeam({ teams: 2, besetzteTeams: 1 }).map(p => p.name), ['besetzt', null]);
  assert.match(warteText({ teams: 2, besetzteTeams: 1 }), /1\/2 Teams besetzt, ein Mensch fehlt/);
  assert.match(warteText({ teams: 4, besetzteTeams: 1 }), /3 Menschen fehlen/);
});
