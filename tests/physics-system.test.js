/**
 * P2-1 (Rev.-2-Plan): Direkter Unit-Test für `PhysicsSystem`.
 *
 * Schritt-0-Befund (2026-12-19): `grep -l "PhysicsSystem\|EntityManager"
 * tests/*.test.js` war LEER — keine indirekte Abdeckung, und
 * `tests/system-priority.test.js` prüft nur `SYSTEM_PRIORITIES` aus `init.js`.
 * Die Lücke stand so in der Planung.
 *
 * Was hier drin ist:
 *  - Determinismus: zwei identische Welten, gleiche Schrittzahl → bitgleich
 *  - Gegenprobe gegen `computeLinearDragPosition` (ohne Schwerkraft)
 *  - Randfälle: leere Liste, Sprungkandidaten (Projectile/Health/Crate),
 *    extreme/NaN-Werte, Position ohne Velocity, Rotation, dt ohne Wirkung
 *
 * Achtung Float32: Position/Velocity liegen in Typed Arrays (siehe
 * `registerDefaultComponents`) — Gleichheit gilt dort exakt, die Gegenprobe
 * gegen die Float64-Hilfsfunktion braucht eine Toleranz.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { World } from '../src/engine/ecs/world.js';
import { registerDefaultComponents } from '../src/engine/init.js';
import { COMPONENT_SIGNATURES } from '../src/engine/ecs/componentStore.js';
import { PhysicsSystem, computeLinearDragPosition } from '../src/engine/systems/physicsSystem.js';

/** Frische Welt mit allen Standardkomponenten. */
function neueWelt() {
  const welt = new World();
  registerDefaultComponents(welt.componentStore);
  return welt;
}

/** Erzeugt einen Körper mit Position und Velocity und liefert seine ID. */
function koerper(welt, { x = 0, y = 0, vx = 0, vy = 0 } = {}) {
  const id = welt.createEntity();
  welt.addComponent(id, 'Position', { x, y });
  welt.addComponent(id, 'Velocity', { x: vx, y: vy });
  return id;
}

function werte(welt, id) {
  return {
    px: welt.getComponent(id, 'Position', 'x'),
    py: welt.getComponent(id, 'Position', 'y'),
    vx: welt.getComponent(id, 'Velocity', 'x'),
    vy: welt.getComponent(id, 'Velocity', 'y'),
  };
}

test('Determinismus: zwei identische Welten sind nach 100 Schritten bitgleich', () => {
  const bau = () => {
    const welt = neueWelt();
    const ids = [
      koerper(welt, { x: 10, y: 20, vx: 3, vy: -2 }),
      koerper(welt, { x: -5, y: 0, vx: 0.5, vy: 1 }),
      koerper(welt, { x: 100, y: 72, vx: 0, vy: 0 }),
    ];
    return { welt, ids };
  };
  const a = bau();
  const b = bau();
  const system = new PhysicsSystem();
  for (let schritt = 0; schritt < 100; schritt += 1) {
    system.update(a.welt, a.ids, 1);
    system.update(b.welt, b.ids, 1);
  }
  for (const id of a.ids) {
    assert.deepEqual(werte(a.welt, id), werte(b.welt, id), `Entity ${id} muss identisch laufen`);
    const w = werte(a.welt, id);
    assert.ok(Number.isFinite(w.px) && Number.isFinite(w.py) && Number.isFinite(w.vx) && Number.isFinite(w.vy));
  }
});

test('Ohne Schwerkraft stimmt update mit computeLinearDragPosition überein', () => {
  const system = new PhysicsSystem({ gravity: 0, dragCoefficient: 0.9 });
  const welt = neueWelt();
  const id = koerper(welt, { x: 100, y: 50, vx: 10, vy: -4 });
  const schritte = 25;
  for (let i = 0; i < schritte; i += 1) system.update(welt, [id], 1);

  // Typed-Array-Speicherung ist Float32, die Hilfsfunktion rechnet in Float64.
  const px = welt.getComponent(id, 'Position', 'x');
  const py = welt.getComponent(id, 'Position', 'y');
  assert.ok(Math.abs(px - computeLinearDragPosition(100, 10, 0.9, schritte)) < 1e-3, `x: ${px}`);
  assert.ok(Math.abs(py - computeLinearDragPosition(50, -4, 0.9, schritte)) < 1e-3, `y: ${py}`);
});

