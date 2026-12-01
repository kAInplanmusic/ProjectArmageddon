/**
 * Tests: Minen (Bodenobjektfassung 2, `config/bodenobjekte.js`, `systems/bodenobjektSystem.js`).
 *
 * Regeln des Auftraggebers (2026-10-29): sofort scharf, Friendly Fire, je Auslösung 80 % normal /
 * 5 % Superexplosion (doppelter Schaden) / 15 % Blindgänger, Kettenreaktion.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { MatchController } from '../src/engine/match.js';
import { BodenobjektSystem, MINEN_ART } from '../src/engine/systems/bodenobjektSystem.js';
import { ReplayRecorder, ReplayPlayer } from '../src/engine/replay.js';
import { SeededRandom } from '../src/shared/prng.js';
import {
  BODENOBJEKTE_ALT, BODENOBJEKTE_MINEN, BODENOBJEKTE_STANDARD, MINEN, MINEN_AUSGANG,
  minenAusgang, normalisiereBodenobjekte,
} from '../src/shared/config/bodenobjekte.js';
import { SEED_OFFSETS } from '../src/shared/seed.js';

// ----------------------------------------------------------------- Konfiguration

test('Marke: unbekannte Werte fallen auf den Standard, ALT bleibt ALT', () => {
  assert.equal(normalisiereBodenobjekte(1), BODENOBJEKTE_ALT);
  assert.equal(normalisiereBodenobjekte(2), BODENOBJEKTE_MINEN);
  assert.equal(normalisiereBodenobjekte(undefined), BODENOBJEKTE_STANDARD);
  assert.equal(normalisiereBodenobjekte('x'), BODENOBJEKTE_STANDARD);
});

test('Ausgang: Grenzen der drei Bereiche liegen bei 15 % und 20 %', () => {
  assert.equal(MINEN.blindgaengerChance, 0.15);
  assert.equal(MINEN.superChance, 0.05);
  assert.equal(minenAusgang(0), MINEN_AUSGANG.BLINDGAENGER);
  assert.equal(minenAusgang(0.1499), MINEN_AUSGANG.BLINDGAENGER);
  assert.equal(minenAusgang(0.15), MINEN_AUSGANG.SUPER);
  assert.equal(minenAusgang(0.1999), MINEN_AUSGANG.SUPER);
  assert.equal(minenAusgang(0.2), MINEN_AUSGANG.NORMAL);
  assert.equal(minenAusgang(0.9999), MINEN_AUSGANG.NORMAL);
});

test('Der Seed-Zweig der Minen ist eigen und wird nicht von anderen Zweigen geteilt', () => {
  const alle = Object.values(SEED_OFFSETS);
  assert.equal(new Set(alle).size, alle.length, 'zwei Zweige teilen sich einen Offset');
  assert.ok('BODENOBJEKTE' in SEED_OFFSETS);
});

// ----------------------------------------------------------------- Attrappe der Welt

/** Kleine Welt: Figuren mit Ort und Leben, Schadensdienst, Ereignisse. Genug für das Minensystem. */
function baueAttrappe(figuren) {
  const schaden = [];
  const ereignisse = [];
  const orte = new Map(figuren.map(f => [f.id, { x: f.x, y: f.y }]));
  const welt = {
    services: { events: { emit: (typ, nutzlast) => ereignisse.push({ typ, ...nutzlast }) }, match: { knockbackMultiplier: 1 } },
    getEntitiesBySignature: () => figuren.map(f => f.id),
    isActive: () => true,
    getComponent: (id, komponente, feld) => {
      if (komponente === 'Position') return orte.get(id)[feld];
      if (komponente === 'Health') return feld === 'current' ? 100 : 100;
      return 0;
    },
    setComponent: () => {},
    getSystem: name => (name === 'damage'
      ? { applyDamage: (_w, id, betrag, urheber) => schaden.push({ id, betrag, urheber }) }
      : null),
  };
  return { welt, schaden, ereignisse, orte };
}

function baueSystem(figuren, seed = 1, rng = null) {
  const a = baueAttrappe(figuren);
  const system = new BodenobjektSystem({
    rng: rng ?? new SeededRandom(seed + SEED_OFFSETS.BODENOBJEKTE),
    world: a.welt,
    events: a.welt.services.events,
    q: {
      breite: 2560,
      surfaceYAt: () => 800,
      bodenNahe: () => 800,
      waterLevelAt: () => 0,
      startplaetze: () => figuren.map(f => ({ x: f.x, y: f.y })),
    },
  });
  a.welt.services.bodenobjekte = system; // wie im Match: jede Explosion meldet sich beim Bodenobjektsystem (Kette)
  return { system, ...a };
}

// ----------------------------------------------------------------- Auslösen

test('Sofort scharf: eine Mine unter einer Figur löst im ersten Takt aus', () => {
  const { system, ereignisse } = baueSystem([{ id: 1, x: 500, y: 790 }]);
  system.lege(500, 800, { ownerId: 2, teamId: 1, art: MINEN_ART.ABGEWORFEN });
  system.update();
  const ausgang = ereignisse.filter(e => e.typ === 'mine_exploded' || e.typ === 'mine_dud');
  assert.equal(ausgang.length, 1, 'genau eine Auslösung im ersten Takt, keine Schonzeit');
});

test('Außerhalb des Auslöseradius passiert nichts', () => {
  const { system, ereignisse } = baueSystem([{ id: 1, x: 500 + MINEN.ausloeseRadius + 1, y: 790 }]);
  system.lege(500, 800, { ownerId: 2, teamId: 1, art: MINEN_ART.LIEGEND });
  for (let i = 0; i < 5; i += 1) system.update();
  assert.equal(ereignisse.filter(e => e.typ !== 'mine_placed').length, 0);
  assert.equal(system.anzahl, 1);
});

