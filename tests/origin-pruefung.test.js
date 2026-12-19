import assert from 'node:assert/strict';
import test from 'node:test';
import { request as httpAnfrage } from 'node:http';
import WebSocket from 'ws';
import { GameServer, leseErlaubteOrigins } from '../src/server/gameServer.js';
import { createCaptureLogger } from '../src/server/logger.js';

/*
 * SRV-4: Origin-Prüfung an Lobby-API (CORS) und WebSocket — nur mit Schalter (`erlaubteOrigins` bzw.
 * `PA_ERLAUBTE_ORIGINS`). Ohne Schalter bleibt alles wie bisher (jeder Origin).
 */

async function start(opts = {}) {
  const server = new GameServer({ erlaubteOrigins: null, ...opts });
  const info = await server.listen(0);
  return { server, url: info.url, port: info.port };
}

const wsVersuch = (port, origin) => new Promise(resolve => {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/ws`, origin ? { origin } : {});
  socket.on('open', () => { socket.close(); resolve('offen'); });
  socket.on('unexpected-response', (_req, res) => { resolve(res.statusCode); });
  socket.on('error', () => resolve('fehler'));
});

test('leseErlaubteOrigins: leer = keine Prüfung, sonst bereinigte Liste', () => {
  assert.equal(leseErlaubteOrigins(undefined), null);
  assert.equal(leseErlaubteOrigins(''), null);
  assert.equal(leseErlaubteOrigins(' , '), null);
  assert.deepEqual(leseErlaubteOrigins('https://a.example/, http://127.0.0.1:5173'), ['https://a.example', 'http://127.0.0.1:5173']);
  // Review 2026-11-04: Browser schicken den Origin klein geschrieben.
  assert.deepEqual(leseErlaubteOrigins('https://Spiel.EXAMPLE'), ['https://spiel.example']);
});

test('Standard (ohne Liste): CORS spiegelt jeden Origin, WebSocket nimmt jeden an', async () => {
  const { server, url, port } = await start();
  try {
    const antwort = await fetch(`${url}/healthz`, { headers: { origin: 'https://fremd.example' } });
    assert.equal(antwort.headers.get('access-control-allow-origin'), 'https://fremd.example');
    const vorab = await fetch(`${url}/api/lobby/create`, { method: 'OPTIONS', headers: { origin: 'https://fremd.example' } });
    assert.equal(vorab.status, 204);
    assert.equal(await wsVersuch(port, 'https://fremd.example'), 'offen');
  } finally { await server.close(); }
});

test('Mit Liste: erlaubter, eigener und fehlender Origin gehen, fremder wird abgelehnt', async () => {
  const { server, url, port } = await start({ erlaubteOrigins: ['https://spiel.example'] });
  try {
    const erlaubt = await fetch(`${url}/healthz`, { headers: { origin: 'https://spiel.example' } });
    assert.equal(erlaubt.headers.get('access-control-allow-origin'), 'https://spiel.example');

    const fremdGet = await fetch(`${url}/healthz`, { headers: { origin: 'https://fremd.example' } });
    assert.equal(fremdGet.headers.get('access-control-allow-origin'), null, 'keine CORS-Freigabe für Fremde');
    const fremdVorab = await fetch(`${url}/api/lobby/create`, { method: 'OPTIONS', headers: { origin: 'https://fremd.example' } });
    assert.equal(fremdVorab.status, 403);
    const fremdPost = await fetch(`${url}/api/lobby/create`, {
      method: 'POST', headers: { origin: 'https://fremd.example', 'content-type': 'application/json' }, body: '{}',
    });
    assert.equal(fremdPost.status, 403);
    assert.equal(server.lobbyManager.size, 0, 'abgelehnter Origin legt keine Lobby an');

    assert.equal(await wsVersuch(port, 'https://fremd.example'), 403);
    assert.equal(await wsVersuch(port, 'https://spiel.example'), 'offen');
    assert.equal(await wsVersuch(port, `http://127.0.0.1:${port}`), 'offen', 'gleicher Origin');
    assert.equal(await wsVersuch(port, null), 'offen', 'ohne Origin (kein Browser)');
  } finally { await server.close(); }
});

