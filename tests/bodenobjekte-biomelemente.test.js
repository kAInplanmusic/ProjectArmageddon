/**
 * Bodenobjektfassung 14 (TODO 2.12d „Biomelemente“): jedes Sonderbiom trägt 2–4 Objekte aus der Gesamtliste
 * (`docs/biome/gesamtliste.md`, `BIOMOBJEKTE_LISTEN`), mit den Eigenschaften zerstörbar (`hp`), beweglich (eine
 * Explosion schiebt es `schub` px), brennbar (Feuer fängt es, nach `brandTicks` ist es weg) und Bäumen (Stamm
 * aus Holz: brennt und fällt um) sowie Varianten (Größe/Farbe/Form) aus dem Seed.
 *
 * Geprüft wird: Versionsmarke und Config (Listen, Profile, Auflösung, Zeichnung); die Karte legt jedes Objekt
 * seiner Liste in Reihenfolge, bestimmt aus dem Seed; Fassung 12 bleibt unverändert (keine Variante, keine
 * Lebenspunkte, Biom-Kennung wie bisher); Lebenspunkte und Baumsturz, Kettenreaktion des Explosivobjekts,
 * Schub mit Wandkontrolle, Brand mit und ohne Explosivstoff — jeweils über die Ereignisse.
 *
 * Die Werte selbst sind erste Ansätze, nicht Gegenstand.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BODENOBJEKTE_BIOM_4, BODENOBJEKTE_BOOTE, BODENOBJEKTE_PLATTEN_2, BODENOBJEKTE_STANDARD, BIOMOBJEKTE_4,
  BIOMOBJEKTE_LISTEN, BIOMOBJEKTE_REGELN, biomobjektProfil, normalisiereBodenobjekte,
} from '../src/shared/config/bodenobjekte.js';
import { waehleSonderbiom } from '../src/shared/config/gelaende.js';
import { BodenobjektSystem, OBJEKT_TYP } from '../src/engine/systems/bodenobjektSystem.js';
import { MatchController } from '../src/engine/match.js';
import { SeededRandom } from '../src/shared/prng.js';
import { SEED_OFFSETS } from '../src/shared/seed.js';
import { damageTypeId } from '../src/engine/damageTypes.js';
import { zeichneBiomobjekt } from '../src/client/biomobjektBild.js';

/** Attrappe wie `fassSystem` in bodenobjekte-fassung-7: flacher Boden bei y = 800, keine Figuren; `feuer`/`isSolid` zuschaltbar. */
function fassSystem(biom, { feuer = false, isSolid = () => false } = {}) {
  const ereignisse = [];
  const welt = {
    services: { events: { emit: (typ, nutzlast) => ereignisse.push({ typ, ...nutzlast }) }, match: { knockbackMultiplier: 1 } },
    getEntitiesBySignature: () => [],
    isActive: () => true,
    getComponent: () => 0,
    setComponent: () => {},
    getSystem: () => null,
  };
  const system = new BodenobjektSystem({
    rng: new SeededRandom(1 + SEED_OFFSETS.BODENOBJEKTE), world: welt, events: welt.services.events,
    faesser: true, biom, biomobjekte: { [biom]: {} }, biom4: true,
    q: {
      breite: 2560, surfaceYAt: () => 800, bodenNahe: () => 800, waterLevelAt: () => 0, startplaetze: () => [],
      isSolid, feuerBrennt: () => feuer,
    },
  });
  welt.services.bodenobjekte = system;
  return { system, ereignisse };
}

/** Ein Match mit Sonderbiom und gegebener Bodenobjektfassung. */
function baue(biom, bodenobjekte, seed) {
  const m = new MatchController({ seed, teams: 2, playersPerTeam: 1, kartentyp: 'autonom', biom, bodenobjekte, gelaende: undefined });
  m.start();
  return m;
}

const biomEintraege = m => m.bodenobjektSystem.snapshot().filter(o => o.biomobjekt);