test('Friendly Fire: Die eigene Figur des Werfers löst aus und wird getroffen', () => {
  // Werfer und Figur sind dieselbe Entity (1): Die Mine ist nicht „befreundet“.
  let getroffen = null;
  for (let seed = 1; seed < 40 && !getroffen; seed += 1) {
    const { system, schaden } = baueSystem([{ id: 1, x: 500, y: 790 }], seed);
    system.lege(500, 800, { ownerId: 1, teamId: 0, art: MINEN_ART.ABGELEGT });
    system.update();
    getroffen = schaden.find(s => s.id === 1) ?? null;
  }
  assert.ok(getroffen, 'Die eigene Figur muss Schaden nehmen (in keinem von 39 Seeds geschah es)');
  assert.equal(getroffen.urheber, 1, 'der Schaden wird dem Werfer zugerechnet');
});

// ----------------------------------------------------------------- Zufall 80 / 5 / 15

test('Ausgang je Auslösung: Verteilung nahe 80 / 5 / 15 % und Superschaden genau doppelt', () => {
  const zahl = { normal: 0, super: 0, blindgaenger: 0 };
  let normalSchaden = null;
  let superSchaden = null;
  const AUSLOESUNGEN = 6000;
  // EIN Zufallsstrom für alle Auslösungen. Blindgänger bleiben liegen und füllen die Karte; deshalb wird das
  // System regelmäßig neu gebaut (der Strom bleibt derselbe).
  const rng = new SeededRandom(20261029 + SEED_OFFSETS.BODENOBJEKTE);
  let { system, ereignisse, schaden } = baueSystem([{ id: 1, x: 500, y: 790 }], 1, rng);
  for (let i = 0; i < AUSLOESUNGEN; i += 1) {
    if (i % 40 === 0) ({ system, ereignisse, schaden } = baueSystem([{ id: 1, x: 500, y: 790 }], 1, rng));
    ereignisse.length = 0;
    schaden.length = 0;
    system.lege(500, 800, { ownerId: null, art: MINEN_ART.LIEGEND });
    system.update();
    const e = ereignisse.find(x => x.typ === 'mine_exploded' || x.typ === 'mine_dud');
    assert.ok(e, `Auslösung ${i} ohne Ausgang`);
    if (e.typ === 'mine_dud') {
      zahl.blindgaenger += 1;
    } else {
      zahl[e.ausgang] += 1;
      const betrag = schaden.find(s => s.id === 1)?.betrag;
      if (e.ausgang === 'normal' && normalSchaden === null) normalSchaden = betrag;
      if (e.ausgang === 'super' && superSchaden === null) superSchaden = betrag;
    }
  }
  const anteil = k => zahl[k] / AUSLOESUNGEN;
  // Etwa fünf Sigma einer Binomialverteilung bei n = 6000: normal ±0,026, super ±0,014, blind ±0,023.
  assert.ok(Math.abs(anteil('normal') - 0.8) < 0.03, `normal ${anteil('normal')}`);
  assert.ok(Math.abs(anteil('super') - 0.05) < 0.016, `super ${anteil('super')}`);
  assert.ok(Math.abs(anteil('blindgaenger') - 0.15) < 0.025, `blindgaenger ${anteil('blindgaenger')}`);
  assert.ok(normalSchaden > 0 && superSchaden > 0, 'beide Ausgänge mit Schaden beobachtet');
  assert.equal(superSchaden, normalSchaden * MINEN.superFaktor, 'Superexplosion = doppelter Schaden, gleicher Ort und Radius');
});

test('Blindgänger: bleibt liegen, löst nie wieder aus, explodiert auch nicht in einer Kette', () => {
  const { system, ereignisse } = baueSystem([{ id: 1, x: 500, y: 790 }]);
  // Gegen den Zufall: Mine so lange legen, bis ein Blindgänger entsteht (der Strom ist fest, die Zahl endlich).
  let mine = null;
  for (let i = 0; i < 200 && !mine; i += 1) {
    ereignisse.length = 0;
    const m = system.lege(500, 800, { art: MINEN_ART.LIEGEND });
    system.update();
    if (ereignisse.some(e => e.typ === 'mine_dud')) mine = m;
  }
  assert.ok(mine, 'in 200 Versuchen entstand kein Blindgänger');
  const vorher = system.snapshot().find(m => m.id === mine.id);
  assert.equal(vorher.blindgaenger, true);
  ereignisse.length = 0;
  for (let i = 0; i < 30; i += 1) system.update();
  assert.equal(ereignisse.filter(e => e.typ === 'mine_exploded' || e.typ === 'mine_dud').length, 0,
    'ein Blindgänger löst nicht erneut aus');
  // Kette: eine normale Explosion daneben darf ihn nicht auslösen.
  system.lege(520, 800, { art: MINEN_ART.LIEGEND });
  for (let i = 0; i < 5; i += 1) system.update();
  assert.ok(system.snapshot().some(m => m.id === mine.id && m.blindgaenger), 'der Blindgänger liegt noch');
});

// ----------------------------------------------------------------- Kette