test('Randfall: leere Entity-Liste und leere Welt werfen nicht', () => {
  const system = new PhysicsSystem();
  const welt = neueWelt();
  assert.doesNotThrow(() => system.update(welt, [], 1));
  const id = welt.createEntity();
  assert.doesNotThrow(() => system.update(welt, [id], 1), 'Entity ohne Komponenten ist unkritisch');
});

test('Randfall: Projectile, Health und Crate werden übersprungen (Kisten-Fund)', () => {
  const system = new PhysicsSystem();
  const welt = neueWelt();
  const projektil = koerper(welt, { x: 0, y: 0, vx: 0, vy: 0 });
  welt.addComponent(projektil, 'Projectile', { owner: 0, weaponId: 0, damageType: 0 });
  const spielfigur = koerper(welt, { x: 0, y: 0, vx: 0, vy: 0 });
  welt.addComponent(spielfigur, 'Health', { current: 100, max: 100 });
  const kiste = koerper(welt, { x: 0, y: 0, vx: 0, vy: 0 });
  welt.addComponent(kiste, 'Crate', {
    crateType: 0, crateX: 0, crateY: 0, rarity: 0, weaponId: 0, picked: 0,
    ammo: -1, inFlight: 0, flightTicks: 0,
  });

  const vorher = [projektil, spielfigur, kiste].map(id => werte(welt, id));
  system.update(welt, [projektil, spielfigur, kiste], 1);
  [projektil, spielfigur, kiste].forEach((id, i) => {
    assert.deepEqual(werte(welt, id), vorher[i], `Entity ${id} darf sich nicht bewegen`);
  });
});

test('Randfall: extreme und NaN-Werte bleiben endlich (||0-Falle)', () => {
  const system = new PhysicsSystem();
  const welt = neueWelt();
  const extrem = koerper(welt, { x: 1e30, y: -1e30, vx: 1e30, vy: 1e30 });
  const kaputt = welt.createEntity();
  welt.addComponent(kaputt, 'Position', { x: Number.NaN, y: Number.NaN });
  welt.addComponent(kaputt, 'Velocity', { x: Number.NaN, y: Number.NaN });

  system.update(welt, [extrem, kaputt], 1);
  for (const id of [extrem, kaputt]) {
    const w = werte(welt, id);
    assert.ok(
      Number.isFinite(w.px) && Number.isFinite(w.py) && Number.isFinite(w.vx) && Number.isFinite(w.vy),
      `Entity ${id} muss endlich bleiben: ${JSON.stringify(w)}`,
    );
  }
});

test('Randfall: Position ohne Velocity wandert, aber es entsteht keine Velocity', () => {
  const system = new PhysicsSystem();
  const welt = neueWelt();
  const id = welt.createEntity();
  welt.addComponent(id, 'Position', { x: 0, y: 0 });

  system.update(welt, [id], 1);
  assert.equal(welt.hasComponent(id, 'Velocity'), false, 'keine Velocity wird erfunden');
  assert.notEqual(welt.getComponent(id, 'Position', 'y'), 0, 'die Position zieht trotzdem');
});

test('Randfall: Rotation bleibt unverändert erhalten', () => {
  const system = new PhysicsSystem();
  const welt = neueWelt();
  const id = koerper(welt, { vx: 1, vy: 1 });
  welt.addComponent(id, 'Rotation', { angle: 1.25 });

  system.update(welt, [id], 1);
  assert.equal(welt.getComponent(id, 'Rotation', 'angle'), 1.25);
});

test('dt hat keine Wirkung (bewusst ignoriert), Defaults und Signature stimmen', () => {
  const bau = dt => {
    const welt = neueWelt();
    const id = koerper(welt, { x: 5, y: 5, vx: 2, vy: -3 });
    new PhysicsSystem().update(welt, [id], dt);
    return werte(welt, id);
  };
  assert.deepEqual(bau(0), bau(999), 'dt ändert nichts am Ergebnis');

  const system = new PhysicsSystem();
  assert.equal(system.dragCoefficient, 0.98);
  assert.equal(system.gravity, 0.5);
  assert.equal(
    system.signature,
    COMPONENT_SIGNATURES.POSITION | COMPONENT_SIGNATURES.VELOCITY,
  );
});
