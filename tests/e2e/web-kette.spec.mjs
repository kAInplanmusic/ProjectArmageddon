/**
 * E2E: die GANZE Kette der Webseite mit zwei Konten in zwei Browsern (docs/zugang-www.md).
 *
 * Registrieren → Server mit Startcode starten → bereit → Online-Partie → Aufgeben → signierte Meldung → Rangliste.
 * Echt sind: der Cloudflare-Einstieg samt SQL-Speicher, der Spielserver, WebSocket, Spieltoken und Oberfläche.
 * Ersetzt sind nur Hetzner (Attrappe) und das Netz dorthin (die sslip.io-Adresse führt zum lokalen Spielserver).
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';

import { test, expect } from './helfer/test-basis.mjs';
import { fakeD1 } from '../helfer/fake-d1.mjs';
import { hashePasswort } from '../../scripts/betrieb/web/hash.mjs';
import { bearbeite } from '../../scripts/betrieb/web/cloudflare-einstieg.mjs';
import { GameServer } from '../../src/server/gameServer.js';
import { KontoDienst } from '../../src/server/konto.js';
import { oeffneSpeicher } from '../../src/server/kontoSpeicher.js';
import { baueExternPruefer } from '../../src/server/webAnbindung.js';

test.setTimeout(240_000);

const WEB = 'https://www.projectarmageddon.de';
const HOST = '49-13-138-200.sslip.io';
const SPIEL = 's'.repeat(40);
const alteUmgebung = { url: process.env.PA_STATISTIK_URL, geheimnis: process.env.PA_SPIEL_GEHEIMNIS };
let spiel; let spielUrl; let meldeServer; let ordner; let speicher; let env; let hetzner; let meldungen; let cookies;

function attrappe() {
  const z = { server: null, angelegt: 0 };
  const json = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json' } });
  z.holer = async (url, opt = {}) => {
    const u = new URL(url); const m = opt.method ?? 'GET'; const pfad = u.pathname.replace('/v1', '');
    // Wie der echte Server hinter Caddy: /healthz ist außen gesperrt, /version.json offen.
    if (u.hostname === HOST) return u.pathname === '/version.json' ? json(200, { version: '0.9.0', gitSha: 'abc' }) : json(404, {});
    if (m === 'GET' && pfad === '/servers') return json(200, { servers: z.server ? [z.server] : [] });
    if (m === 'GET' && pfad === '/images') return json(200, { images: [] });
    if (m === 'GET' && pfad === '/primary_ips') return json(200, { primary_ips: [] });
    if (m === 'POST' && pfad === '/primary_ips') return json(201, { primary_ip: { id: 5, ip: '49.13.138.200', location: { name: 'fsn1' }, assignee_id: null } });
    if (m === 'POST' && pfad === '/servers') {
      z.angelegt++; z.userData = JSON.parse(opt.body).user_data;
      z.server = { id: 77, status: 'running', labels: { 'projectarmageddon-phase': 'bereit' }, public_net: { ipv4: { ip: '49.13.138.200' } } };
      return json(201, { server: z.server });
    }
    return json(404, {});
  };
  return z;
}

test.beforeAll(async () => {
  ordner = mkdtempSync(join(tmpdir(), 'pa-kette-'));
  speicher = oeffneSpeicher({ pfad: join(ordner, 'konten.db') });
  spiel = new GameServer({ konten: new KontoDienst({ speicher, externPruefer: baueExternPruefer(SPIEL) }), persistence: null, serveStatic: () => false });
  spielUrl = (await spiel.listen(0)).url;
  hetzner = attrappe(); cookies = new Map(); meldungen = [];
  env = {
    DB: fakeD1(), HCLOUD_TOKEN: 'test-token', PA_WEB_GEHEIMNIS: 'g'.repeat(40), PA_SPIEL_GEHEIMNIS: SPIEL, PA_WEB_ORIGIN: WEB,
    PA_REGISTRIER_HASH: await hashePasswort('Anmelde-Passwort-1'), PA_START_HASH: await hashePasswort('Start-Passwort-1'),
  };
  // Der Meldeweg des Spielservers: Die erste Meldung scheitert absichtlich (Webseite kurz weg), die Wiederholung muss ankommen.
  meldeServer = createServer(async (req, res) => {
    let body = ''; for await (const teil of req) body += teil;
    if (meldungen.push(body) === 1) { res.writeHead(503).end(); return; }
    const r = await bearbeite(new Request(`${WEB}/api/web/statistik`, { method: 'POST', body, headers: { 'x-pa-zeit': req.headers['x-pa-zeit'], 'x-pa-signatur': req.headers['x-pa-signatur'] } }), env, null, { holer: hetzner.holer });
    res.writeHead(r.status, { 'content-type': 'application/json' }).end(await r.text());
  });
  await new Promise(r => { meldeServer.listen(0, '127.0.0.1', r); });
  process.env.PA_STATISTIK_URL = `http://127.0.0.1:${meldeServer.address().port}/`;
  process.env.PA_SPIEL_GEHEIMNIS = SPIEL;
});

test.afterAll(async () => {
  await spiel?.close(); await new Promise(r => { meldeServer?.close(r); }); speicher?.schliessen?.();
  if (ordner) rmSync(ordner, { recursive: true, force: true });
  for (const [name, wert] of [['PA_STATISTIK_URL', alteUmgebung.url], ['PA_SPIEL_GEHEIMNIS', alteUmgebung.geheimnis]]) {
    if (wert === undefined) delete process.env[name]; else process.env[name] = wert;
  }
});

async function oeffne(browser, name) {
  const page = await (await browser.newContext({ viewport: { width: 1100, height: 700 } })).newPage();
  page.fehler = []; page.on('pageerror', e => page.fehler.push(String(e)));
  await page.route('**/pa-web.json', r => r.fulfill({ json: { gateway: true } }));
  await page.route('**/api/web/**', async route => {
    const q = route.request(); const u = new URL(q.url());
    const r = await bearbeite(new Request(`${WEB}${u.pathname}`, {
      method: q.method(), body: q.method() === 'GET' ? undefined : q.postData() ?? '',
      headers: { ...(q.method() === 'GET' ? {} : { origin: WEB, 'x-pa-web': q.headers()['x-pa-web'] ?? '', 'content-type': 'application/json' }), cookie: cookies.get(name) ?? '', 'cf-connecting-ip': '1.2.3.4' },
    }), env, null, { holer: hetzner.holer, sleep: async () => {} });
    const neu = r.headers.get('set-cookie'); if (neu) cookies.set(name, neu.split(';')[0]);
    await route.fulfill({ status: r.status, contentType: 'application/json', body: await r.text() });
  });
  await page.route(`https://${HOST}/**`, async route => {
    const q = route.request(); const u = new URL(q.url());
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type, authorization', 'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS' };
    if (q.method() === 'OPTIONS') { await route.fulfill({ status: 204, headers: cors }); return; }
    const r = await fetch(`${spielUrl}${u.pathname}${u.search}`, { method: q.method(), body: q.postData() ?? undefined, headers: { 'content-type': 'application/json', ...(q.headers().authorization ? { authorization: q.headers().authorization } : {}) } });
    await route.fulfill({ status: r.status, headers: { ...cors, 'content-type': 'application/json' }, body: await r.text() });
  });
  await page.routeWebSocket(new RegExp(HOST.replaceAll('.', '\\.')), ws => {
    const u = new URL(ws.url()); const ziel = new WebSocket(`${spielUrl.replace(/^http/, 'ws')}${u.pathname}${u.search}`);
    const warten = [];
    ziel.on('open', () => { for (const m of warten.splice(0)) ziel.send(m); });
    ziel.on('message', (daten, binaer) => ws.send(binaer ? daten : daten.toString()));
    ziel.on('close', () => ws.close()); ziel.on('error', () => ws.close());
    ws.onMessage(m => { if (ziel.readyState === WebSocket.OPEN) ziel.send(m); else warten.push(m); });
    ws.onClose(() => ziel.close());
  });
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.__PA__));
  await page.addScriptTag({ type: 'module', url: '/src/client/webStart.js' });
  await page.getByRole('button', { name: 'Noch kein Konto? Registrieren' }).click();
  const reg = page.getByRole('dialog', { name: 'Registrieren' });
  await reg.getByLabel('E-Mail').fill(`${name}@example.org`);
  await reg.getByLabel('Benutzername (frei wählbar)').fill(name);
  await reg.getByLabel('Passwort (mindestens 8 Zeichen)').fill(`geheim-${name}-1`);
  await reg.getByLabel('Anmeldepasswort für die Registrierung').fill('Anmelde-Passwort-1');
  await reg.getByRole('button', { name: 'Registrieren', exact: true }).click();
  await expect(page.locator('#pa-web-leiste')).toContainText(`Angemeldet als ${name}`);
  return page;
}