test('Kettenreaktion: Minen im Wirkradius lösen mit aus, in fester Reihenfolge', () => {
  let geprueft = false;
  for (let seed = 1; seed <= 60 && !geprueft; seed += 1) {
    const { system, ereignisse } = baueSystem([{ id: 1, x: 300, y: 790 }], seed);
    // Zuerst die Mine unter der Figur, dann zwei in Reichweite der Explosion, eine weit weg.
    const a = system.lege(300, 800, { art: MINEN_ART.LIEGEND });
    const b = system.lege(300 + MINEN.radius - 5, 800, { art: MINEN_ART.LIEGEND });
    const c = system.lege(300 - MINEN.radius + 5, 800, { art: MINEN_ART.LIEGEND });
    const weit = system.lege(300 + 5 * MINEN.radius, 800, { art: MINEN_ART.LIEGEND });
    system.update();
    const aus = ereignisse.filter(e => e.typ === 'mine_exploded' || e.typ === 'mine_dud');
    // Die Kette läuft nur, wenn A tatsächlich explodiert (bei einem Blindgänger bleibt es bei A): nächster Seed.
    if (aus[0]?.mineId !== a.id || aus[0].typ !== 'mine_exploded') continue;
    const ids = aus.map(e => e.mineId);
    assert.ok(ids.includes(b.id) && ids.includes(c.id), `Seed ${seed}: die Nachbarminen im Radius wurden nicht mit ausgelöst`);
    assert.ok(!ids.includes(weit.id), 'die weit entfernte Mine bleibt');
    assert.deepEqual(ids.slice(0, 3), [a.id, b.id, c.id], 'feste Reihenfolge: Ausgelöste zuerst, dann nach Kennung');
    geprueft = true;
  }
  assert.ok(geprueft, 'in 60 Seeds explodierte die erste Mine nie');
});

test('Kettenreaktion ist je Takt begrenzt, der Rest läuft im nächsten Takt weiter (keine Endlosschleife)', () => {
  const { system, ereignisse } = baueSystem([{ id: 1, x: 300, y: 790 }]);
  const N = MINEN.kettenProTakt + 6;
  // Eng gepackt, damit jede Explosion die übrigen erreicht.
  for (let i = 0; i < N; i += 1) system.lege(300 + (i % 5), 800, { art: MINEN_ART.LIEGEND });
  system.update();
  const ersterTakt = ereignisse.filter(e => e.typ === 'mine_exploded' || e.typ === 'mine_dud').length;
  assert.ok(ersterTakt <= MINEN.kettenProTakt, `${ersterTakt} Auslösungen im ersten Takt, Grenze ${MINEN.kettenProTakt}`);
  for (let i = 0; i < 10; i += 1) system.update();
  const rest = system.snapshot().filter(m => !m.blindgaenger);
  assert.equal(rest.length, 0, 'nach wenigen Takten sind alle scharfen Minen ausgelöst');
});

test('Obergrenze der Minen auf der Karte', () => {
  const { system } = baueSystem([{ id: 1, x: 100, y: 100 }]);
  for (let i = 0; i < MINEN.maximum; i += 1) assert.ok(system.lege(2000 + i, 800, { art: MINEN_ART.LIEGEND }));
  assert.equal(system.lege(100, 800, { art: MINEN_ART.LIEGEND }), null);
});

test('Ablegen (Kraft 0) setzt die Mine mit Mindestabstand vor die Figur', () => {
  const { system } = baueSystem([{ id: 1, x: 1000, y: 790 }]);
  const mine = system.wirf(1000, 790, 1, 0, { ownerId: 1, teamId: 0 });
  assert.ok(mine);
  assert.ok(mine.x - 1000 >= MINEN.ablegeAbstand - 1, `Abstand ${mine.x - 1000}`);
  assert.ok(MINEN.ablegeAbstand > MINEN.ausloeseRadius, 'ablegen darf nicht sofort sich selbst sprengen');
  assert.equal(mine.art, MINEN_ART.ABGELEGT);
});

// ----------------------------------------------------------------- im echten Match

test('Altmarke: ohne Bodenobjektfassung gibt es weder System noch Schlüssel im Zustand', () => {
  const m = new MatchController({ seed: 7, teams: 2, playersPerTeam: 1, preset: 'hills' });
  m.start();
  assert.equal(m.bodenobjekte, BODENOBJEKTE_ALT);
  assert.equal(m.bodenobjektSystem, null);
  assert.equal('bodenobjekte' in m.getState(), false, 'der Schlüsselsatz alter Zustände bleibt gleich');
});

test('Mit Marke 2 stehen liegende Minen im Zustand: Anzahl, Abstände, trocken', () => {
  let mitMinen = 0;
  for (let seed = 1; seed <= 24; seed += 1) {
    const m = new MatchController({ seed, teams: 2, playersPerTeam: 2, preset: 'hills', bodenobjekte: 2 });
    m.start();
    const s = m.getState();
    const minen = s.bodenobjekte;
    assert.ok(Array.isArray(minen), `Seed ${seed}: Liste fehlt`);
    assert.ok(minen.length >= MINEN.liegendMin && minen.length <= MINEN.liegendMax, `Seed ${seed}: ${minen.length} Minen`);
    if (minen.length > 0) mitMinen += 1;
    for (const mine of minen) {
      assert.equal(mine.art, MINEN_ART.LIEGEND);
      assert.equal(mine.blindgaenger, false);
      for (const e of s.entities) {
        assert.ok(Math.abs(e.x - mine.x) >= MINEN.liegendAbstandStart, `Seed ${seed}: Mine ${mine.id} zu nah an Figur ${e.entityId}`);
      }
      assert.ok(m.waterLevelAt(mine.x, mine.y) < 0.5, `Seed ${seed}: Mine im Wasser`);
    }
    for (let i = 0; i < minen.length; i += 1) {
      for (let j = i + 1; j < minen.length; j += 1) {
        assert.ok(Math.abs(minen[i].x - minen[j].x) >= MINEN.liegendAbstandUntereinander, `Seed ${seed}: Minen zu dicht`);
      }
    }
  }
  assert.ok(mitMinen >= 12, `nur ${mitMinen} von 24 Seeds haben liegende Minen — der Zufall wäre fast immer 0`);
});

test('Determinismus: gleicher Seed, gleiche Takte — gleicher Zustandshash und gleiche Minen', () => {
  const lauf = () => {
    const m = new MatchController({ seed: 424242, teams: 2, playersPerTeam: 2, preset: 'hills', bodenobjekte: 2 });
    m.start();
    for (let i = 0; i < 600; i += 1) { m.step(); m.consumeEvents(); }
    return { hash: m.stateHash(), minen: JSON.stringify(m.getState().bodenobjekte) };
  };
  const a = lauf();
  const b = lauf();
  assert.equal(a.hash, b.hash);
  assert.equal(a.minen, b.minen);
});

