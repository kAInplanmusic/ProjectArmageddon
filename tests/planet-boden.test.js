/**
 * Biomregel-Fassung 24 (EndSSOT 2.12a): Auf dem Planeten zieht alles zur Mitte — auch nach einem Krater.
 * Gegenprobe jeweils mit Fassung 23, in der die Dinge an Flanke und Unterseite nach unten aus der Karte fielen.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MatchController } from '../src/engine/match.js';
import { Zerstoerung } from '../src/engine/zerstoerung.js';
import { CollisionMask } from '../src/engine/terrain/collisionMask.js';
import { planetBodenNahe, seiteEntlang, sinkeRadial, InselWeg } from '../src/engine/planetBoden.js';
import { applyLogEntryToTerrain } from '../src/client/terrainPreview.js';
import { BIOMREGELN_ADERN, BIOMREGELN_PLANETBODEN, BIOMREGELN_RUNDUM_2, BIOMREGELN_STANDARD, normalisiereBiomregeln, planetBoden, planetRundum2 } from '../src/shared/config/biomregeln.js';
import { BEWEGUNG_STANDARD } from '../src/shared/config/bewegung.js';
import { BODENOBJEKTE_STANDARD } from '../src/shared/config/bodenobjekte.js';
import { GELAENDE_HOEHE } from '../src/shared/config/gelaende.js';
import { KISTE_KANTE } from '../src/shared/config/kisten.js';
import { ZERSTOERUNG_STANDARD } from '../src/shared/config/zerstoerung.js';

const partie = (biomregeln, seed = 5) => {
  const m = new MatchController({ seed, teams: 2, playersPerTeam: 1, kartentyp: 'autonom', biom: 'klassisch', biomregeln, format: '1:1', kartenart: 'rundPlanet', gelaende: GELAENDE_HOEHE, bewegung: BEWEGUNG_STANDARD, bodenobjekte: BODENOBJEKTE_STANDARD });
  m.start();
  return m;
};
const abstandZurMitte = (z, p) => Math.hypot(p.x - z.x, p.y - z.y);

/** Kleine Welt: volle Scheibe um (200, 200), Radius 100. */
function scheibe(radius = 100) {
  const terrain = new CollisionMask(400, 400);
  for (let y = 0; y < 400; y += 1) for (let x = 0; x < 400; x += 1) if (Math.hypot(x - 200, y - 200) <= radius) terrain.setPixel(x, y, true);
  return terrain;
}
const MITTE = Object.freeze({ x: 200, y: 200 });

/** Zerstörung ohne Match: eine Welt mit Kisten als schlichte Tabelle. */
function werkbank({ zentrum = MITTE, kisten = [], geschuetze = [], terrain = scheibe() } = {}) {
  const daten = new Map(kisten.map((k, i) => [i + 1, { Position: { ...k }, Crate: { inFlight: 0, picked: 0 } }]));
  const ereignisse = [];
  const world = {
    getEntitiesBySignature: () => [...daten.keys()],
    isActive: id => daten.has(id),
    getComponent: (id, c, f) => daten.get(id)?.[c]?.[f],
    setComponent: (id, c, f, w) => { const d = daten.get(id); (d[c] ??= {})[f] = w; },
    getSystem: () => null,
  };
  const turrets = new Map(geschuetze.map((g, i) => [i + 1, { entityId: i + 1, ...g }]));
  const z = new Zerstoerung({ terrain, world, events: { emit: (art, n) => ereignisse.push({ art, ...n }) }, turrets, fassung: ZERSTOERUNG_STANDARD, zentrum });
  return { z, terrain, daten, turrets, ereignisse, laufe: n => { for (let i = 0; i < n; i += 1) z.schritt(); } };
}

test('Fassung 24: Marke, Normalisierung, Standard mit den Regeln der Fassung 21', () => {
  assert.equal(BIOMREGELN_PLANETBODEN, 24);
  assert.equal(BIOMREGELN_STANDARD, BIOMREGELN_PLANETBODEN);
  assert.equal(normalisiereBiomregeln(24), 24);
  assert.ok(planetBoden(24) && planetRundum2(24) && planetRundum2(BIOMREGELN_RUNDUM_2));
  assert.ok(!planetBoden(BIOMREGELN_ADERN) && !planetRundum2(BIOMREGELN_ADERN), '23 bleibt, wie sie war');
});

test('Bodenpunkt neben einer Stelle: rundum auf der Oberfläche und in der Nähe', () => {
  const terrain = scheibe();
  for (const [x, y] of [[200, 80], [320, 200], [200, 320], [80, 200], [285, 285]]) {
    for (const versatz of [0, 40, -40]) {
      const p = planetBodenNahe(terrain, MITTE, x, y, versatz, 6);
      assert.ok(Math.abs(abstandZurMitte(MITTE, p) - 106) < 2.5, `(${x}, ${y}) ${versatz}: ${abstandZurMitte(MITTE, p)}`);
      assert.ok(Math.hypot(p.x - x, p.y - y) < 60, 'neben der Stelle');
    }
  }
  const rechts = planetBodenNahe(terrain, MITTE, 200, 80, 40, 6);
  assert.ok(rechts.x > 220, 'oben auf dem Planeten ist positiv rechts');
  const unten = planetBodenNahe(terrain, MITTE, 200, 320, 40, 6);
  assert.ok(unten.x < 180, 'unten läuft im Uhrzeigersinn nach links');
});