const verbinde = (page, name, lobbyId) => page.evaluate(o => window.__PA__.startOnline({ ...o, serverUrl: document.getElementById('cfg-server').value }),
  { teams: 2, playersPerTeam: 1, preset: 'hills', seed: 20261223, name, ...(lobbyId ? { lobbyId } : {}) });

test('Webseite: zwei Konten, Serverstart, Online-Partie, Meldung mit Wiederholung, Rangliste — auch bei ausgeschaltetem Server', async ({ browser }) => {
  const wodan = await oeffne(browser, 'Wodan');
  const status = wodan.locator('#pa-web-status');
  await expect(status).toHaveText('Spielserver: aus.');
  await wodan.click('#reiter-knopf-online');
  const code = wodan.getByRole('textbox', { name: 'Startcode' });
  await code.fill('falsch'); await code.press('Enter');
  await expect(status).toHaveText('Startcode falsch.'); expect(hetzner.angelegt).toBe(0);
  await code.fill('Start-Passwort-1'); await code.press('Enter');
  await expect(status).toContainText('Spielserver: bereit.', { timeout: 20_000 });
  expect(hetzner.angelegt).toBe(1);
  expect(hetzner.userData).toContain(`PA_STAND_URL=${WEB}/version.json`); expect(hetzner.userData).toContain('--frisch');

  const frigg = await oeffne(browser, 'Frigg'); // braucht keinen Startcode: der Server läuft schon
  await expect(frigg.locator('#pa-web-status')).toContainText('Spielserver: bereit.');
  await expect(frigg.locator('#cfg-server')).toHaveValue(`https://${HOST}`);

  await verbinde(wodan, 'Egal');
  await wodan.waitForFunction(() => window.__PA__.getNetwork()?.state === 'connected', null, { timeout: 20_000 });
  const lobbyId = await wodan.evaluate(() => window.__PA__.game.lobbyId);
  await verbinde(frigg, 'Egal', lobbyId);
  for (const p of [wodan, frigg]) await p.waitForFunction(() => (window.__PA__.getNetwork()?.stats?.snapshotsReceived ?? 0) > 3, null, { timeout: 30_000 });
  const sitze = spiel.getSession(lobbyId).lobby.seats;
  expect(sitze.map(s => s.name), 'Kontoname, kein Gast').toEqual(['Wodan', 'Frigg']);
  expect(sitze.every(s => s.kontoId?.startsWith('w-'))).toBe(true);

  expect(await frigg.evaluate(() => window.__PA__.getNetwork().sendSurrender())).toBe(true);
  await expect.poll(() => meldungen.length, { timeout: 30_000, message: 'erste Meldung scheitert, zweite kommt an' }).toBe(2);
  expect(meldungen[1]).toBe(meldungen[0]);

  hetzner.server = null; // Server weg: Die Rangliste muss trotzdem da sein.
  await wodan.reload(); await wodan.addScriptTag({ type: 'module', url: '/src/client/webStart.js' });
  await expect(status).toHaveText('Spielserver: aus.');
  await wodan.locator('#rangliste-browser').evaluate(e => { e.open = true; });
  await expect(wodan.locator('#rangliste-status')).toHaveText('2 Einträge.');
  const zeilen = wodan.locator('#rangliste .rangliste-zeile');
  await expect(zeilen.nth(0)).toContainText('1. Wodan'); await expect(zeilen.nth(0)).toContainText('1.016 Elo');
  await expect(zeilen.nth(1)).toContainText('2. Frigg'); await expect(zeilen.nth(1)).toContainText('984 Elo');
  expect(wodan.fehler).toEqual([]); expect(frigg.fehler).toEqual([]);
});