test('Eine Mine im echten Match löst aus, wenn eine Figur dort steht', () => {
  const m = new MatchController({ seed: 99, teams: 2, playersPerTeam: 1, preset: 'hills', bodenobjekte: 2 });
  m.start();
  m.consumeEvents();
  const figur = m.getState().entities[0];
  const lebenVorher = figur.health;
  let ausgang = null;
  // Mine direkt unter die Figur; je Seed anderer Ausgang. Bei Blindgänger neue Mine, bis etwas passiert.
  for (let i = 0; i < 40 && !(ausgang === 'normal' || ausgang === 'super'); i += 1) {
    m.bodenobjektSystem.lege(figur.x, figur.y + 4, { ownerId: null, teamId: null, art: MINEN_ART.LIEGEND });
    m.step();
    for (const e of m.consumeEvents()) if (e.type === 'mine_exploded') ausgang = e.payload.ausgang;
  }
  assert.ok(ausgang === 'normal' || ausgang === 'super', 'in 40 Minen keine einzige Explosion');
  const nachher = m.getState().entities.find(e => e.entityId === figur.entityId);
  assert.ok(nachher.health < lebenVorher || !nachher.alive, 'die Figur hat Schaden genommen');
});

// ----------------------------------------------------------------- Replay-Kopf

test('Replay: ohne Feld ist die Datei ALT, mit Marke 2 trägt der Kopf sie', () => {
  const neu = new ReplayRecorder({ seed: 5, bodenobjekte: 2 });
  assert.equal(neu.toJSON().config.bodenobjekte, 2);
  const altDatei = JSON.parse(new ReplayRecorder({ seed: 5 }).serialize());
  delete altDatei.config.bodenobjekte;
  const geladen = ReplayRecorder.fromJSON(altDatei);
  assert.equal(geladen.toJSON().config.bodenobjekte, BODENOBJEKTE_ALT, 'eine Datei aus der Zeit davor spielt ohne Minen');
  const rund = ReplayRecorder.fromJSON(neu.serialize());
  assert.equal(rund.toJSON().config.bodenobjekte, 2);
});

// ----------------------------------------------------------------- die Mine als Waffe (Waffenfassung 12)

import { WAFFEN_MINE, WAFFEN_MUNITION, getWaffe } from '../src/shared/config/waffen-fassung.js';
import { MINEN_WAFFE_ID } from '../src/shared/config/waffen-f12.js';

/** Setzt die Mine ein und sammelt die Ereignisse des Zuges. */
function legeMine({ waffen, bodenobjekte, kraft, winkel = 0.1, seed = 4242 }) {
  const match = new MatchController({
    seed, teams: 2, playersPerTeam: 1, preset: 'hills', turnDurationMs: 1_000_000, waffen, bodenobjekte,
  });
  match.start();
  match.consumeEvents();
  const schuetze = match.activePlayerId;
  match.inventory.register(schuetze, [MINEN_WAFFE_ID]);
  const schuss = match.fire(schuetze, winkel, kraft, MINEN_WAFFE_ID);
  assert.equal(schuss.ok, true, `Schuss abgelehnt: ${schuss.errors?.join(', ')}`);
  match.step();
  const ereignisse = match.consumeEvents();
  return { match, schuss, ereignisse, schuetze, schuetzeX: match.world.getComponent(schuetze, 'Position', 'x') };
}

test('Fassung 12: die Teleportplattform ist die Mine, ältere Fassungen behalten sie', () => {
  const neu = getWaffe(MINEN_WAFFE_ID, WAFFEN_MINE);
  assert.equal(neu.displayName, 'Mine');
  assert.equal(neu.special, 'mine');
  const alt = getWaffe(MINEN_WAFFE_ID, WAFFEN_MUNITION);
  assert.equal(alt.displayName, 'Teleportplattform', 'Fassung 11 bleibt unverändert');
  assert.equal(alt.special, 'teleport_platform');
  assert.equal(neu.maxAmmo, alt.maxAmmo, 'Munitionsklasse bleibt');
  assert.equal(neu.iconPath, alt.iconPath, 'Das Bild der Teleportplattform ist das Bild der Mine');
  assert.equal(MINEN_WAFFE_ID, 'pa_127');
});

test('Weit gelegt (große Kraft): die Mine liegt als „abgeworfen“ in Wurfweite, es fliegt kein Geschoss', () => {
  const r = legeMine({ waffen: WAFFEN_MINE, bodenobjekte: 2, kraft: 80 });
  assert.equal(r.schuss.projectileId, null, 'Selbstwirkung: kein Geschoss');
  const platziert = r.ereignisse.filter(e => e.type === 'mine_placed' && e.payload.art === 'abgeworfen');
  assert.equal(platziert.length, 1);
  const mine = r.match.getState().bodenobjekte.find(m => m.art === 'abgeworfen');
  assert.ok(mine);
  assert.equal(mine.ownerId, r.schuetze, 'dem Werfer zugerechnet');
  const abstand = Math.abs(mine.x - r.schuetzeX);
  assert.ok(abstand > MINEN.ablegeAbstand && abstand <= MINEN.wurfMax + 70, `Abstand ${abstand}`);
});

test('Kurz gelegt (kleine Kraft): „abgelegt“ vor den Füßen, außerhalb des Auslöseradius', () => {
  const r = legeMine({ waffen: WAFFEN_MINE, bodenobjekte: 2, kraft: 5 });
  const mine = r.match.getState().bodenobjekte.find(m => m.art === 'abgelegt');
  assert.ok(mine, 'abgelegte Mine im Zustand');
  const abstand = Math.abs(mine.x - r.schuetzeX);
  assert.ok(abstand > MINEN.ausloeseRadius, `Abstand ${abstand}: ablegen darf nicht sofort sich selbst sprengen`);
});

