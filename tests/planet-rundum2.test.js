/**
 * Biomregel-Fassung 21 (TODO 2.12a): Seil, Geschütze, geworfene Minen und Ereignis-Kisten radial um die Kartenmitte.
 * Fassung 20 bleibt bitgleich (Marken-, Normalisierungs- und Alt-Pfadtests), Fassung 15 ebenso.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MatchController } from '../src/engine/match.js';
import { BIOMREGELN_RUNDUM, BIOMREGELN_RUNDUM_2, BIOMREGELN_STANDARD, normalisiereBiomregeln, planetRundum2 } from '../src/shared/config/biomregeln.js';
import { KISTE_KANTE } from '../src/shared/config/kisten.js';
import { SEIL } from '../src/shared/config/seil.js';
import { pendelSchritt } from '../src/engine/seil.js';
import { freierPlatz } from '../src/engine/turret.js';
import { BodenobjektSystem, OBJEKT_TYP } from '../src/engine/systems/bodenobjektSystem.js';
import { SeededRandom, createRng } from '../src/shared/prng.js';
import { SEED_OFFSETS } from '../src/shared/seed.js';
import { BEWEGUNG_STANDARD } from '../src/shared/config/bewegung.js';
import { GELAENDE_HOEHE } from '../src/shared/config/gelaende.js';
import { EREIGNISSE, EREIGNISSE_BIOME, EREIGNISSE_BIOMWELT, EREIGNISSE_UNGLUECKE } from '../src/shared/config/ereignisse.js';

/** Partie auf dem Planeten in der gegebenen Fassung. */
const partie = (biomregeln, seed = 5, extra = {}) => {
  const m = new MatchController({ seed, teams: 2, playersPerTeam: 1, kartentyp: 'autonom', biom: 'klassisch', biomregeln, format: '1:1', kartenart: 'rundPlanet', gelaende: GELAENDE_HOEHE, bewegung: BEWEGUNG_STANDARD, ...extra });
  m.start();
  return m;
};

/** Der Punkt 18 px zur Mitte hin ist fest, wenn `(x, y)` knapp über der Oberfläche liegt. */
const aufOberflaeche = (m, x, y) => {
  const z = m.schwerkraftZentrum;
  const dx = z.x - x, dy = z.y - y;
  const d = Math.hypot(dx, dy) || 1;
  return m.terrain.isSolid(Math.round(x + (dx / d) * 18), Math.round(y + (dy / d) * 18));
};

test('Fassung 21: Marke, Normalisierung, der Standard schaltet 21 nicht ein', () => {
  assert.equal(BIOMREGELN_RUNDUM_2, 21);
  assert.equal(normalisiereBiomregeln(BIOMREGELN_RUNDUM_2), BIOMREGELN_RUNDUM_2);
  assert.equal(normalisiereBiomregeln(999), BIOMREGELN_STANDARD);
  assert.ok(planetRundum2(BIOMREGELN_RUNDUM_2), '21 schaltet den radialen Boden ein');
  assert.ok(BIOMREGELN_RUNDUM < BIOMREGELN_STANDARD && !planetRundum2(22) && !planetRundum2(23), 'die Fassungen 22 und 23 schalten 21 nicht mit ein');
  assert.ok(planetRundum2(BIOMREGELN_STANDARD), 'seit Fassung 24 ist der radiale Boden Standard');
  assert.equal(partie(BIOMREGELN_RUNDUM, 5).biomregeln, BIOMREGELN_RUNDUM);
  assert.equal(partie(BIOMREGELN_RUNDUM_2, 5).biomregeln, BIOMREGELN_RUNDUM_2);
});

test('freierPlatz: mit Planetenpunkt trotz Figurhöhe radial, ohne unverändert', () => {
  const quelle = {
    breite: 1000,
    surfaceYAt: () => 0, // kein flacher Boden: der alte Pfad kann nichts platzieren
    waterLevelAt: () => 0,
    planetPunkt: t => ({ x: Math.round(t * 1000), y: 400 }),
  };
  const ohne = { breite: 1000, surfaceYAt: () => 0, waterLevelAt: () => 0 };
  assert.equal(freierPlatz(ohne, 300, 100), null, 'ohne Planetenpunkt kein Boden');
  assert.deepEqual(freierPlatz(quelle, 300, 100), { x: 300, y: 400 }, 'radial gesetzt');
  const flach = { breite: 1000, surfaceYAt: () => 500, waterLevelAt: () => 0 };
  assert.deepEqual(freierPlatz(flach, 300), { x: 300, y: 500 - 6 }, 'ohne Planetenpunkt alter Pfad (Boden minus Figurenhöhe)');
});