test('Wurfseite: folgt der Oberfläche, ohne Planeten wie bisher waagrecht', () => {
  assert.deepEqual([0, Math.PI].map(w => seiteEntlang(null, 0, 0, w)), [1, -1]);
  assert.deepEqual([0, Math.PI].map(w => seiteEntlang(MITTE, 200, 90, w)), [1, -1], 'oben');
  assert.deepEqual([0, Math.PI].map(w => seiteEntlang(MITTE, 200, 310, w)), [-1, 1], 'unten steht die Figur kopfüber');
  assert.deepEqual([Math.PI / 2, -Math.PI / 2].map(w => seiteEntlang(MITTE, 310, 200, w)), [-1, 1], 'rechts ist Bildschirm-oben links');
});

test('Inselweg: Einzelschritte auf der Geraden, Ziel ist die Mitte', () => {
  for (const [x, y] of [[50, 90], [200, 350], [390, 200], [260, 120]]) {
    const weg = new InselWeg(x, y, MITTE);
    let px = x; let py = y;
    for (let s = weg.naechster(); s; s = weg.naechster()) {
      px += s.dx; py += s.dy;
      const quer = Math.abs((px - x) * (200 - y) - (py - y) * (200 - x)) / Math.hypot(200 - x, 200 - y);
      assert.ok(quer <= 1, `Abweichung ${quer}`);
    }
    assert.deepEqual([px, py], [200, 200]);
  }
});

test('Kiste und Geschütz an der Unterseite sinken nach einem Krater zur Mitte; ohne Mitte fallen sie heraus', () => {
  const kisten = [{ x: 200, y: 200 + 100 + KISTE_KANTE }];
  const geschuetze = [{ x: 306, y: 200 }];
  const neu = werkbank({ kisten, geschuetze });
  neu.laufe(3);
  assert.deepEqual(neu.daten.get(1).Position, kisten[0], 'ohne Krater bleibt sie liegen');
  neu.z.krater(200, 300, 24, 100);
  neu.z.krater(300, 200, 24, 100);
  neu.laufe(80);
  const k = neu.daten.get(1).Position;
  assert.ok(k.y < 300 && k.y > 200 + KISTE_KANTE, `Kiste liegt im Krater: ${k.y}`);
  assert.ok(neu.turrets.get(1).x < 296 && Math.abs(neu.turrets.get(1).y - 200) < 2, 'Geschütz sank seitlich in den Krater');
  const alt = werkbank({ zentrum: null, kisten });
  alt.z.krater(200, 300, 24, 100);
  alt.laufe(80);
  assert.ok(alt.daten.get(1).Position.y > 350, 'Gegenprobe: nach unten aus dem Bild');
});

test('Abgetrenntes Stück fällt zur Mitte, nimmt die Kiste mit; der Client baut dieselbe Karte', () => {
  // Klötzchen unter dem Planeten, mit einem Stiel verbunden; der Krater kappt den Stiel.
  const terrain = scheibe();
  for (let y = 300; y < 340; y += 1) for (let x = 198; x <= 202; x += 1) terrain.setPixel(x, y, true);
  for (let y = 340; y < 356; y += 1) for (let x = 180; x < 220; x += 1) terrain.setPixel(x, y, true);
  const client = { width: 400, height: 400, bitmap: new Uint8Array(400 * 400), mask: null };
  for (let y = 0; y < 400; y += 1) for (let x = 0; x < 400; x += 1) client.bitmap[y * 400 + x] = terrain.isSolid(x, y) ? 1 : 0;
  const w = werkbank({ terrain, kisten: [{ x: 200, y: 355 + KISTE_KANTE }] });
  w.z.krater(200, 322, 10, 100);
  w.laufe(200);
  const gelandet = w.ereignisse.find(e => e.art === 'terrain_settled');
  assert.ok(gelandet && gelandet.dy < 0, 'das Stück fällt nach oben, zur Mitte');
  assert.ok(w.ereignisse.find(e => e.art === 'terrain_detached').uy < 0, 'die Anzeige kennt die Richtung');
  const k = w.daten.get(1).Position;
  assert.ok(Math.abs(k.y - (355 + KISTE_KANTE + gelandet.dy)) <= KISTE_KANTE + 12, `Kiste fährt mit: ${k.y}`);
  for (const eintrag of terrain.craterLog) applyLogEntryToTerrain(client, eintrag);
  let ungleich = 0;
  for (let y = 0; y < 400; y += 1) for (let x = 0; x < 400; x += 1) if ((client.bitmap[y * 400 + x] === 1) !== terrain.isSolid(x, y)) ungleich += 1;
  assert.equal(ungleich, 0, 'Log der Maske ergibt online dieselbe Karte');
});