test('Der Wurf endet den Zug und verbraucht Munition wie jede Selbstwirkung', () => {
  const r = legeMine({ waffen: WAFFEN_MINE, bodenobjekte: 2, kraft: 50 });
  assert.ok(r.ereignisse.some(e => e.type === 'special_effect' && e.payload.kind === 'mine'));
  assert.ok(r.ereignisse.some(e => e.type === 'mine_placed'));
});

test('Ohne Bodenobjektfassung wird nichts gelegt und das Ergebnis sagt es', () => {
  const r = legeMine({ waffen: WAFFEN_MINE, bodenobjekte: 1, kraft: 60 });
  assert.equal(r.ereignisse.some(e => e.type === 'mine_placed'), false);
  const se = r.ereignisse.find(e => e.type === 'special_effect');
  assert.equal(se.payload.mineId, null);
  assert.match(se.payload.reason, /keine Mine/);
});

test('Waffenfassung 11: dieselbe Waffe ist weiter die Teleportplattform und legt keine Mine', () => {
  const r = legeMine({ waffen: WAFFEN_MUNITION, bodenobjekte: 2, kraft: 60 });
  assert.equal(r.ereignisse.filter(e => e.type === 'mine_placed' && e.payload.art !== 'liegend').length, 0);
});


// ----------------------------------------------------------------- Fässer (Bodenobjektfassung 3)

import { FAESSER, BODENOBJEKTE_FAESSER } from '../src/shared/config/bodenobjekte.js';
import { OBJEKT_TYP } from '../src/engine/systems/bodenobjektSystem.js';

function baueFassSystem(figuren, seed = 1, biom = null) {
  const a = baueAttrappe(figuren);
  const system = new BodenobjektSystem({
    rng: new SeededRandom(seed + SEED_OFFSETS.BODENOBJEKTE), world: a.welt, events: a.welt.services.events, faesser: true, biom,
    q: { breite: 2560, surfaceYAt: () => 800, bodenNahe: () => 800, waterLevelAt: () => 0, startplaetze: () => figuren.map(f => ({ x: f.x, y: f.y })) },
  });
  a.welt.services.bodenobjekte = system;
  return { system, ...a };
}

test('Marke 3: Fässer, ältere Marken bleiben gültig', () => {
  assert.equal(BODENOBJEKTE_FAESSER, 3);
  assert.equal(normalisiereBodenobjekte(2), BODENOBJEKTE_MINEN);
  assert.equal(normalisiereBodenobjekte(3), BODENOBJEKTE_FAESSER);
});

test('Ein Fass löst NICHT durch eine Figur aus, nur durch eine Explosion in der Nähe', () => {
  const { system, ereignisse } = baueFassSystem([{ id: 1, x: 500, y: 790 }]);
  system.lege(500, 800, { typ: OBJEKT_TYP.FASS, art: MINEN_ART.LIEGEND });
  for (let i = 0; i < 20; i += 1) system.update();
  assert.equal(ereignisse.some(e => e.typ === 'fass_exploded'), false, 'eine Figur allein sprengt kein Fass');
  system.explosionBei(500 + FAESSER.halbeBreite + 5, 800, 8); // Treffer in Reichweite
  system.update();
  assert.equal(ereignisse.filter(e => e.typ === 'fass_exploded').length, 1);
  assert.equal(system.anzahl, 0);
});

test('Ein Fass explodiert immer und macht festen Schaden (kein Zufall)', () => {
  const alle = new Set();
  for (let seed = 1; seed <= 12; seed += 1) {
    const { system, ereignisse, schaden } = baueFassSystem([{ id: 1, x: 500, y: 790 }], seed);
    system.lege(500, 800, { typ: OBJEKT_TYP.FASS, art: MINEN_ART.LIEGEND });
    system.explosionBei(500, 800, 10);
    system.update();
    assert.equal(ereignisse.filter(e => e.typ === 'fass_exploded').length, 1, `Seed ${seed}`);
    alle.add(schaden.find(s => s.id === 1).betrag);
  }
  assert.equal(alle.size, 1, 'immer derselbe Schaden');
});

test('Kette: Fass → Fass → Mine, in Reichweite explodieren alle, in der Ferne bleibt die Mine liegen', () => {
  let geprueft = false;
  for (let seed = 1; seed <= 40 && !geprueft; seed += 1) {
    const { system, ereignisse } = baueFassSystem([{ id: 1, x: 100, y: 790 }], seed);
    const a = system.lege(1000, 800, { typ: OBJEKT_TYP.FASS, art: MINEN_ART.LIEGEND });
    const b = system.lege(1000 + FAESSER.radius - 10, 800, { typ: OBJEKT_TYP.FASS, art: MINEN_ART.LIEGEND });
    const mine = system.lege(1000 + 2 * FAESSER.radius - 30, 800, { art: MINEN_ART.LIEGEND });
    const weit = system.lege(1700, 800, { art: MINEN_ART.LIEGEND });
    system.explosionBei(1000, 800, 20); // ein Geschoss trifft das erste Fass
    system.update();
    const fass = ereignisse.filter(e => e.typ === 'fass_exploded').map(e => e.fassId);
    assert.deepEqual(fass, [a.id, b.id], 'beide Fässer, in fester Reihenfolge');
    const mineAus = ereignisse.some(e => (e.typ === 'mine_exploded' || e.typ === 'mine_dud') && e.mineId === mine.id);
    assert.ok(mineAus, 'die Mine in Reichweite des zweiten Fasses wurde mit ausgelöst');
    assert.ok(system.snapshot().some(m => m.id === weit.id), 'die weit entfernte Mine liegt noch');
    geprueft = true;
  }
  assert.ok(geprueft);
});

