/**
 * P2-1 (Rev.-2-Plan): Direkter Unit-Test für `EntityManager`.
 *
 * Schritt-0-Befund (2026-12-19): kein Test des Repo erwähnte die Klasse
 * (siehe `tests/physics-system.test.js`); die Lücke stand so in der Planung.
 *
 * Was hier drin ist:
 *  - Anlegen: fortlaufende IDs, Aktiv-Status
 *  - Entfernen: Komponenten weg, ID wird wiedervergeben (LIFO)
 *  - Doppeltes Entfernen gibt die ID NUR einmal frei (Fund — der alte Code
 *    pushte bei jedem Aufruf neu; zwei Systeme, die dieselbe Entity im selben
 *    Tick entfernten, hätten dieselbe ID zweimal vergeben)
 *  - Iteration: nur aktive IDs, Ziel-Array wird wiederverwendet
 *  - restore: Replay-Menge, nächste ID hinter dem Maximum
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { EntityManager } from '../src/engine/ecs/entityManager.js';

test('createEntity: fortlaufende IDs, alle aktiv', () => {
  const manager = new EntityManager();
  const ids = [manager.createEntity(), manager.createEntity(), manager.createEntity()];
  assert.deepEqual(ids, [1, 2, 3]);
  for (const id of ids) assert.equal(manager.isActive(id), true);
  assert.equal(manager.isActive(99), false, 'unbekannte ID ist nicht aktiv');
});

test('removeEntity: inaktiv, Komponenten weg, ID wird als Nächstes wiedervergeben', () => {
  const manager = new EntityManager();
  const a = manager.createEntity();
  const b = manager.createEntity();
  manager.addComponent(a, 'Position');
  manager.addComponent(a, 'Velocity');

  manager.removeEntity(a);
  assert.equal(manager.isActive(a), false);
  assert.deepEqual(manager.getEntitiesWithComponent('Position'), [], 'gelöste Komponenten zählen nicht');

  const c = manager.createEntity();
  assert.equal(c, a, 'die freie ID wird zuerst wiedervergeben (LIFO)');
  assert.notEqual(c, b);
  assert.equal(manager.isActive(c), true);
  assert.deepEqual(manager.getEntitiesWithComponent('Position'), [], 'alte Komponenten kommen nicht zurück');
});

test('removeEntity: doppeltes Entfreien gibt die ID nur einmal frei (Fund)', () => {
  const manager = new EntityManager();
  const a = manager.createEntity();

  manager.removeEntity(a);
  manager.removeEntity(a); // zweiter Aufruf — darf nichts doppelt freigeben

  const b = manager.createEntity();
  const c = manager.createEntity();
  assert.equal(b, a, 'die freie ID wird wiedervergeben');
  assert.equal(c, 2, 'aber NUR einmal — der zweite Create bringt eine frische ID');
  assert.notEqual(b, c, 'zwei aktive Entities dürfen nie dieselbe ID tragen');
  assert.equal(manager.isActive(b), true);
  assert.equal(manager.isActive(c), true);
});

test('removeEntity: unbekannte IDs sind ein Nichts-Vorgang', () => {
  const manager = new EntityManager();
  assert.doesNotThrow(() => manager.removeEntity(42));
  assert.equal(manager.isActive(42), false);
  const id = manager.createEntity();
  assert.equal(id, 1, 'die freie Liste bleibt leer');
});

test('getAllEntities: nur aktive IDs, Ziel-Array wird geleert und wiederverwendet', () => {
  const manager = new EntityManager();
  const a = manager.createEntity();
  const b = manager.createEntity();
  const c = manager.createEntity();
  manager.removeEntity(b);

  const puffer = [999, 998];
  const treffer = manager.getAllEntities(puffer);
  assert.equal(treffer, puffer, 'dasselbe Array kommt zurück');
  assert.deepEqual(treffer, [a, c]);

  manager.removeEntity(a);
  assert.deepEqual(manager.getAllEntities(puffer), [c], 'Puffer wird bei jedem Aufruf geleert');
});

test('getEntitiesWithComponent: aktive Entities mit Markierung, add/remove ohne Krach', () => {
  const manager = new EntityManager();
  const a = manager.createEntity();
  const b = manager.createEntity();
  manager.addComponent(a, 'Position');
  manager.addComponent(b, 'Position');
  manager.addComponent(b, 'Velocity');
  assert.deepEqual(manager.getEntitiesWithComponent('Position').sort(), [a, b].sort());

  manager.removeComponent(b, 'Position');
  assert.deepEqual(manager.getEntitiesWithComponent('Position'), [a]);

  manager.removeEntity(a);
  assert.deepEqual(manager.getEntitiesWithComponent('Position'), [], 'inaktive zählen nicht');

  assert.doesNotThrow(() => manager.addComponent(999, 'Position'), 'unbekannte Entity ist ok');
  assert.doesNotThrow(() => manager.removeComponent(999, 'Position'));
});

test('restore: alle aktiv, leere Komponenten, nächste ID hinter dem Maximum', () => {
  const manager = new EntityManager();
  manager.createEntity();
  manager.createEntity();
  manager.addComponent(1, 'Position');

  manager.restore([7, 3, 5]);
  assert.deepEqual(manager.getAllEntities().sort((x, y) => x - y), [3, 5, 7]);
  assert.deepEqual(manager.getEntitiesWithComponent('Position'), [], 'Komponenten kommen aus dem Speicher, nicht aus dem Replay');
  assert.equal(manager.isActive(1), false, 'die alte ID ist nicht mehr aktiv');

  const neu = manager.createEntity();
  assert.equal(neu, 8, 'nächste ID = Maximum + 1, keine Kollision mit wiederhergestellten');
  assert.equal(manager.isActive(5), true);
});