/** Bodenobjekt-System mit den Fassungs-20-Diensten und einem Planetenpunkt (oder ohne). */
function fassSystem(rundum2) {
  const dienste = {
    width: 2560, height: 200, breite: 2560, waterLevel: () => 0.5, waterLevelAt: () => 0, surfaceYAt: () => 800, bodenNahe: () => 800,
    terrain: { isSolid: () => true }, biomelem: () => null, biomelemAnzahl: () => 0, biomelemWirkung: () => null,
    figurZentrum: () => null, schaden: 0, feuerBrennt: () => false, legeKiste: () => true,
    spielerPos: () => null, spielerAlle: () => [], spielerLebendig: () => [],
    figurAuf: () => false, spielerKoerperradius: () => 10, bildBasis: null, figurnRessourcen: () => null,
    biomblockRessourcen: null, biomelementBild: null, biomelementRessourcen: null,
  };
  const rng = new SeededRandom(1, 0, SEED_OFFSETS.BODENOBJEKTE);
  return new BodenobjektSystem({
    q: { ...dienste, planetPunkt: rundum2 ? t => ({ x: Math.round(t * 2560), y: 300 }) : null },
    events: { emit() {} },
    faesser: true, fassLaenge: 10, anzahl: 2,
    wurf: { radius: 30, min: 4, max: 8, cooldown: 0, abstand: 10, maxDistanz: 120 },
    schaden: 2, feuerRadius: 0, maxDistanz: 500, wasserLevel: 0.5,
    rundum2,
  }, rng, { services: {} });
}

test('Geworfene Minen und Fässer: Fassung 21 radial, Fassung 20 weiterhin am Boden', () => {
  const rund = fassSystem(true);
  const geworfen = rund.wirf(500, 600, 1, 50);
  assert.ok(geworfen, 'Wurf kommt zustande');
  assert.equal(geworfen.y, 300, 'auf dem Planeten am radialen Punkt');
  assert.ok(Number.isFinite(geworfen.x), 'x der Ziehung als Lage am Kartenrand');

  const flach = fassSystem(false);
  const unten = flach.wirf(500, 600, 1, 50);
  assert.ok(unten, 'Wurf kommt zustande');
  assert.equal(unten.y, 800 - 6, 'sonst weiterhin knapp unter surfaceYAt');

  const fass = rund.setzeAn(700, 400, { typ: OBJEKT_TYP.FASS });
  assert.ok(fass, 'Fass gesetzt');
  assert.equal(fass.y, 300, 'Fass auf dem Planeten radial');
});

test('Seil: ohne Zentrum fällt es nach unten, mit Zentrum zur Kartenmitte', () => {
  const terrain = { isSolid: () => false, width: 1000, height: 1000 };
  const s = () => ({ x: 200, y: 500, vx: 0, vy: 0, punkte: [{ x: 200, y: 400 }], laenge: 200, maxLaenge: 400, sx: 0, sy: 0 });

  const ohne = pendelSchritt(terrain, s());
  assert.equal(ohne.vx, 0, 'ohne Zentrum keine seitliche Kraft');
  assert.ok(ohne.vy > 0, 'ohne Zentrum fällt es nach unten');

  const mit = pendelSchritt(terrain, s(), SEIL, { x: 500, y: 700 });
  assert.ok(mit.vx > 0, 'mit Zentrum zieht es zur Mitte (nach rechts)');
  assert.ok(mit.vy > 0, 'mit Zentrum auch nach unten zur Mitte');
});

/** Ereignis mit gezwungener Gewichtung; `fassung` bestimmt die Event-Liste. */
function ereignisSys(m, regeln, fassung) {
  return new (m.ereignisSystem.constructor)(m, createRng(9), { ...EREIGNISSE, abRunde: 1, chance: 1, ...regeln }, fassung);
}