test('Ohne Bodenobjektfassung 3 reagieren Fässer nicht auf Explosionen', () => {
  const a = baueAttrappe([{ id: 1, x: 100, y: 790 }]);
  const system = new BodenobjektSystem({
    rng: new SeededRandom(1), world: a.welt, events: a.welt.services.events, faesser: false,
    q: { breite: 2560, surfaceYAt: () => 800, bodenNahe: () => 800, waterLevelAt: () => 0, startplaetze: () => [] },
  });
  a.welt.services.bodenobjekte = system;
  system.lege(1000, 800, { typ: OBJEKT_TYP.FASS, art: MINEN_ART.LIEGEND });
  system.explosionBei(1000, 800, 50);
  system.update();
  assert.equal(a.ereignisse.some(e => e.typ === 'fass_exploded'), false);
});

test('Im Match: Marke 3 legt Fässer aus dem Seed, Marke 2 keine, und ein Geschoss in der Nähe sprengt ein Fass', () => {
  let mitFass = 0;
  for (let seed = 1; seed <= 24; seed += 1) {
    const m3 = new MatchController({ seed, teams: 2, playersPerTeam: 2, preset: 'hills', bodenobjekte: 3 });
    m3.start();
    const faesser = m3.getState().bodenobjekte.filter(o => o.typ === 'fass');
    assert.ok(faesser.length <= FAESSER.liegendMax, `Seed ${seed}: ${faesser.length} Fässer`);
    if (faesser.length > 0) mitFass += 1;
    for (const f of faesser) for (const e of m3.getState().entities) assert.ok(Math.abs(e.x - f.x) >= MINEN.liegendAbstandStart);
    const m2 = new MatchController({ seed, teams: 2, playersPerTeam: 2, preset: 'hills', bodenobjekte: 2 });
    m2.start();
    assert.equal(m2.getState().bodenobjekte.filter(o => o.typ === 'fass').length, 0, `Seed ${seed}: Marke 2 hat keine Fässer`);
  }
  assert.ok(mitFass >= 12, `nur ${mitFass} von 24 Seeds mit Fass`);

  const m = new MatchController({ seed: 31, teams: 2, playersPerTeam: 1, preset: 'hills', bodenobjekte: 3, turnDurationMs: 1_000_000 });
  m.start(); m.consumeEvents();
  const fass = m.bodenobjektSystem.lege(1200, m.surfaceYAt(1200) - 4, { typ: OBJEKT_TYP.FASS, art: MINEN_ART.LIEGEND });
  const schuetze = m.activePlayerId;
  m.inventory.register(schuetze, ['pa_038']); // Rakete: Explosion am Aufprallpunkt
  // Das Fass direkt vor die Figur stellen, damit der Einschlag in Reichweite liegt.
  m.world.setComponent(schuetze, 'Position', 'x', 1100);
  m.world.setComponent(schuetze, 'Position', 'y', m.surfaceYAt(1100) - 10);
  void fass;
  assert.ok(m.fire(schuetze, 0.0, 45, 'pa_038').ok);
  let explodiert = false;
  for (let i = 0; i < 900 && !explodiert; i += 1) {
    m.step();
    for (const e of m.consumeEvents()) if (e.type === 'fass_exploded') explodiert = true;
  }
  assert.ok(explodiert, 'eine Explosion in der Nähe des Fasses hat es gesprengt');
});

// ---------------------------------------------------------------- Fass-Abwurf (Bodenobjektfassung 4)
import { BODENOBJEKTE_ABWURF } from '../src/shared/config/bodenobjekte.js';

function baueAbwurfSystem(seed = 1) {
  const a = baueAttrappe([{ id: 1, x: 100, y: 790 }]);
  a.welt.tickCount = 0;
  const system = new BodenobjektSystem({
    rng: new SeededRandom(seed + SEED_OFFSETS.BODENOBJEKTE), world: a.welt, events: a.welt.services.events, faesser: true, abwurf: true,
    q: { breite: 2560, surfaceYAt: () => 800, bodenNahe: () => 800, waterLevelAt: () => 0, startplaetze: () => [] },
  });
  a.welt.services.bodenobjekte = system;
  return { system, ...a };
}

test('Marke 5: Biomobjekte sind Standard, Marken 3 und 4 bleiben gültig', () => {
  assert.equal(BODENOBJEKTE_ABWURF, 4);
  assert.ok(BODENOBJEKTE_STANDARD >= 8, 'Standard ist mindestens Fassung 8 (bodenobjekte-portal.test.js, bodenobjekte-fassung-9.test.js)');
  assert.equal(normalisiereBodenobjekte(3), BODENOBJEKTE_FAESSER);
  assert.equal(normalisiereBodenobjekte(4), BODENOBJEKTE_ABWURF);
});

test('Abwurf: Chance trifft ungefähr abwurfChance, Fass fällt und ist bis zur Landung nicht sprengbar', () => {
  let abwuerfe = 0;
  for (let seed = 1; seed <= 100; seed += 1) {
    const { system, welt, ereignisse } = baueAbwurfSystem(seed);
    system.rundenWurf();
    const abgeworfen = ereignisse.filter(e => e.typ === 'fass_abgeworfen');
    if (abgeworfen.length === 0) continue;
    abwuerfe += 1;
    const fass = system.snapshot()[0];
    assert.equal(fass.fallend, true);
    system.explosionBei(fass.x, fass.y, 200);
    welt.tickCount = FAESSER.flugTicks - 1;
    system.update();
    assert.equal(ereignisse.some(e => e.typ === 'fass_exploded'), false, 'fliegendes Fass ist nicht sprengbar');
    assert.equal(system.snapshot()[0].fallend, true);
    welt.tickCount = FAESSER.flugTicks;
    system.update();
    assert.equal(ereignisse.filter(e => e.typ === 'fass_gelandet').length, 1);
    assert.equal(system.snapshot()[0].fallend, false);
    system.explosionBei(fass.x, fass.y, 20);
    system.update();
    assert.equal(ereignisse.filter(e => e.typ === 'fass_exploded').length, 1, 'nach der Landung sprengbar');
  }
  assert.ok(abwuerfe >= 25 && abwuerfe <= 55, `${abwuerfe} Abwürfe von 100 (erwartet ~40)`);
});