test('Marke: 14 ist die neue Fassung, Standard ist 13 (Bootsbild steht)', () => {
  assert.equal(BODENOBJEKTE_BIOM_4, 14);
  assert.ok(BODENOBJEKTE_BIOM_4 > BODENOBJEKTE_BOOTE);
  assert.equal(normalisiereBodenobjekte(BODENOBJEKTE_BIOM_4), BODENOBJEKTE_BIOM_4);
  assert.equal(normalisiereBodenobjekte(BODENOBJEKTE_BOOTE), BODENOBJEKTE_BOOTE);
  assert.equal(BODENOBJEKTE_STANDARD, BODENOBJEKTE_BOOTE, 'Standard 13, seit der Client Boote zeichnet (TODO 2.12f)');
  assert.ok(BODENOBJEKTE_BIOM_4 > BODENOBJEKTE_STANDARD, '14 ist noch nicht Standard');
});

test('Config: jedes der 25 Sonderbiome hat 2–4 Objekte mit Profil, Eigenschaften und gültiger Schadensart', () => {
  const sonderbiome = new Set();
  for (let i = 0; i < 3000; i += 1) { const b = waehleSonderbiom(i); if (b) sonderbiome.add(b); }
  assert.deepEqual(Object.keys(BIOMOBJEKTE_LISTEN).sort(), [...sonderbiome].sort(), 'Listen decken genau die Sonderbiome');
  let explosiv = 0;
  let baeume = 0;
  for (const [biom, liste] of Object.entries(BIOMOBJEKTE_LISTEN)) {
    assert.ok(liste.length >= BIOMOBJEKTE_REGELN.listeMin && liste.length <= BIOMOBJEKTE_REGELN.listeMax, `${biom}: ${liste.length} Objekte`);
    for (const key of liste) {
      const p = BIOMOBJEKTE_4[key];
      assert.ok(p, `${biom} → ${key} existiert`);
      assert.ok(p.label && p.farbe.startsWith('#') && p.licht.startsWith('#') && p.form, `${key}: Felder`);
      if (p.schaden !== undefined) {
        explosiv += 1;
        assert.equal(p.hp, undefined, `${key}: Bombe ohne Lebenspunkte`);
        assert.ok(p.schaden > 0 && p.radius > 0 && p.rueckstoss >= 0 && p.gelaendeSchaden >= 0);
        assert.ok(damageTypeId(p.schadensart) > 0 || p.schadensart === 'physical', `${key}: ${p.schadensart}`);
      } else assert.ok(p.hp !== undefined, `${key}: zerstörbar oder unzerstörbar`);
      if (p.hp !== undefined) assert.ok(p.hp >= 1, `${key}: hp`);
      if (p.baum) {
        baeume += 1;
        assert.ok(p.brennbar && p.hp !== undefined, `${key}: Baum brennt und hat einen Stamm`);
      }
    }
  }
  assert.ok(explosiv >= 16, `Explosivobjekte: ${explosiv}`);
  assert.ok(baeume >= 2, `Bäume: ${baeume}`);
  assert.equal(biomobjektProfil('baumriese').label, 'Versteinerter Baumriese');
  assert.equal(biomobjektProfil('duenen').label, 'Kaktusbündel', 'Biom-Kennungen der Fassung 9 bleiben lesbar');
  assert.equal(biomobjektProfil('gibtEsNicht'), null);
  assert.equal(biomobjektProfil(null), null);
});

test('Zeichnung: jedes Objekt in allen drei Varianten (Größe über scale, Fuß bleibt unten)', () => {
  const aufrufe = [];
  const ctx = new Proxy({}, { get: (_, n) => () => aufrufe.push(n), set: () => true });
  for (const key of Object.keys(BIOMOBJEKTE_4)) {
    aufrufe.length = 0;
    assert.equal(zeichneBiomobjekt(ctx, key, 1), true, `${key} ohne Variante`);
    assert.ok(!aufrufe.includes('scale'), `${key}: Skala 1`);
    for (const v of [0, 2]) {
      aufrufe.length = 0;
      assert.equal(zeichneBiomobjekt(ctx, key, v), true, `${key} Variante ${v}`);
      assert.ok(aufrufe.includes('scale'), `${key}: Skala ${v}`);
    }
  }
  assert.equal(zeichneBiomobjekt(ctx, 'gibtEsNicht'), false);
});

