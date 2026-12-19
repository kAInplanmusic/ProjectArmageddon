/**
 * Bodenobjektfassung 13 (TODO 2.12f „echte Boote“, Variante 1): Boote schwimmen auf dem Meer, treiben mit dem Wind, halten am Ufer,
 * laufen ohne Wasser auf, tragen Figuren und nehmen sie mit; eine Explosion zerstört sie. Fassung 12 bleibt ohne Boote (bitgleich).
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MatchController } from '../src/engine/match.js';
import { BootSystem } from '../src/engine/boote.js';
import { BODENOBJEKTE_PLATTEN_2, BODENOBJEKTE_BOOTE, BODENOBJEKTE_STANDARD, BOOTE, normalisiereBodenobjekte } from '../src/shared/config/bodenobjekte.js';
import { MENUE_FASSUNGEN, MENUE_KARTENTYP } from '../src/shared/config/menueStart.js';

/** Becken 800 × 400 px: Boden ab y 300, links eine Wand bis x 100 (hoch bis y 100), Wasser bis y 200 (Zellen 4 px). */
function becken({ wind = 0, wasser = true } = {}) {
  const B = 800; const H = 400; const s = 4;
  const terrain = { width: B, height: H, isSolid: (x, y) => y >= 300 || (x < 100 && y >= 100) };
  const W = B / s; const HH = H / s;
  const level = new Float32Array(W * HH);
  if (wasser) for (let y = 50; y < 75; y += 1) for (let x = 25; x < W; x += 1) level[y * W + x] = 1;
  const water = { width: W, height: HH, worldScale: s, getLevel: (x, y) => level[y * W + x] ?? 0, level };
  const beobachter = {};
  const ereignisse = [];
  const events = { emit: (t, n) => ereignisse.push({ t, n }), beobachte: (t, f) => { beobachter[t] = f; } };
  const figuren = [];
  const sys = new BootSystem({
    terrain, water, events, world: { services: {} }, wind: () => wind,
    figuren: () => figuren, verschiebe: (id, dx, dy) => { const f = figuren.find(g => g.id === id); f.x += dx; f.y += dy; },
  });
  return { sys, terrain, water, ereignisse, beobachter, figuren };
}
const rng = folge => { let i = 0; return { next: () => folge[i++ % folge.length] } };

test('Fassung 13 ist gültig und Standard (Bootsbild steht, TODO 2.12f); 12 bleibt gültig', () => {
  assert.equal(BODENOBJEKTE_STANDARD, BODENOBJEKTE_BOOTE);
  assert.equal(normalisiereBodenobjekte(BODENOBJEKTE_BOOTE), BODENOBJEKTE_BOOTE);
  assert.equal(normalisiereBodenobjekte(BODENOBJEKTE_PLATTEN_2), BODENOBJEKTE_PLATTEN_2);
});

test('Setzen: aufs offene Wasser, Deck knapp über der Oberfläche, Abstand zum Ufer', () => {
  const { sys, ereignisse } = becken();
  sys.setzeStart(rng([0.99, 0.5, 0.5]), 200);
  const boote = sys.snapshot();
  assert.ok(boote.length >= 1);
  for (const b of boote) {
    assert.equal(b.y, 200 - BOOTE.freibord, 'Deck über der Oberfläche');
    assert.ok(b.x - BOOTE.halb >= 100 + BOOTE.ufer, 'nicht am Ufer');
  }
  assert.equal(ereignisse.filter(e => e.t === 'boot_gesetzt').length, boote.length);
});

test('Treiben mit dem Wind, Halt an der Wand; ohne Wind bleibt es liegen', () => {
  const still = becken();
  still.sys.setzeStart(rng([0, 0.5]), 200);
  const x0 = still.sys.snapshot()[0].x;
  for (let t = 0; t < 100; t += 1) still.sys.update();
  assert.equal(still.sys.snapshot()[0].x, x0);
  const links = becken({ wind: -0.05 });
  links.sys.setzeStart(rng([0, 0.1]), 200);
  for (let t = 0; t < 3000; t += 1) links.sys.update();
  const b = links.sys.snapshot()[0];
  assert.ok(b.x - BOOTE.halb >= 100 && b.x - BOOTE.halb < 104, `hält an der Wand: ${b.x}`);
});

