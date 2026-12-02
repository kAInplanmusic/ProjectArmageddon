/**
 * Biomregel-Fassung 18 (Wunsch des Auftraggebers 2026-12-02): Wind verweht losen Sand. Fassung 17 bitgleich.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MatchController } from '../src/engine/match.js';
import { BIOMREGELN_AUFPRALL, BIOMREGELN_WEHE, BIOMREGELN_STANDARD, SANDWEHE, normalisiereBiomregeln } from '../src/shared/config/biomregeln.js';
import { verweheSand, wascheSand } from '../src/engine/sandWehe.js';
import { stoffByKey } from '../src/shared/config/stoffe.js';
import { MAX_WIND } from '../src/shared/config/wind.js';
import { PLAYER_HALF_WIDTH, PLAYER_HALF_HEIGHT } from '../src/shared/config/player.js';

/** Kleine Welt: Boden ab Zeile 60 (links Sand, rechts Fels), Stoffkarte mit Zelle 4. */
function welt(breite = 200, hoehe = 100) {
  const feld = new Uint8Array(breite * hoehe);
  for (let x = 0; x < breite; x += 1) for (let y = 60; y < hoehe; y += 1) feld[y * breite + x] = 1;
  const log = [];
  const terrain = {
    width: breite, height: hoehe,
    isSolid: (x, y) => x >= 0 && y >= 0 && x < breite && y < hoehe && feld[y * breite + x] === 1,
    setPixel: (x, y, f) => { feld[y * breite + x] = f ? 1 : 0; },
    logEintrag: e => log.push(e),
  };
  const zelle = 4; const spalten = breite / zelle; const zeilen = hoehe / zelle;
  const stoff = new Uint8Array(spalten * zeilen);
  for (let gx = 0; gx < spalten; gx += 1) for (let gy = 0; gy < zeilen; gy += 1) stoff[gy * spalten + gx] = gx < spalten / 2 ? stoffByKey('sand').id : stoffByKey('fels').id;
  const ereignisse = [];
  return { feld, log, ereignisse, q: { terrain, stoffkarte: { zelle, spalten, zeilen, feld: stoff, ueber: null }, events: { emit: (type, payload) => ereignisse.push({ type, payload }) }, figuren: () => [] } };
}
const summe = f => f.reduce((s, v) => s + v, 0);

test('Fassung 18 bleibt gültig (Standard ist neuer); 17 ebenso', () => {
  assert.ok(BIOMREGELN_STANDARD >= BIOMREGELN_WEHE);
  assert.equal(normalisiereBiomregeln(BIOMREGELN_AUFPRALL), BIOMREGELN_AUFPRALL);
});

test('verweheSand: Sand wandert in Windrichtung, Fels bleibt, keine Masse geht verloren; schwacher Wind tut nichts', () => {
  const w = welt();
  const vorher = summe(w.feld);
  assert.equal(verweheSand(w.q, MAX_WIND * 0.3, MAX_WIND), 0, 'schwacher Wind');
  const n = verweheSand(w.q, MAX_WIND, MAX_WIND);
  assert.ok(n > 50, `verweht ${n}`);
  assert.equal(summe(w.feld), vorher, 'Masse bleibt');
  const zuege = w.log[0].slice(1);
  for (let i = 0; i < zuege.length; i += 4) {
    assert.ok(zuege[i] < 100, 'nur Sand (linke Hälfte) wird abgetragen');
    assert.ok(zuege[i + 2] > zuege[i], 'nach rechts (Windrichtung)');
  }
  assert.equal(w.ereignisse[0].type, 'terrain_slumped');
  assert.deepEqual(w.ereignisse[0].payload.zuege, zuege);
});

test('Sandsturm trägt tiefer ab; in eine Figur wird nichts geweht', () => {
  const a = welt();
  const b = welt();
  assert.ok(verweheSand(b.q, -MAX_WIND, MAX_WIND, true) > verweheSand(a.q, -MAX_WIND, MAX_WIND), 'Sturm mehr');
  const c = welt();
  const figur = { x: 60, y: 60 - PLAYER_HALF_HEIGHT }; // steht auf dem Boden
  c.q.figuren = () => [figur];
  verweheSand(c.q, MAX_WIND, MAX_WIND, true);
  const z = c.log[0].slice(1);
  for (let i = 0; i < z.length; i += 4) {
    assert.ok(!(Math.abs(z[i + 2] - figur.x) <= PLAYER_HALF_WIDTH && Math.abs(z[i + 3] - figur.y) <= PLAYER_HALF_HEIGHT), 'nicht in die Figur');
  }
  const ohne = welt();
  verweheSand(ohne.q, MAX_WIND, MAX_WIND, true);
  assert.ok(ohne.log[0].length > c.log[0].length, 'neben der Figur bleibt Sand liegen, der sonst weitergeweht wäre');
  assert.ok(SANDWEHE.stoffe.includes('sand'));
});