test('Karte: je Biom jedes Objekt der Liste in Reihenfolge, Variante und Lebenspunkte aus dem Profil', () => {
  for (const biom of ['duenen', 'vulkan', 'kristallwald', 'riff', 'planet_lava']) {
    for (const seed of [7, 11]) {
      const m = baue(biom, BODENOBJEKTE_BIOM_4, seed);
      const liste = BIOMOBJEKTE_LISTEN[biom];
      const eintraege = biomEintraege(m);
      assert.ok(eintraege.length >= 2 && eintraege.length <= liste.length, `${biom}/${seed}: ${eintraege.length} Objekte`);
      let rest = [...liste];
      for (const o of eintraege) {
        assert.equal(o.biomobjekt, rest[0], `${biom}/${seed}: Reihenfolge bei ${o.biomobjekt}`);
        rest = rest.slice(rest.indexOf(o.biomobjekt) + 1);
        assert.ok(o.variante >= 0 && o.variante <= 2, `${biom}/${seed}: variante ${o.variante}`);
        const p = BIOMOBJEKTE_4[o.biomobjekt];
        assert.equal(o.hp, p.hp, `${biom}/${seed}: hp von ${o.biomobjekt}`);
      }
    }
  }
});

test('Karte: gleicher Seed liefert dieselben Objekte und Varianten, andere Seeds variieren die Variante', () => {
  const a = baue('duenen', BODENOBJEKTE_BIOM_4, 7);
  const b = baue('duenen', BODENOBJEKTE_BIOM_4, 7);
  assert.deepEqual(a.bodenobjektSystem.snapshot(), b.bodenobjektSystem.snapshot(), 'bestimmt aus dem Seed');
  const grund = JSON.stringify(biomEintraege(a).map(o => o.variante));
  const anderer = [11, 13, 17, 19, 23, 29].map(seed => JSON.stringify(biomEintraege(baue('duenen', BODENOBJEKTE_BIOM_4, seed)).map(o => o.variante)));
  assert.ok(anderer.some(v => v !== grund), 'mindestens ein Seed wählt andere Varianten');
});

test('Fassung 12 bleibt wie bisher: Biom-Kennung, keine Variante, keine Lebenspunkte', () => {
  const m = baue('duenen', BODENOBJEKTE_PLATTEN_2, 7);
  const eintraege = biomEintraege(m);
  assert.ok(eintraege.length >= 1);
  for (const o of eintraege) {
    assert.equal(o.biomobjekt, 'duenen');
    assert.equal(o.variante, undefined);
    assert.equal(o.hp, undefined);
    assert.equal(o.brennt, undefined);
  }
});

test('zerstörbar: je Explosionsreichweite ein Lebenspunkt; bei null fällt der Baum um', () => {
  const { system, ereignisse } = fassSystem('kristallwald');
  const eintrag = system.lege(320, 800, { typ: OBJEKT_TYP.FASS, biomobjekt: 'baumriese' });
  assert.equal(eintrag.hp, 2);
  system.explosionBei(320, 800, 10);
  const nachher = system.snapshot()[0];
  assert.equal(nachher.hp, 1, 'eine Reichweite übersteht es');
  assert.equal(ereignisse.find(e => e.typ === 'objekt_zerstoert'), undefined);
  system.explosionBei(320, 800, 10);
  assert.equal(system.snapshot().length, 0, 'die zweite Reichweite zerstört es');
  const weg = ereignisse.find(e => e.typ === 'objekt_zerstoert');
  assert.ok(weg, 'Ereignis objekt_zerstoert');
  assert.deepEqual([weg.grund, weg.baum, Math.abs(weg.richtung), weg.objekt], ['explosion', 1, 1, 'baumriese']);
});

