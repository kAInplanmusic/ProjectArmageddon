/**
 * Profil und Rangliste der Webseite (EndSSOT 6.2 KONTO-2/3): Kennzahlen aus dem Spiel, Meldung, Speicherung, Schnittstelle.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { MatchStats } from '../src/shared/stats.js';
import { baueMeldung } from '../src/server/webAnbindung.js';
import { SpeicherImSpeicher } from '../scripts/betrieb/web/speicher.mjs';
import { NutzerDienst, PROFIL, pruefeFoto, saubereBio } from '../scripts/betrieb/web/nutzer.mjs';
import { behandle } from '../scripts/betrieb/web/gateway-kern.mjs';
import { neueSitzung } from '../scripts/betrieb/web/nutzer.mjs';
import { ausschnitt, bestenNachSchaden, fotoUrl, kennzahlen } from '../src/client/webProfil.js';

const T = 1_800_000_000_000;
const EINHEIT = 'nullpointer-exception';
const JPEG = `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)]).toString('base64')}`;

function partie() {
  const s = new MatchStats({ teams: new Map([[1, 0], [2, 0], [3, 1]]), einheiten: new Map([[1, EINHEIT], [2, 'pyrofox-a'], [3, 'stalker-predax']]) });
  s.feed({ type: 'jumped', payload: { playerId: 1 } }, 1);
  s.feed({ type: 'jumped', payload: { playerId: 1 } }, 2);
  s.feed({ type: 'shot', payload: { playerId: 1, weaponId: 'pa_001' } }, 10);
  s.feed({ type: 'damage', payload: { attackerId: 1, entityId: 3, amount: 30 } }, 20);
  s.feed({ type: 'damage', payload: { attackerId: 1, entityId: 1, amount: 5 } }, 20);
  s.feed({ type: 'damage', payload: { attackerId: 1, entityId: 2, amount: 5 } }, 20);
  s.feed({ type: 'shot', payload: { playerId: 2, weaponId: 'pa_002' } }, 1000);
  s.feed({ type: 'damage', payload: { attackerId: 2, entityId: 3, amount: 70 } }, 1010);
  s.feed({ type: 'death', payload: { entityId: 3 } }, 1010);
  s.feed({ type: 'damage', payload: { attackerId: 2, entityId: 1, amount: 9 } }, 5000); // zu spät für den Schuss
  s.feed({ type: 'match_over', payload: { winnerTeamId: 0 } }, 5001);
  return s;
}

test('Kennzahlen: Sprünge, Selbsttreffer (je Schuss einmal), Schaden je Einheit und Waffe', () => {
  const s = partie();
  const z = s.fuerMehrere([1, 2]);
  assert.deepEqual([z.spruenge, z.selbsttreffer, z.schaden, z.treffer], [2, 1, 100, 2]);
  assert.deepEqual(s.aufschluesselung([1, 2]), {
    einheiten: { [EINHEIT]: { schaden: 30, kills: 0, einsaetze: 1 }, 'pyrofox-a': { schaden: 70, kills: 1, einsaetze: 1 } },
    waffen: { pa_001: { schuesse: 1, treffer: 1, schaden: 30 }, pa_002: { schuesse: 1, treffer: 1, schaden: 70 } },
  });
});

async function aufbau() {
  const speicher = new SpeicherImSpeicher();
  const dienst = new NutzerDienst({ speicher, jetzt: () => T, sleep: async () => {} });
  const lege = async name => (await dienst.nutzerAnlegen({ name, email: `${name}@example.org`, passwortHash: 'pbkdf2$1$00$00' })).nutzer;
  return { speicher, dienst, a: await lege('Wodan'), b: await lege('Frigg') };
}

test('Partie → Meldung → Profil: Zahlen, angepinnte Einheit und Rang kommen an', async () => {
  const { dienst, a, b } = await aufbau();
  const lobby = { id: 'L1', modus: '2x2', seats: [
    { kontoId: `w-${a.id}`, teamId: 0, entityId: 1 }, { kontoId: `w-${a.id}`, teamId: 0, entityId: 2 }, { kontoId: `w-${b.id}`, teamId: 1, entityId: 3 },
  ] };
  const r = await dienst.statistikVerbuchen(JSON.parse(JSON.stringify(baueMeldung({ lobby, stats: partie(), jetztMs: T }))));
  assert.ok(r.ok && r.gewertet);
  const p = await dienst.profil(a.id);
  assert.deepEqual([p.platz, p.stat.siege, p.stat.spruenge, p.stat.selbsttreffer, p.stat.schaden], [1, 1, 2, 1, 100]);
  assert.equal(p.einheit, 'pyrofox-a', 'ohne Wahl die Einheit mit dem meisten Schaden');
  assert.equal(p.stat.waffen.pa_002.schaden, 70);
  assert.equal((await dienst.profil(b.id)).platz, 2);
  assert.doesNotMatch(JSON.stringify(p), /example\.org|pbkdf2|"sv"/, 'nie E-Mail, Hash oder Sitzungsversion');
});

test('Biografie und Foto werden geprüft', () => {
  assert.equal(saubereBio('  a\u0000b\u202Ec\r\n\n\n\nd  '), 'abc\n\nd');
  assert.equal(saubereBio('x'.repeat(PROFIL.bioMax + 1)), null);
  assert.equal(saubereBio('🦊'.repeat(PROFIL.bioMax)).length, PROFIL.bioMax * 2, 'gezählt werden Zeichen');
  assert.equal(saubereBio(5), null);
  assert.ok(pruefeFoto(JPEG));
  for (const schlecht of [null, 'x', JPEG.replace('jpeg', 'svg+xml'), 'data:image/jpeg;base64,PHN2Zz4=', `${JPEG}"><script>`, `data:image/jpeg;base64,/9j/${'A'.repeat(PROFIL.fotoBytes * 2)}`]) assert.equal(pruefeFoto(schlecht), null);
});

test('Schnittstelle: nur das eigene Profil ist änderbar, Foto als JPEG, Löschen räumt das Foto weg', async () => {
  const { speicher, dienst, a, b } = await aufbau();
  const geheimnis = 'g'.repeat(40);
  const d = { env: { PA_WEB_GEHEIMNIS: geheimnis, PA_SPIEL_GEHEIMNIS: 's'.repeat(40), PA_REGISTRIER_HASH: 'pbkdf2$1$00$00' }, speicher, jetzt: () => T, sleep: async () => {} };
  const cookie = `pa_web=${neueSitzung(geheimnis, a.id, a.sv, T)}`;
  const frage = (pfad, body, mit = cookie, kopf = {}) => behandle(new Request(`https://www.projectarmageddon.de/api/web/${pfad}`, {
    method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined,
    headers: { ...(mit ? { cookie: mit } : {}), ...(body ? { 'x-pa-web': '1', origin: 'https://www.projectarmageddon.de' } : {}), ...kopf },
  }), d);

  assert.equal((await frage('profil', null, '')).status, 401);
  assert.equal((await frage(`foto?id=${a.id}`, null, '')).status, 401);
  assert.equal((await frage('profil', { bio: 'Hallo', angepinnteEinheit: EINHEIT, id: b.id, stat: { siege: 99 } })).status, 200);
  let p = (await (await frage('profil')).json()).profil;
  assert.deepEqual([p.bio, p.angepinnteEinheit, p.einheit, p.eigen, p.stat.siege], ['Hallo', EINHEIT, EINHEIT, true, 0]);
  const fremd = (await (await frage(`profil?id=${b.id}`)).json()).profil;
  assert.deepEqual([fremd.name, fremd.bio, fremd.eigen], ['Frigg', '', false], 'das fremde Profil blieb unberührt');
  assert.equal((await frage('profil', { angepinnteEinheit: 'gibt-es-nicht' })).status, 400);
  assert.equal((await frage('profil?id=../x')).status, 404);

  assert.equal((await frage(`foto?id=${a.id}`)).status, 404);
  assert.equal((await frage('foto', { bild: 'data:image/svg+xml;base64,PHN2Zz4=' })).status, 400);
  assert.equal((await frage('foto', {})).status, 400);
  assert.equal((await frage('foto', { bild: JPEG })).status, 200);
  const bild = await frage(`foto?id=${a.id}`);
  assert.deepEqual([bild.status, bild.headers.get('content-type'), bild.headers.get('x-content-type-options')], [200, 'image/jpeg', 'nosniff']);
  assert.equal((await bild.arrayBuffer()).byteLength, 204);
  p = (await (await frage('profil')).json()).profil;
  assert.equal(p.foto, T); assert.equal(p.bio, 'Hallo', 'das Foto ändert den Text nicht');
  assert.equal((await frage('foto', { bild: null })).status, 200);
  assert.equal((await frage(`foto?id=${a.id}`)).status, 404);

  await frage('foto', { bild: JPEG });
  const { hasheNutzerPasswort } = await import('../scripts/betrieb/web/hash.mjs');
  const nutzer = { ...(await dienst.nutzerNachId(a.id)), passwortHash: await hasheNutzerPasswort('geheim-1234') };
  assert.equal((await dienst.kontoLoeschen({ nutzer, passwort: 'geheim-1234' })).ok, true);
  assert.equal(await dienst.foto(a.id), null, 'mit dem Konto verschwindet das Foto');
});

test('Anzeige: Kennzahlen, Bestenlisten, Ausschnitt, Bildadresse', () => {
  const k = Object.fromEntries(kennzahlen({ partien: 4, siege: 3, schuesse: 20, treffer: 5, schaden: 12345 }));
  assert.deepEqual([k.Siege, k.Trefferquote, k.Schaden, k['Sprünge']], ['3 (75 %)', '25 %', '12.345', '0']);
  assert.equal(Object.fromEntries(kennzahlen()).Trefferquote, '—');
  assert.deepEqual(bestenNachSchaden({ a: { schaden: 1 }, b: { schaden: 9 }, c: { schaden: 0 } }).map(([id]) => id), ['b', 'a']);
  assert.deepEqual(ausschnitt(400, 200), { x: 100, y: 0, kante: 200 });
  assert.equal(fotoUrl({ id: 'a', foto: null }), null);
  assert.equal(fotoUrl({ id: 'a&b', foto: 5 }), '/api/web/foto?id=a%26b&v=5');
});