/*
 * Review 2026-11-04: Mit `eigenerOrigin` (`PA_EIGENER_ORIGIN`) wird dem `Host`-Header nicht mehr vertraut.
 * DNS-Rebinding: Eine fremde Domain zeigt auf die Server-IP und schickt `Origin` und `Host` passend
 * zueinander — ohne Schalter ginge sie als „gleicher Origin“ durch, mit Schalter nicht.
 */
test('Eigener Origin gesetzt: zueinander passende fremde Origin- und Host-Header werden abgelehnt', async () => {
  const offen = await start({ erlaubteOrigins: ['https://andere.example'] });
  const streng = await start({ erlaubteOrigins: ['https://andere.example'], eigenerOrigin: 'https://Spiel.example/' });
  const rebind = { origin: 'http://boese.example', host: 'boese.example' };
  try {
    // `fetch` setzt `Host` selbst; der Angriff braucht einen frei gewählten, darum node:http.
    const cors = port => new Promise((resolve, reject) => {
      const anfrage = httpAnfrage({ host: '127.0.0.1', port, path: '/healthz', headers: rebind }, res => {
        res.resume(); resolve(res.headers['access-control-allow-origin'] ?? null);
      });
      anfrage.on('error', reject);
      anfrage.end();
    });
    assert.equal(await cors(offen.port), 'http://boese.example', 'ohne Schalter: Host-Abgleich wie bisher');
    assert.equal(await cors(streng.port), null, 'mit Schalter: keine Freigabe');
    assert.equal(await wsVersuch(streng.port, 'https://spiel.example'), 'offen', 'eigener Origin (bereinigt)');
    assert.equal(await wsVersuch(streng.port, `http://127.0.0.1:${streng.port}`), 403, 'Host-Abgleich aus');
    assert.equal(await wsVersuch(streng.port, 'https://andere.example'), 'offen', 'Liste gilt weiter');
  } finally { await offen.server.close(); await streng.server.close(); }
});

test('WebSocket nur unter /ws: anderer Pfad wird mit 400 abgelehnt', async () => {
  const { server, port } = await start();
  try {
    const status = await new Promise(resolve => {
      const socket = new WebSocket(`ws://127.0.0.1:${port}/anders`);
      socket.on('open', () => { socket.close(); resolve('offen'); });
      socket.on('unexpected-response', (_req, res) => resolve(res.statusCode));
      socket.on('error', () => resolve('fehler'));
    });
    assert.equal(status, 400);
    assert.equal(await wsVersuch(port, null), 'offen');
  } finally { await server.close(); }
});

test('Web-Zugang (Option D): Seite auf www + eigene sslip-Adresse erlaubt, WebSocket von www geht, fremder nicht', async () => {
  const www = 'https://www.projectarmageddon.de';
  const { server, url, port } = await start({ erlaubteOrigins: ['https://49-13-138-200.sslip.io', www], eigenerOrigin: 'https://49-13-138-200.sslip.io' });
  try {
    const vorab = await fetch(`${url}/api/konto/anmelden`, { method: 'OPTIONS', headers: { origin: www } });
    assert.equal(vorab.status, 204);
    assert.equal(vorab.headers.get('access-control-allow-origin'), www);
    assert.match(vorab.headers.get('access-control-allow-headers'), /authorization/);
    assert.equal(await wsVersuch(port, www), 'offen');
    assert.equal(await wsVersuch(port, 'https://fremd.example'), 403);
  } finally { await server.close(); }
});

/*
 * P1-3 (Rev.-2-Plan): Sicherheits-Defaults.
 * Drei Header auf JEDE Antwort, healthz meldet die Policy, offene Policy bei
 * öffentlichem Binden wird sichtbar (Log) — und mit PA_ORIGIN_STRENG=1
 * verweigert der Server den Start ohne Liste. Default bleibt unverändert:
 * Loopback ohne Liste startet weiterhin (Verhalten wie bisher).
 */