test('Explosivobjekt ohne Lebenspunkte löst weiterhin aus (Kette wie ein Fass)', () => {
  const { system, ereignisse } = fassSystem('duenen');
  system.lege(320, 800, { typ: OBJEKT_TYP.FASS, biomobjekt: 'kaktusbuendel' });
  system.explosionBei(320, 800, 10);
  assert.equal(system.snapshot()[0].ausgeloest, true, 'in der Warteschlange');
  system.update();
  assert.equal(system.snapshot().length, 0, 'gesprengt');
  const fass = ereignisse.find(e => e.typ === 'fass_exploded');
  assert.equal(fass.biomobjekt, 'kaktusbuendel');
  const explosion = ereignisse.find(e => e.typ === 'explosion');
  assert.deepEqual([explosion.radius, explosion.damage, explosion.damageType],
    [BIOMOBJEKTE_4.kaktusbuendel.radius, BIOMOBJEKTE_4.kaktusbuendel.schaden, damageTypeId('physical')]);
});

test('beweglich: eine Explosion schiebt das Objekt zurück — nicht in den Fels', () => {
  const { system, ereignisse } = fassSystem('schrott');
  system.lege(320, 800, { typ: OBJEKT_TYP.FASS, biomobjekt: 'metallplatte' });
  system.explosionBei(250, 800, 80);
  const nachher = system.snapshot()[0];
  assert.equal(nachher.x, 320 + BIOMOBJEKTE_REGELN.schub, 'weg von der Explosionsmitte');
  assert.equal(nachher.hp, 1, 'leichthäutig übersteht eine Reichweite');
  const bewegt = ereignisse.find(e => e.typ === 'objekt_bewegt');
  assert.deepEqual([bewegt.x, bewegt.y], [nachher.x, 800]);

  const fels = fassSystem('schrott', { isSolid: () => true });
  fels.system.lege(320, 800, { typ: OBJEKT_TYP.FASS, biomobjekt: 'metallplatte' });
  fels.system.explosionBei(250, 800, 80);
  assert.equal(fels.system.snapshot()[0].x, 320, 'Fels davor: stehen bleiben');
  assert.equal(fels.ereignisse.find(e => e.typ === 'objekt_bewegt'), undefined);
});

test('brennbar: Feuer zündet das Objekt, nach brandTicks ist es weg — ein explosives brennt in Flammen auf', () => {
  const { system, ereignisse } = fassSystem('dschungel', { feuer: true });
  system.lege(320, 800, { typ: OBJEKT_TYP.FASS, biomobjekt: 'insektennest' });
  system.update();
  const brand = ereignisse.find(e => e.typ === 'objekt_brennt');
  assert.equal(brand.brennt, BIOMOBJEKTE_REGELN.brandTicks, 'entzündet');
  assert.equal(system.snapshot()[0].brennt, BIOMOBJEKTE_REGELN.brandTicks);
  for (let i = 0; i < BIOMOBJEKTE_REGELN.brandTicks; i += 1) system.update();
  assert.equal(system.snapshot().length, 0, 'verbrannt');
  assert.equal(ereignisse.find(e => e.typ === 'objekt_zerstoert').grund, 'feuer');

  const explosiv = fassSystem('burg', { feuer: true });
  explosiv.system.lege(320, 800, { typ: OBJEKT_TYP.FASS, biomobjekt: 'pulverfass' });
  explosiv.system.update();
  assert.ok(explosiv.ereignisse.find(e => e.typ === 'objekt_brennt'), 'Pulverfass fängt Feuer');
  for (let i = 0; i < BIOMOBJEKTE_REGELN.brandTicks; i += 1) explosiv.system.update();
  assert.equal(explosiv.system.snapshot().length, 0, 'in Flammen aufgegangen');
  const fass = explosiv.ereignisse.find(e => e.typ === 'fass_exploded');
  assert.equal(fass?.biomobjekt, 'pulverfass', 'es explodiert über die Kette');
});