test('Ganze Partien in den Dünen: Fassung 18 verweht, Fassung 17 nicht; deterministisch', () => {
  const lauf = biomregeln => {
    const m = new MatchController({ seed: 5, teams: 2, playersPerTeam: 1, kartentyp: 'autonom', biom: 'duenen', biomregeln, turnDurationMs: 300, maxRounds: 6 });
    m.start();
    let px = 0;
    for (let i = 0; i < 6000 && m.status === 'playing'; i += 1) {
      m.step();
      for (const e of m.consumeEvents()) if (e.type === 'terrain_slumped' && e.payload.art === 'wind') px += e.payload.zuege.length / 4;
    }
    return { px, hash: m.stateHash(), terrain: m.terrain.hash() };
  };
  assert.equal(lauf(BIOMREGELN_AUFPRALL).px, 0);
  const a = lauf(BIOMREGELN_WEHE);
  assert.ok(a.px > 100, `verweht ${a.px}`);
  const b = lauf(BIOMREGELN_WEHE);
  assert.equal(a.hash, b.hash);
  assert.equal(a.terrain, b.terrain);
});

test('Client: Hinweis „Flugsand“ nur mit viel losem Sand; Staubwolken treiben in Windrichtung', async () => {
  const { flugsandText } = await import('../src/client/biomregelAnzeige.js');
  const { windStaub } = await import('../src/client/zerstoerungOptik.js');
  assert.equal(flugsandText({ biomregeln: BIOMREGELN_WEHE, sandAnteil: 1 }), `${SANDWEHE.name}: ${SANDWEHE.text}`);
  assert.equal(flugsandText({ biomregeln: BIOMREGELN_WEHE, sandAnteil: 0.1 }), null);
  assert.equal(flugsandText({ biomregeln: BIOMREGELN_AUFPRALL, sandAnteil: 1 }), null);
  const rechts = windStaub([10, 50, 30, 49, 11, 50, 31, 49], '#c9a', 4);
  assert.ok(rechts.length >= 1 && rechts.every(p => p.vx > 0));
  assert.ok(windStaub([30, 50, 10, 49], '#c9a').every(p => p.vx < 0));
  assert.deepEqual(windStaub([], '#c9a'), []);
});

test('Wasser spült Sand: fließendes Wasser trägt das Bett stromab, stehendes nicht; Fels bleibt; nur alle `alle` Takte', () => {
  const mitWasser = (fluss) => {
    const w = welt();
    const breite = 200; const hoehe = 100;
    const levels = new Float32Array(breite * hoehe);
    for (let x = 0; x < breite; x += 1) for (let y = 50; y < 60; y += 1) levels[y * breite + x] = 1;
    w.q.wasser = { width: breite, height: hoehe, worldScale: 1, levels, flussAn: () => fluss };
    return w;
  };
  const steht = mitWasser(0);
  assert.equal(wascheSand(steht.q, SANDWEHE.wasch.alle), 0, 'stehendes Wasser spült nicht');
  const fliesst = mitWasser(-0.3);
  assert.equal(wascheSand(fliesst.q, SANDWEHE.wasch.alle + 1), 0, 'nicht in jedem Takt');
  const vorher = summe(fliesst.feld);
  const n = wascheSand(fliesst.q, SANDWEHE.wasch.alle * 2);
  assert.ok(n > 20, `gespült ${n}`);
  assert.equal(summe(fliesst.feld), vorher, 'Masse bleibt');
  const z = fliesst.log[0].slice(1);
  for (let i = 0; i < z.length; i += 4) {
    assert.ok(z[i] < 100, 'nur Sand');
    assert.equal(z[i + 2], z[i] - SANDWEHE.wasch.weite, 'stromab (nach links)');
  }
  assert.equal(fliesst.ereignisse[0].payload.art, 'wasser');
});

test('Ganze Partie mit Wasser (Fassung 18) bleibt deterministisch', () => {
  const lauf = () => {
    const m = new MatchController({ seed: 21, teams: 2, playersPerTeam: 1, kartentyp: 'autonom', biom: 'duenen', biomregeln: BIOMREGELN_WEHE, turnDurationMs: 300, maxRounds: 4 });
    m.start();
    for (let i = 0; i < 4000 && m.status === 'playing'; i += 1) { m.step(); m.consumeEvents(); }
    return [m.stateHash(), m.terrain.hash()];
  };
  assert.deepEqual(lauf(), lauf());
});

test('Client: Flugsand zeichnet ohne drawImage der Ebene auf sich selbst (sonst gemessen 65 s Start auf breiter Karte)', async () => {
  const { verschiebeSand } = await import('../src/client/schuttOptik.js');
  const aufrufe = { drawImage: 0, clearRect: 0, fillRect: 0 };
  const ctx = new Proxy({}, { get: (_, n) => (n in aufrufe ? () => { aufrufe[n] += 1; } : () => {}), set: () => true });
  verschiebeSand(ctx, [10, 50, 30, 49, 11, 50, 31, 49], ['#c9a', '#b98'], 3);
  assert.deepEqual(aufrufe, { drawImage: 0, clearRect: 2, fillRect: 2 });
});