test('Sinken endet am Boden und in der hohlen Mitte', () => {
  const p = sinkeRadial(scheibe(), MITTE, 200, 20, 6, 500);
  assert.ok(p.liegt && Math.abs(abstandZurMitte(MITTE, p) - 106) < 2);
  const leer = sinkeRadial(new CollisionMask(400, 400), MITTE, 10, 10, 6, 5000);
  assert.ok(leer.liegt && abstandZurMitte(MITTE, leer) < 3, 'ohne Boden ruht es in der Mitte');
});

for (const seite of ['oben', 'rechts', 'unten', 'links']) {
  test(`Partie: Abwurf und Mine landen ${seite} neben der Figur`, () => {
    const m = partie(BIOMREGELN_PLANETBODEN);
    const z = m.schwerkraftZentrum;
    const [sx, sy] = { oben: [0, -1], rechts: [1, 0], unten: [-0.5, 0.86], links: [-1, 0] }[seite];
    const id = m.activePlayerId;
    const stand = planetBodenNahe(m.terrain, z, z.x + sx * (z.x - 10), z.y + sy * (z.x - 10), 0, 20);
    m.world.setComponent(id, 'Position', 'x', stand.x);
    m.world.setComponent(id, 'Position', 'y', stand.y);

    const mine = m.world.services.bodenobjekte.wirf(stand.x, stand.y, 1, 0, { ownerId: id });
    assert.ok(mine && Math.hypot(mine.x - stand.x, mine.y - stand.y) < 170, 'Mine neben der Figur');

    const waffe = m.inventory.getWeapons(id).map(e => e.weaponId ?? e.id ?? e);
    const wurf = waffe.map(w => m.dropWeapon(id, w)).find(r => r?.ok);
    assert.ok(wurf, 'eine Waffe lässt sich abwerfen');
    for (let i = 0; i < 400 && m.world.getComponent(wurf.crateId, 'Crate', 'inFlight') === 1; i += 1) m.step();
    const kiste = { x: m.world.getComponent(wurf.crateId, 'Position', 'x'), y: m.world.getComponent(wurf.crateId, 'Position', 'y') };
    assert.equal(m.world.getComponent(wurf.crateId, 'Crate', 'inFlight'), 0, 'gelandet');
    assert.ok(Math.hypot(kiste.x - stand.x, kiste.y - stand.y) < 700, `Kiste auf derselben Seite: ${JSON.stringify([stand, kiste])}`);
  });
}

test('Karten ohne Planeten: Fassung 24 läuft Bit für Bit wie 23', () => {
  const lauf = (biomregeln) => {
    const m = new MatchController({ seed: 11, teams: 2, playersPerTeam: 1, kartentyp: 'autonom', biom: 'klassisch', biomregeln, kartenart: 'huegel' });
    m.start();
    m.world.services.zerstoerung.krater(900, 700, 40, 100);
    for (let i = 0; i < 200; i += 1) m.step();
    return [m.terrain.hash(), m.stateHash()];
  };
  assert.deepEqual(lauf(24), lauf(23));
});

for (const [seite, sx, sy] of [['oben', 0, -1], ['rechts', 1, 0], ['unten', -0.5, 0.86], ['links', -1, 0]]) {
  test(`Geschütz ${seite}: steht neben der Figur und beschießt den Gegner auf derselben Planetenseite`, () => {
    const m = partie(BIOMREGELN_PLANETBODEN, 4242);
    const z = m.schwerkraftZentrum;
    const ich = m.activePlayerId;
    const gegner = m.players.find(p => p.entityId !== ich).entityId;
    const setze = (id, versatz) => {
      const p = planetBodenNahe(m.terrain, z, z.x + sx * (z.x - 10), z.y + sy * (z.x - 10), versatz, 20);
      m.world.setComponent(id, 'Position', 'x', p.x);
      m.world.setComponent(id, 'Position', 'y', p.y);
      return p;
    };
    const stand = setze(ich, 0);
    setze(gegner, 260);
    m.inventory.register(ich, ['pa_124']);
    m.inventory.selectWeapon(ich, 'pa_124');
    const r = m.fire(ich, 0.5, 60, 'pa_124');
    assert.ok(r.ok, r.errors?.join(', '));
    const t = m.getState().turrets[0];
    assert.ok(Math.hypot(t.x - stand.x, t.y - stand.y) < 140, `Geschütz steht neben der Figur: ${Math.hypot(t.x - stand.x, t.y - stand.y)}`);
    const ereignisse = [];
    for (let i = 0; i < 6000 && !ereignisse.some(e => e.type === 'turret_fired'); i += 1) { m.step(); ereignisse.push(...m.consumeEvents()); }
    assert.ok(ereignisse.some(e => e.type === 'turret_fired'), 'das Geschütz findet eine Bahn');
  });
}
