/**
 * Ereignisfassung 15+18 (TODO 2.13c): Der Tsunami-Stau sinkt nach 2 Zügen von selbst,
 * und Fässer und Minen in Reichweite werden mit der Welle geworfen.
 *
 * Geprüft wird:
 *   1. Nach dem Tsunami steht mehr Wasser in der Karte; Runde später steht es noch
 *      (die Zellen lagen über dem Wasser); zwei Züge nach dem Ereignis ist es
 *      wieder auf dem alten Stand (versickert). Ohne Schwellen-Unabhängigkeit
 *      (Prüfung vor `abRunde`/`chance`) würde die forcierte Zeichnung den Stau
 *      in der nächsten Runde sofort neu aufürmen — deshalb `chance` nach dem
 *      ersten Mal auf 0.
 *   2. Fässer und Minen in `tsunamiReichweite` einer Wasserstelle wandern
 *      `tsunamiObjektMin`–`tsunamiObjektMax` px in Wellenrichtung (Meldung
 *      `objekt_bewegt`, Anzahl in der Ereignismeldung); Druckplatten und weiter
 *      entfernte Objekte bleiben stehen.
 *   3. Zwei Läufe mit demselben Seed: dieselben Wege, dasselbe Sinken.
 *
 * Die Wellenstärke (`tsunamiObjektMin/Max`) steht in `config/ereignisse.js`.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MatchController } from '../src/engine/match.js';
import { EREIGNISSE, EREIGNISSE_HURRIKAN, EREIGNISSE_TSUNAMI, normalisiereEreignisse } from '../src/shared/config/ereignisse.js';
import { MENUE_FASSUNGEN } from '../src/shared/config/menueStart.js';
import { WET_LEVEL } from '../src/shared/config/water.js';

/** Geflutete Partie mit erzwungenem Tsunami; `cfg` bleibt erreichbar (chance abschaltbar). */
function welt() {
  // MENUE_FASSUNGEN liefert Bodenobjektfassung 13 — nur dann gibt es Fässer und Minen.
  const m = new MatchController({ ...MENUE_FASSUNGEN, seed: 3, teams: 2, playersPerTeam: 2, preset: 'flooded', kartentyp: 'autonom', ereignisse: EREIGNISSE_HURRIKAN });
  m.start();
  m.consumeEvents();
  if (!m.bodenobjektSystem) throw new Error('kein Bodenobjektsystem');
  const cfg = { ...EREIGNISSE, abRunde: 1, chance: 1, gewichte15: { tsunami: 1 } };
  const sys = new (m.ereignisSystem.constructor)(m, { next: () => 0.1 }, cfg, EREIGNISSE_TSUNAMI);
  return { m, sys, cfg };
}

/** Wasserstellen wie `ereignisSystem#wasserstellen` (Raster 24 px). */
function wasserstellen(m) {
  const stellen = [];
  for (let x = 24; x < m.width - 24; x += 24) {
    const boden = m.surfaceYAt(x);
    if (!Number.isFinite(boden) || m.waterLevelAt(x, boden - 2) < WET_LEVEL) continue;
    let y = boden - 2;
    while (y > 4 && m.waterLevelAt(x, y - 2) >= WET_LEVEL) y -= 2;
    stellen.push({ x, y });
  }
  return stellen;
}

const objekte = m => m.bodenobjektSystem.snapshot();
const ereignis = (m, art) => m.consumeEvents().filter(e => e.type === 'ereignis').map(e => e.payload).find(p => p.art === art);

test('Fassung 15 kennt den Tsunami, die Welle wirft Fässer und Minen (Werte in der Config)', () => {
  assert.ok(EREIGNISSE.tsunamiObjektMin > 0 && EREIGNISSE.tsunamiObjektMax >= EREIGNISSE.tsunamiObjektMin);
  assert.equal(normalisiereEreignisse(EREIGNISSE_HURRIKAN), EREIGNISSE_HURRIKAN);
});