test('Ereignis-Kisten: Fassung 15 weiterhin am Boden, Fassung 21 auf der Oberfläche', () => {
  // Alt-Fassung (15): Abwärts wie bisher — knapp über dem Boden der Spalte.
  const alt = partie(BIOMREGELN_RUNDUM, 3, { biom: 'fabrik', ereignisse: EREIGNISSE_BIOME });
  const sys = ereignisSys(alt, { gewichte13: { schrotthaendler: 1 }, yetiRadius: 100000, schamaneRadius: 100000 }, EREIGNISSE_BIOMWELT);
  sys.rundenbeginn(3);
  const vorher = alt.tierKontext.kisten().length;
  assert.equal(sys.rundenbeginn(4), 'schrotthaendler');
  const kisten15 = alt.tierKontext.kisten().slice(vorher);
  assert.ok(kisten15.length >= 2, `Schrotti wirkt (${kisten15.length} Kisten)`);
  for (const k of kisten15) {
    assert.equal(k.y, alt.surfaceYAt(k.x) - KISTE_KANTE, 'Fassung 15: Abwärts knapp über dem Boden');
  }

  // Fassung 21: radial — jeder Punkt sitzt auf der Oberfläche (fest zur Mitte hin).
  for (const seed of [3, 7, 11]) {
    const rund = partie(BIOMREGELN_RUNDUM_2, seed, { biom: 'fabrik', ereignisse: EREIGNISSE_BIOME });
    const sysR = ereignisSys(rund, { gewichte13: { schrotthaendler: 1 }, yetiRadius: 100000, schamaneRadius: 100000 }, EREIGNISSE_BIOMWELT);
    sysR.rundenbeginn(3);
    const s0 = rund.tierKontext.kisten().length;
    assert.equal(sysR.rundenbeginn(4), 'schrotthaendler', `Seed ${seed}: Schrotti wirkt`);
    const frisch = rund.tierKontext.kisten().slice(s0);
    assert.ok(frisch.length >= 2, `Seed ${seed}: ${frisch.length} Kisten`);
    for (const k of frisch) {
      assert.ok(Number.isFinite(k.x) && Number.isFinite(k.y), `Seed ${seed}: Kiste ohne Lage`);
      assert.ok(aufOberflaeche(rund, k.x, k.y), `Seed ${seed}: Kiste (${Math.round(k.x)}, ${Math.round(k.y)}) sitzt nicht auf der Oberfläche`);
    }
  }

  // Flugzeugabsturz (Unglück): Kisten fallen radial aus dem Wrack.
  const fl = partie(BIOMREGELN_RUNDUM_2, 5, { ereignisse: EREIGNISSE_BIOME });
  const sysF = ereignisSys(fl, { gewichte11: { flugzeugabsturz: 1 } }, EREIGNISSE_UNGLUECKE);
  const s0f = fl.tierKontext.kisten().length;
  assert.equal(sysF.rundenbeginn(3), 'flugzeugabsturz');
  const wrack = fl.tierKontext.kisten().slice(s0f);
  assert.ok(wrack.length >= 1, 'Flugzeug wirft Kisten aus');
  for (const k of wrack) {
    assert.ok(aufOberflaeche(fl, k.x, k.y), `Wrackkiste (${Math.round(k.x)}, ${Math.round(k.y)}) sitzt nicht auf der Oberfläche`);
  }
});

test('Geschütz (pa_124): Fassung 21 auf der Planetenoberfläche, Fassung 15 wie bisher', () => {
  const WAFFE = 'pa_124';
  const abschuss = (biomregeln, seed) => {
    const m = partie(biomregeln, seed, { turnDurationMs: 300, maxRounds: 3 });
    const a = m.activePlayerId;
    m.inventory.register(a, [WAFFE]);
    m.inventory.selectWeapon(a, WAFFE);
    const r = m.fire(a, 0.5, 60, WAFFE);
    return { m, ok: r.ok, err: r.errors };
  };

  const alt = abschuss(BIOMREGELN_RUNDUM, 4242);
  assert.equal(alt.ok, true, `Fassung 15: Schuss abgelehnt: ${alt.err?.join(', ')}`);
  assert.ok(alt.m.getState().turrets[0], 'Fassung 15: Geschütz steht');

  for (const seed of [4242, 77, 9001]) {
    const rund = abschuss(BIOMREGELN_RUNDUM_2, seed);
    assert.equal(rund.ok, true, `Seed ${seed}: Schuss abgelehnt: ${rund.err?.join(', ')}`);
    const t = rund.m.getState().turrets[0];
    assert.ok(t, `Seed ${seed}: Geschütz steht`);
    assert.ok(aufOberflaeche(rund.m, t.x, t.y), `Seed ${seed}: Geschütz (${Math.round(t.x)}, ${Math.round(t.y)}) nicht auf der Oberfläche`);
  }
});
