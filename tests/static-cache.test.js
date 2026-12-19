/**
 * P2-2 (Rev.-2-Plan): Static-Serving — Caching + Read-Through.
 *
 * Vor P2-2 bekam JEDE statische Datei `no-cache`: gehashte Assets würden bei
 * jedem Aufruf neu geladen, und es gab keinen ETag/304-Pfad. Jetzt:
 *  - Hash-Dateien (`name-XXXXXXXX.ext`, Vite-8-Muster, gegen `npm run build`
 *    geprüft): `public, max-age=31536000, immutable` **und** Read-Through —
 *    genau einmal lesen, dann aus dem Speicher (Zähler-Test unten).
 *  - Alles andere (HTML, `version.json`, Wurzel-Icons): `no-cache` + ETag aus
 *    Größe/Änderungszeit, `If-None-Match` → 304 ohne Körper.
 *  - Die P1-3-Sicherheits-Header laufen über dieselbe Stelle (`#handleHttp`)
 *    und gelten damit auch für statische Antworten (Header-Helper gemeinsam).
 *
 * Der echte `createDistHandler` wird exportiert und gegen ein Mini-`dist/`
 * geprüft; `dateiLeser`/`dateiInfo` sind für den Zähl-Test injizierbar.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { GameServer, createDistHandler } from '../src/server/gameServer.js';

const IMMUTABLE = 'public, max-age=31536000, immutable';

/** Mini-Build wie ihn Vite liefert: HTML, version.json, gehashte Assets. */
function miniDist() {
  const ordner = mkdtempSync(join(tmpdir(), 'pa-static-'));
  mkdirSync(join(ordner, 'assets'), { recursive: true });
  writeFileSync(join(ordner, 'index.html'), '<!doctype html><title>Spiel</title>');
  writeFileSync(join(ordner, 'version.json'), '{"stand":"test"}');
  writeFileSync(join(ordner, 'manifest.webmanifest'), '{"name":"Spiel"}');
  writeFileSync(join(ordner, 'favicon.png'), 'PNG-Bytes');
  writeFileSync(join(ordner, 'assets', 'app-DR9P4U-c.js'), 'console.log(1);');
  writeFileSync(join(ordner, 'assets', 'bild-DEvTyWva.png'), 'PNG-Bytes');
  writeFileSync(join(ordner, 'unbekannt.xyz'), 'irgendwas');
  return ordner;
}

/** Startet einen echten Server mit Mini-Build und räumt danach ab. */
async function mitMiniDist(optionen = {}, fn) {
  const dist = miniDist();
  const server = new GameServer({ serveStatic: createDistHandler(dist, optionen) });
  try {
    const { url } = await server.listen(0);
    await fn(url);
  } finally {
    await server.close();
    rmSync(dist, { recursive: true, force: true });
  }
}

test('P2-2: Hash-Assets immutable, HTML/Icons/Manifest/version.json no-cache', async () => {
  await mitMiniDist({}, async url => {
    const faelle = [
      ['/assets/app-DR9P4U-c.js', IMMUTABLE, 'gehashtes Skript'],
      ['/assets/bild-DEvTyWva.png', IMMUTABLE, 'gehashtes Bild'],
      ['/', 'no-cache', 'Einstieg frisch halten'],
      ['/index.html', 'no-cache', 'Einstieg frisch halten'],
      ['/version.json', 'no-cache', 'nach Deploy nie im Cache'],
      ['/manifest.webmanifest', 'no-cache', 'public/ ist unhasht'],
      ['/favicon.png', 'no-cache', 'Wurzel-Icons sind unhasht'],
      ['/unbekannt.xyz', 'no-cache', 'unbekannte Endung: frisch'],
    ];
    for (const [pfad, cache, warum] of faelle) {
      const antwort = await fetch(`${url}${pfad}`);
      assert.equal(antwort.status, 200, `${pfad}: Status`);
      assert.equal(antwort.headers.get('cache-control'), cache, `${pfad}: ${warum}`);
    }
  });
});

test('P2-2: ETag nur bei no-cache-Dateien, If-None-Match liefert 304 ohne Körper', async () => {
  await mitMiniDist({}, async url => {
    const frisch = await fetch(`${url}/version.json`);
    const etag = frisch.headers.get('etag');
    assert.ok(etag, 'no-cache-Datei trägt einen ETag');
    assert.equal(await frisch.text(), '{"stand":"test"}');

    const wieder = await fetch(`${url}/version.json`, { headers: { 'if-none-match': etag } });
    assert.equal(wieder.status, 304, 'unveränderte Datei: 304');
    assert.equal(wieder.headers.get('etag'), etag, '304 nennt denselben ETag');
    assert.equal(await wieder.text(), '', '304 hat keinen Körper');

    const fremd = await fetch(`${url}/version.json`, { headers: { 'if-none-match': 'W/"anderer"' } });
    assert.equal(fremd.status, 200, 'fremder ETag: voller Körper');

    const hashAntwort = await fetch(`${url}/assets/app-DR9P4U-c.js`);
    assert.equal(hashAntwort.headers.get('etag'), null, 'immutable braucht keinen ETag');
  });
});

test('P2-2: Read-Through — Hash-Datei wird genau einmal gelesen, HTML jedes Mal', async () => {
  const zaehler = { lesen: 0, info: 0 };
  const optionen = {
    dateiLeser: pfad => { zaehler.lesen += 1; return readFileSync(pfad); },
    dateiInfo: pfad => { zaehler.info += 1; return statSync(pfad); },
  };
  await mitMiniDist(optionen, async url => {
    await fetch(`${url}/assets/app-DR9P4U-c.js`);
    assert.deepEqual(zaehler, { lesen: 1, info: 1 }, 'erster Aufruf liest und prüft');

    await fetch(`${url}/assets/app-DR9P4U-c.js`);
    await fetch(`${url}/assets/app-DR9P4U-c.js`);
    assert.deepEqual(zaehler, { lesen: 1, info: 1 }, 'zweiter und dritter Aufruf: kein Lesen, kein Stat');

    await fetch(`${url}/index.html`);
    await fetch(`${url}/index.html`);
    assert.deepEqual(zaehler, { lesen: 3, info: 3 }, 'HTML wird bei jedem Aufruf frisch gelesen (Stabilität)');
  });
});

test('P2-2: statische Antworten tragen die P1-3-Header, HEAD liefert dieselben Regeln', async () => {
  await mitMiniDist({}, async url => {
    const asset = await fetch(`${url}/assets/bild-DEvTyWva.png`);
    assert.equal(asset.headers.get('x-content-type-options'), 'nosniff', 'gemeinsamer Header-Helper');
    assert.equal(asset.headers.get('x-frame-options'), 'DENY');
    assert.equal(asset.headers.get('referrer-policy'), 'no-referrer');

    const kopf = await fetch(`${url}/index.html`, { method: 'HEAD' });
    assert.equal(kopf.status, 200);
    assert.equal(kopf.headers.get('cache-control'), 'no-cache');
    assert.ok(kopf.headers.get('etag'), 'HEAD nennt den ETag');
    assert.equal(await kopf.text(), '', 'HEAD ohne Körper');

    const hashKopf = await fetch(`${url}/assets/app-DR9P4U-c.js`, { method: 'HEAD' });
    assert.equal(hashKopf.headers.get('cache-control'), IMMUTABLE);
    assert.equal(await hashKopf.text(), '', 'HEAD ohne Körper');
  });
});