test('P1-3: nosniff, DENY und no-referrer auf jeder HTTP-Antwort', async () => {
  const { server, url } = await start();
  try {
    for (const pfad of ['/healthz', '/gibtsnicht', '/api/lobby/create']) {
      const antwort = pfad.startsWith('/api')
        ? await fetch(`${url}${pfad}`, { method: 'OPTIONS', headers: { origin: 'https://fremd.example' } })
        : await fetch(`${url}${pfad}`);
      assert.equal(antwort.headers.get('x-content-type-options'), 'nosniff', pfad);
      assert.equal(antwort.headers.get('x-frame-options'), 'DENY', pfad);
      assert.equal(antwort.headers.get('referrer-policy'), 'no-referrer', pfad);
    }
  } finally { await server.close(); }
});

test('P1-3: healthz meldet originPolicy (offen ohne Liste, liste mit Liste)', async () => {
  const ohne = await start();
  const mit = await start({ erlaubteOrigins: ['https://spiel.example'] });
  try {
    const offen = await (await fetch(`${ohne.url}/healthz`)).json();
    const liste = await (await fetch(`${mit.url}/healthz`)).json();
    assert.equal(offen.originPolicy, 'offen', 'ohne Liste ist die Policy offen');
    assert.equal(liste.originPolicy, 'liste', 'mit Liste ist sie eingeschränkt');
  } finally { await ohne.server.close(); await mit.server.close(); }
});

test('P1-3: öffentliches Binden ohne Liste warnt (origin_policy_offen), Loopback nicht', async () => {
  const warner = createCaptureLogger();
  const loopback = new GameServer({ erlaubteOrigins: null, logger: warner.logger });
  await loopback.listen(0, '127.0.0.1');
  try {
    assert.equal(
      warner.datensaetze().filter(d => d.event === 'origin_policy_offen').length, 0,
      'Loopback braucht keine Warnung',
    );
  } finally { await loopback.close(); }

  const oeffentlich = new GameServer({ erlaubteOrigins: null, logger: warner.logger });
  await oeffentlich.listen(0, '0.0.0.0');
  try {
    const warns = warner.datensaetze().filter(d => d.event === 'origin_policy_offen');
    assert.equal(warns.length, 1, 'öffentliche Bindung ohne Liste wird gemeldet');
    assert.equal(warns[0].host, '0.0.0.0');
  } finally { await oeffentlich.close(); }
});

test('P1-3: PA_ORIGIN_STRENG=1 — ohne Liste kein Start auf öffentlich, mit Liste oder Loopback schon', async () => {
  const strengOhne = new GameServer({ erlaubteOrigins: null, originStreng: true, logger: createCaptureLogger().logger });
  await assert.rejects(
    () => strengOhne.listen(0, '0.0.0.0'),
    /PA_ORIGIN_STRENG=1.*PA_ERLAUBTE_ORIGINS/s,
    'Startverbot mit Verweis auf Env und Doku',
  );
  await strengOhne.close().catch(() => {});

  const strengMit = new GameServer({
    erlaubteOrigins: ['https://spiel.example'], originStreng: true, logger: createCaptureLogger().logger,
  });
  const info = await strengMit.listen(0, '0.0.0.0');
  try {
    const antwort = await (await fetch(`${info.url}/healthz`)).json();
    assert.equal(antwort.status, 'ok', 'mit Liste startet der Server öffentlich');
    assert.equal(antwort.originPolicy, 'liste');
  } finally { await strengMit.close(); }

  const strengLoopback = new GameServer({ erlaubteOrigins: null, originStreng: true, logger: createCaptureLogger().logger });
  await strengLoopback.listen(0, '127.0.0.1');
  try {
    assert.ok(true, 'Loopback startet auch ohne Liste');
  } finally { await strengLoopback.close(); }
});