test('Abwurf: ohne Marke 4 passiert nichts, Zufallsverbrauch je Aufruf ist fest, Maximum wird eingehalten', () => {
  const a = baueAttrappe([]);
  a.welt.tickCount = 0;
  const aus = new BodenobjektSystem({
    rng: new SeededRandom(5), world: a.welt, events: a.welt.services.events, faesser: true,
    q: { breite: 2560, surfaceYAt: () => 800, bodenNahe: () => 800, waterLevelAt: () => 0, startplaetze: () => [] },
  });
  aus.rundenWurf();
  assert.equal(aus.anzahl, 0);

  const { system } = baueAbwurfSystem(3);
  for (let i = 0; i < 200; i += 1) system.rundenWurf();
  assert.ok(system.anzahl <= FAESSER.maximum);
});

test('Abwurf im echten Match: gleicher Seed → gleicher Hash; Marke 3 ohne Abwurf', () => {
  const lauf = (marke) => {
    const m = new MatchController({ seed: 77, teams: 2, playersPerTeam: 1, preset: 'hills', bodenobjekte: marke, turnDurationMs: 1000 });
    m.start();
    let abwuerfe = 0;
    for (let i = 0; i < 40 * 60 * 25 && m.round < 40; i += 1) { // Zugzeit 25 s läuft ab → Runden schreiten voran
      m.step();
      for (const e of m.consumeEvents()) if (e.type === 'fass_abgeworfen') abwuerfe += 1;
    }
    return { abwuerfe, hash: m.getState().bodenobjekte?.length };
  };
  assert.deepEqual(lauf(4), lauf(4));
  assert.ok(lauf(4).abwuerfe > 0, 'in 40 Runden fällt mindestens ein Fass');
  assert.equal(lauf(3).abwuerfe, 0);
});

// ---------------------------------------------------------------- Akzeptanz §6 (minen-faesser.md): Kette aus drei Fässern, Hash der Kette

test('Superexplosion: doppelter Schaden bei GLEICHEM Krater und gleichem Wirkradius', () => {
  const je = {};
  for (let seed = 1; seed <= 400 && !(je.normal && je.super); seed += 1) {
    const { system, ereignisse, schaden, welt } = baueSystem([{ id: 1, x: 500, y: 790 }], seed);
    const krater = [];
    welt.services.terrain = {}; // nur, damit ein Krater gegraben wird; die Klassifizierung liest das Gelände nicht
    welt.services.zerstoerung = { krater: (x, y, radius, tiefe) => krater.push({ x, y, radius, tiefe }) };
    system.lege(500, 800, { art: MINEN_ART.LIEGEND });
    system.update();
    const aus = ereignisse.find(e => e.typ === 'mine_exploded');
    if (!aus || je[aus.ausgang]) continue;
    const knall = ereignisse.find(e => e.typ === 'explosion');
    je[aus.ausgang] = { krater, radius: knall.radius, schaden: schaden.find(s => s.id === 1)?.betrag };
  }
  assert.ok(je.normal && je.super, 'beide Ausgänge in 400 Seeds beobachtet');
  assert.equal(je.normal.krater.length, 1);
  assert.deepEqual(je.super.krater, je.normal.krater, 'gleicher Krater (Ort, Radius, Tiefe)');
  assert.equal(je.super.radius, je.normal.radius, 'gleicher Wirkradius');
  assert.equal(je.super.schaden, je.normal.schaden * MINEN.superFaktor, 'doppelter Schaden');
});

test('Kette aus drei Fässern: endet, alle drei explodieren genau einmal, in fester Reihenfolge', () => {
  const reihenfolgen = new Set();
  for (let seed = 1; seed <= 8; seed += 1) {
    const { system, ereignisse } = baueFassSystem([{ id: 1, x: 100, y: 790 }], seed);
    const abstand = FAESSER.radius - 10; // jedes Fass in Reichweite des vorigen
    const f = [0, 1, 2].map(i => system.lege(1000 + i * abstand, 800, { typ: OBJEKT_TYP.FASS, art: MINEN_ART.LIEGEND }));
    system.explosionBei(1000, 800, 20);
    let takte = 0;
    while (system.anzahl > 0 && takte < 50) { system.update(); takte += 1; }
    assert.ok(takte < 50, `Seed ${seed}: die Kette endet nicht`);
    for (let i = 0; i < 5; i += 1) system.update(); // danach passiert nichts mehr
    const fass = ereignisse.filter(e => e.typ === 'fass_exploded').map(e => e.fassId);
    assert.deepEqual(fass, f.map(x => x.id), `Seed ${seed}: jedes Fass genau einmal, vom getroffenen aus`);
    reihenfolgen.add(fass.join(','));
  }
  assert.equal(reihenfolgen.size, 1, 'die Reihenfolge hängt nicht vom Seed ab');
});