test('Der Stau sinkt zwei Züge nach dem Tsunami von selbst; Fässer und Minen fliegen mit', () => {
  const { m, sys, cfg } = welt();
  const vorher = m.water.totalVolume();
  const kistenVorher = new Map(objekte(m).map(o => [o.id, o.x]));
  const stellen = wasserstellen(m);
  assert.ok(stellen.length >= EREIGNISSE.tsunamiMinStellen, 'flooded hat Wasserstellen');

  assert.equal(sys.rundenbeginn(3), 'tsunami');
  const e = ereignis(m, 'tsunami');
  assert.ok(e, 'Tsunami-Meldung');
  assert.ok(e.objekte >= 1, `Objekte mitgeschwemmt (${e.objekte})`);
  const gestiegen = m.water.totalVolume();
  assert.ok(gestiegen > vorher, 'das Wasser steigt');

  // Wege: nur Fässer und Minen in Reichweite, Strecke aus der Config, Richtung wie die Welle.
  const nachher = new Map(objekte(m).map(o => [o.id, o.x]));
  const bewegt = [...nachher].filter(([id, x]) => x !== kistenVorher.get(id));
  assert.ok(bewegt.length >= 1, 'mindestens ein Objekt ist mitgeschwemmt');
  assert.equal(bewegt.length, e.objekte, 'die Meldung zählt die Wege');
  const streckeMin = EREIGNISSE.tsunamiObjektMin;
  const streckeMax = EREIGNISSE.tsunamiObjektMax;
  const typen = new Map(objekte(m).map(o => [o.id, o.typ]));
  for (const [id, x] of bewegt) {
    const dx = x - kistenVorher.get(id);
    assert.ok(Math.abs(dx) >= streckeMin && Math.abs(dx) <= streckeMax, `${typen.get(id)}: ${dx} px zwischen ${streckeMin} und ${streckeMax}`);
    assert.ok(Math.sign(dx) === e.richtung, 'in Wellenrichtung');
    assert.ok(typen.get(id) === 'fass' || typen.get(id) === 'mine', 'nur Fässer und Minen');
  }
  // Druckplatten und weiter entfernte Objekte bleiben stehen.
  for (const o of objekte(m)) {
    if (o.typ === 'platte') assert.equal(o.x, kistenVorher.get(o.id), 'Platten bleiben');
    if ((o.typ === 'fass' || o.typ === 'mine') && !stellen.some(st => Math.abs(st.x - kistenVorher.get(o.id)) <= EREIGNISSE.tsunamiReichweite)) {
      assert.equal(o.x, kistenVorher.get(o.id), 'Objekte außerhalb der Reichweite bleiben');
    }
  }

  // Kein weiterer Zwang: dieselbe Zeichnung würde den Stau in Runde 4 neu aufürmen.
  cfg.chance = 0;
  assert.equal(sys.rundenbeginn(4), null);
  assert.ok(m.water.totalVolume() > vorher, 'nach 1 Zug steht der Stau noch');
  assert.equal(sys.rundenbeginn(5), null);
  const gesunken = m.water.totalVolume();
  assert.ok(Math.abs(gesunken - vorher) < 1e-6, `nach 2 Zügen ist es versickert (${vorher} → ${gestiegen} → ${gesunken})`);
});

test('Zwei Läufe mit demselben Seed: dieselben Wege, dasselbe Sinken', () => {
  const lauf = () => {
    const { m, sys, cfg } = welt();
    const vorher = m.water.totalVolume();
    const x0 = new Map(objekte(m).map(o => [o.id, o.x]));
    assert.equal(sys.rundenbeginn(3), 'tsunami');
    const e = ereignis(m, 'tsunami');
    const wege = [...objekte(m)].filter(o => o.x !== x0.get(o.id)).map(o => [o.id, o.x - x0.get(o.id)]).sort((a, b) => a[0] - b[0]);
    cfg.chance = 0;
    sys.rundenbeginn(4);
    sys.rundenbeginn(5);
    return { e: { richtung: e.richtung, objekte: e.objekte, stellen: e.stellen }, wege, vol: m.water.totalVolume() - vorher };
  };
  const a = lauf();
  const b = lauf();
  assert.deepEqual(a.wege, b.wege, 'dieselben Objektwege');
  assert.deepEqual(a.e, b.e, 'dieselbe Meldung');
  assert.ok(Math.abs(a.vol) < 1e-6 && Math.abs(b.vol) < 1e-6, 'in beiden Läufen versickert');
});
