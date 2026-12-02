/**
 * Zerstörungsfassung 8 (Wunsch des Auftraggebers 2026-12-02 „Holz brechen oder brennen“): Faseriger Stoff (Holz) bekommt unter
 * Wucht größere Krater und splittert. Fassung 7 bleibt Bit für Bit.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { Zerstoerung } from '../src/engine/zerstoerung.js';
import { CollisionMask } from '../src/engine/terrain/collisionMask.js';
import { ZERSTOERUNG_FEIN, ZERSTOERUNG_HOLZ, ZERSTOERUNG_STANDARD, HOLZ_BRUCH, normalisiereZerstoerung } from '../src/shared/config/zerstoerung.js';
import { stoffByKey, stoffWirkung } from '../src/shared/config/stoffe.js';

const B = 600;
const H = 400;

function lauf(stoffKey, fassung) {
  const bitmap = new Uint8Array(B * H);
  for (let y = 200; y < H; y += 1) for (let x = 0; x < B; x += 1) bitmap[y * B + x] = 1;
  const maske = CollisionMask.fromBitmap(bitmap, B, H);
  const spalten = Math.ceil(B / 8); const zeilen = Math.ceil(H / 8);
  const stoffe = { feld: new Uint8Array(spalten * zeilen).fill(stoffByKey(stoffKey).id), spalten, zeilen, zelle: 8, breite: B, hoehe: H, geschuetzt: null };
  const welt = { isActive: () => false, getEntitiesBySignature: () => [], getComponent: () => 0, setComponent() {}, getSystem: () => null };
  const z = new Zerstoerung({ terrain: maske, world: welt, events: { emit() {} }, turrets: new Map(), fassung, stoffe });
  let vorher = 0;
  for (let i = 0; i < B * H; i += 1) if (maske.isSolid(i % B, Math.floor(i / B))) vorher += 1;
  z.krater(300, 210, 20, 100, 'sprengung');
  let nachher = 0;
  for (let i = 0; i < B * H; i += 1) if (maske.isSolid(i % B, Math.floor(i / B))) nachher += 1;
  return { weg: vorher - nachher, log: maske.craterLog };
}

test('Fassung 8 ist der Standard; 7 bleibt gültig', () => {
  assert.equal(ZERSTOERUNG_STANDARD, ZERSTOERUNG_HOLZ);
  assert.equal(normalisiereZerstoerung(ZERSTOERUNG_FEIN), ZERSTOERUNG_FEIN);
});

test('Stoffwirkung: Holz unter Wucht größer und splitternd, Erde und Fels unverändert, Hitze unverändert', () => {
  const w = (k, gruppe = 'wucht', holz = HOLZ_BRUCH) => stoffWirkung(stoffByKey(k).id, 'sprengung', gruppe, true, holz);
  const ohne = (k, gruppe = 'wucht') => stoffWirkung(stoffByKey(k).id, 'sprengung', gruppe, true);
  for (const k of ['holz', 'holzaufbauten', 'pilzbruecke', 'kolossstamm']) {
    assert.ok(Math.abs(w(k).radius - ohne(k).radius * HOLZ_BRUCH.radius) < 1e-12, k);
    assert.equal(w(k).nebenbrueche, HOLZ_BRUCH.splitter);
    assert.equal(w(k).reaktion, 'splittert');
  }
  for (const k of ['erde', 'fels', 'sand']) assert.deepEqual(w(k), ohne(k), k);
  assert.deepEqual(w('holz', 'hitze'), ohne('holz', 'hitze'), 'Hitze: brennt wie bisher');
});

test('Krater in Holz: Fassung 8 trägt mehr ab (Hauptkrater plus Splitter), in Erde gleich; Fassung 7 unverändert', () => {
  const holz8 = lauf('holz', ZERSTOERUNG_HOLZ);
  const holz7 = lauf('holz', ZERSTOERUNG_FEIN);
  assert.ok(holz8.weg > holz7.weg * 1.4, `Holz ${holz7.weg} → ${holz8.weg}`);
  assert.ok(holz8.log.length > holz7.log.length, 'Splitterlöcher im Log');
  assert.equal(lauf('erde', ZERSTOERUNG_HOLZ).weg, lauf('erde', ZERSTOERUNG_FEIN).weg);
});