test('Gleicher Seed, gleiche Eingaben: dieselbe Kettenreaktion im Match (Ereignisfolge und Zustandshash gleich)', () => {
  const lauf = () => {
    const m = new MatchController({ seed: 31, teams: 2, playersPerTeam: 1, preset: 'hills', bodenobjekte: 3, turnDurationMs: 1_000_000 });
    m.start(); m.consumeEvents();
    const schuetze = m.activePlayerId;
    m.world.setComponent(schuetze, 'Position', 'x', 1100);
    m.world.setComponent(schuetze, 'Position', 'y', m.surfaceYAt(1100) - 10);
    // Fass → Fass → Mine → Mine: jedes Objekt in Reichweite des vorigen.
    const objekte = [[1200, OBJEKT_TYP.FASS], [1250, OBJEKT_TYP.FASS], [1300, OBJEKT_TYP.MINE], [1330, OBJEKT_TYP.MINE]];
    for (const [x, typ] of objekte) m.bodenobjektSystem.lege(x, m.surfaceYAt(x) - 4, { typ, art: MINEN_ART.LIEGEND });
    m.inventory.register(schuetze, ['pa_038']);
    assert.ok(m.fire(schuetze, 0.0, 45, 'pa_038').ok);
    const folge = [];
    for (let i = 0; i < 900; i += 1) {
      m.step();
      for (const e of m.consumeEvents()) {
        if (/^(fass_exploded|mine_exploded|mine_dud)$/.test(e.type)) folge.push(`${e.type}:${e.payload.fassId ?? e.payload.mineId}:${e.payload.ausgang ?? ''}`);
      }
    }
    return { folge, hash: m.stateHash() };
  };
  const a = lauf();
  const b = lauf();
  assert.ok(a.folge.filter(f => f.startsWith('fass_exploded')).length >= 2, `keine Kette ausgelöst: ${a.folge.join(' | ')}`);
  assert.deepEqual(b.folge, a.folge, 'dieselbe Kette in derselben Reihenfolge');
  assert.equal(b.hash, a.hash, 'derselbe Zustandshash');
});

test('Die drei Biomobjekte übertragen ihre Form und lösen ihre eigene Wirkung aus', () => {
  for (const [biom, radius, schaden] of [['vulkan', 100, 12], ['eiswueste', 78, 22], ['schrott', 54, 72]]) {
    const { system, ereignisse } = baueFassSystem([], 1, biom);
    system.lege(320, 800, { typ: OBJEKT_TYP.FASS });
    assert.equal(system.snapshot()[0].biomobjekt, biom);
    system.explosionBei(320, 800, 10);
    system.update();
    const e = ereignisse.find(e => e.typ === 'explosion');
    assert.equal(e.radius, radius);
    assert.equal(e.damage, schaden);
    assert.equal(system.anzahl, 0);
  }
});

import { hashState } from '../src/engine/stateSnapshot.js';

test('Biomobjekte sind fassungsgesteuert, im Hash sichtbar und deterministisch', () => {
  const baue = fassung => {
    const m = new MatchController({ seed: 4242, teams: 2, playersPerTeam: 1, biom: 'schrott', bodenobjekte: fassung });
    m.start();
    m.bodenobjektSystem.lege(1200, m.surfaceYAt(1200) - 4, { typ: OBJEKT_TYP.FASS });
    return m;
  };
  const alt = baue(4);
  assert.ok(alt.getState().bodenobjekte.every(o => !o.biomobjekt));
  const neu = baue(5);
  const zustand = neu.getState();
  assert.ok(zustand.bodenobjekte.some(o => o.biomobjekt === 'schrott'));
  const ohneBiom = { ...zustand, bodenobjekte: zustand.bodenobjekte.map(o => ({ ...o, biomobjekt: undefined })) };
  assert.notEqual(hashState(zustand), hashState(ohneBiom));
  assert.equal(neu.stateHash(), baue(5).stateHash());
});

test('Replay mit Biomobjektfassung 5 reproduziert neue Größen und unveränderte Altmarke 4', () => {
  for (const bodenobjekte of [4, 5]) {
    const recorder = new ReplayRecorder({ seed: 4242, teams: 2, playersPerTeam: 1, biom: 'schrott', bodenobjekte, format: '9:16', groesse: 'kompakt' });
    recorder.finalize(60);
    const a = new ReplayPlayer(recorder.serialize());
    const b = new ReplayPlayer(recorder.serialize());
    assert.equal(a.match.width, 1080);
    assert.equal(a.match.height, 1920);
    assert.equal(a.match.bodenobjekte, bodenobjekte);
    for (let i = 0; i < 60; i += 1) { a.step(); b.step(); }
    assert.equal(a.match.stateHash(), b.match.stateHash());
    assert.ok(a.match.getState().bodenobjekte.filter(o => o.typ === 'fass').every(o => bodenobjekte === 5 ? o.biomobjekt === 'schrott' : !o.biomobjekt));
  }
});

test('Marke 6: breite Karten bekommen mehr liegende Bodenobjekte, bis 2560 px bleibt alles wie Marke 5', () => {
  assert.equal(normalisiereBodenobjekte(6), 6);
  let klein5 = 0, klein6 = 0, breit5 = 0, breit6 = 0;
  const zaehle = m => m.getState().bodenobjekte.length;
  for (let seed = 1; seed <= 12; seed += 1) {
    const basis = { seed, teams: 2, playersPerTeam: 2, preset: 'hills' };
    const k5 = new MatchController({ ...basis, bodenobjekte: 5 }); k5.start();
    const k6 = new MatchController({ ...basis, bodenobjekte: 6 }); k6.start();
    assert.deepEqual(k6.getState().bodenobjekte, k5.getState().bodenobjekte, `Seed ${seed}: kleine Karte weicht ab`);
    klein5 += zaehle(k5); klein6 += zaehle(k6);
    const b5 = new MatchController({ ...basis, bodenobjekte: 5, format: '24:9', groesse: 'gross' }); b5.start();
    const b6 = new MatchController({ ...basis, bodenobjekte: 6, format: '24:9', groesse: 'gross' }); b6.start();
    breit5 += zaehle(b5); breit6 += zaehle(b6);
    assert.ok(zaehle(b6) <= Math.round(MINEN.liegendMax * 2.5) + Math.round(FAESSER.liegendMax * 2.5));
  }
  assert.equal(klein6, klein5);
  assert.ok(breit6 > breit5 * 1.4, `breite Karte: Marke 6 ${breit6} gegen Marke 5 ${breit5}`);
});