test('Figur auf dem Deck fährt mit; das Deck ist nur für Figuren fest', () => {
  const { sys, figuren, terrain } = becken({ wind: 0.05 });
  sys.setzeStart(rng([0, 0.5]), 200);
  const b0 = sys.snapshot()[0];
  figuren.push({ id: 7, x: b0.x + 5, y: b0.y - 10 }); // Füße (y + 10) auf dem Deck
  figuren.push({ id: 8, x: b0.x + 200, y: b0.y - 10 }); // daneben in der Luft
  for (let t = 0; t < 50; t += 1) sys.update();
  const b = sys.snapshot()[0];
  assert.ok(b.x > b0.x);
  assert.ok(Math.abs(figuren[0].x - (b.x + 5)) < 1, 'mitgenommen');
  assert.equal(figuren[1].x, b0.x + 200, 'wer nicht drauf steht, bleibt');
  assert.equal(sys.figurTerrain.isSolid(b.x, b.y), true);
  assert.equal(terrain.isSolid(b.x, b.y), false, 'für Geschosse und Wasser kein Fels');
});

test('Ohne Wasser läuft das Boot auf; eine Explosion zerstört es', () => {
  const k = becken();
  k.sys.setzeStart(rng([0, 0.5]), 200);
  k.water.level.fill(0); // Wasser weg
  for (let t = 0; t < 200; t += 1) k.sys.update();
  const b = k.sys.snapshot()[0];
  assert.equal(b.gestrandet, true);
  assert.ok(b.y + BOOTE.deck + BOOTE.rumpf >= 298 && b.y < 300, `liegt auf dem Boden: ${b.y}`);
  k.beobachter.explosion({ x: b.x + 10, y: b.y - 5, radius: 20, damage: 0 });
  assert.equal(k.sys.anzahl, 1, 'ohne Schaden bleibt es');
  k.beobachter.explosion({ x: b.x + 10, y: b.y - 5, radius: 20, damage: 30 });
  assert.equal(k.sys.anzahl, 0);
  assert.ok(k.ereignisse.some(e => e.t === 'boot_zerstoert'));
});

test('Partie: Boote auf Menükarten, Figur steht darauf und fährt mit, Lauf deterministisch; Fassung 12 ohne Boote', () => {
  const lauf = bodenobjekte => {
    const m = new MatchController({ seed: 3, teams: 2, playersPerTeam: 3, groesse: 'mittel', format: '16:9', ...MENUE_FASSUNGEN, gelaende: 26, bodenobjekte, kartentyp: MENUE_KARTENTYP, turnDurationMs: 1e9 });
    m.start();
    return m;
  };
  assert.equal(lauf(BODENOBJEKTE_PLATTEN_2).getState().boote, undefined);
  const a = lauf(BODENOBJEKTE_BOOTE);
  const [b] = a.getState().boote;
  assert.ok(b, 'Seed 3 hat ein Boot');
  const id = a.players[1].entityId;
  a.world.setComponent(id, 'Position', 'x', b.x);
  a.world.setComponent(id, 'Position', 'y', b.y - 40);
  for (let t = 0; t < 300; t += 1) a.step();
  const b2 = a.getState().boote[0];
  assert.equal(a.isGrounded(id), true, 'steht auf dem Deck');
  assert.ok(Math.abs(a.world.getComponent(id, 'Position', 'x') - b2.x) < 2, 'fährt mit');
  assert.equal(a.world.getComponent(id, 'Health', 'current'), a.world.getComponent(id, 'Health', 'max'), 'kein Schaden');
  const zweiter = lauf(BODENOBJEKTE_BOOTE);
  zweiter.world.setComponent(id, 'Position', 'x', b.x);
  zweiter.world.setComponent(id, 'Position', 'y', b.y - 40);
  for (let t = 0; t < 300; t += 1) zweiter.step();
  assert.equal(zweiter.stateHash(), a.stateHash());
});
