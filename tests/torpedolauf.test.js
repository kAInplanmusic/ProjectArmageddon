/*
 * 2.13j (TODO Zeile 355): Sichtbarer Torpedolauf.
 *
 * Vorher: Das U-Boot-Event löste Einschlag und Knall SOFORT am Ziel aus — der
 * Torpedo war nie zu sehen, nur die Explosion. Jetzt:
 *
 *   1. `erzeugeStrahl` kennt wählbare Lebensdauer (life/decay) — die Bahn
 *      muss über mehrere Bilder wandern können, statt nach 7 Bildern zu
 *      verschwinden.
 *   2. Die Strahlart `torpedo` zeichnet einen Kopf, der vom Abschuss zum Ziel
 *      wandert, mit dahinterliegender Spur; bei reduzierter Bewegung steht die
 *      Bahn fertig da.
 *   3. Das Ereignis `uboot`/`torpedo` spawn die Bahn und verschiebt den
 *      Einschlag (Bildfolge + Sound) auf den Ankunftszeitpunkt — der Knall
 *      kommt NIEHER zuvor. Die Explosion an der Oberfläche (anderer Ausgang)
 *      schlägt weiter sofort ein.
 *
 * Alles clientseitig: Der Schaden passiert engine-seitig beim Event (wie
 * schon), nur die DARSTELLUNG hinkt der Wirkung jetzt sichtbar hinterher —
 * genau wie bei den Meteor-Strahlen, nur mit Ankunft.
 */
import assert from 'node:assert/strict';
import test, { mock } from 'node:test';

import { erzeugeStrahl, schreiteEffekteFort } from '../src/client/effects.js';
import { zeichneStrahl } from '../src/client/waffenOptikZeichnen.js';
import { EREIGNIS_WIRKUNGEN } from '../src/client/ereignisse.js';
import Renderer from '../src/client/renderer.js';

/** Aufzeichnender Canvas-Ersatz (Muster aus `waffen-optik.test.js`). */
function attrappe() {
  const aufrufe = [];
  const ctx = new Proxy({ aufrufe }, {
    get(ziel, name) {
      if (name in ziel) return ziel[name];
      if (name === 'createLinearGradient' || name === 'createRadialGradient') return () => ({ addColorStop() {} });
      return (...a) => { aufrufe.push([name, ...a]); };
    },
    set(ziel, name, wert) { ziel[name] = wert; if (typeof wert !== 'object') aufrufe.push(['=', name, wert]); return true; },
  });
  return ctx;
}

/** Letzte `arc`-Position einer Zeichnung — der Torpedokopf. */
function kopfPosition(aufrufe) {
  const arcs = aufrufe.filter(a => a[0] === 'arc');
  assert.ok(arcs.length > 0, 'der Kopf wird als Kreis gezeichnet');
  const letzter = arcs[arcs.length - 1];
  return { x: letzter[1], y: letzter[2] };
}

test('2.13j: erzeugeStrahl trägt wählbare Lebensdauer, ohne die Alten zu ändern', () => {
  const alt = erzeugeStrahl(0, 0, 10, 10);
  assert.equal(alt.life, 1, 'Vorgabe bleibt life 1');
  assert.equal(alt.decay, 0.14, 'Vorgabe bleibt decay 0.14');
  const langsam = erzeugeStrahl(0, 0, 400, 0, { art: 'torpedo', decay: 1 / 38 });
  assert.equal(langsam.art, 'torpedo');
  assert.equal(langsam.life, 1);
  assert.ok(Math.abs(langsam.decay - 1 / 38) < 1e-9, 'Decay für die Reisedauer');
  // 38 Bilder à 1/38: nach dem Durchlaufen ist der Effekt abgelaufen.
  let e = langsam;
  for (let i = 0; i < 37; i += 1) e = schreiteEffekteFort([e])[0];
  assert.ok(e, 'nach 37 Bildern lebt die Bahn noch');
  let bilder = 0;
  while (e && bilder < 45) { e = schreiteEffekteFort([e])[0]; bilder += 1; }
  assert.ok(bilder <= 4, `sie hält noch ~38 Bilder, nicht ${37 + bilder} (Float-Toleranz)`);
});

test('2.13j: addBeam reicht art und decay durch (Renderer-Budget erlaubt keine neuen Zeilen)', () => {
  const fake = { effects: [], waffe: () => null };
  Renderer.prototype.addBeam.call(fake, 0, 0, 400, 0, { art: 'torpedo', decay: 1 / 38 });
  assert.equal(fake.effects.length, 1);
  assert.equal(fake.effects[0].art, 'torpedo', 'eigene Art schlägt die Waffenfamilie');
  assert.ok(Math.abs(fake.effects[0].decay - 1 / 38) < 1e-9);
  // Ohne art weiterhin die Familienoptik der Waffe (Alter Vertrag).
  Renderer.prototype.addBeam.call(fake, 0, 0, 10, 10, {});
  assert.notEqual(fake.effects[1].art, 'torpedo', 'ohne art gilt die Waffenfamilie');
});

test('2.13j: der Torpedokopf wandert vom Abschuss zum Ziel', () => {
  const basis = { fromX: 0, fromY: 0, toX: 400, toY: 0, hit: false, color: '#ffe066', art: 'torpedo' };
  const start = kopfPosition((() => { const c = attrappe(); zeichneStrahl(c, { ...basis, life: 1 }, false); return c.aufrufe; })());
  const mitte = kopfPosition((() => { const c = attrappe(); zeichneStrahl(c, { ...basis, life: 0.5 }, false); return c.aufrufe; })());
  const ende = kopfPosition((() => { const c = attrappe(); zeichneStrahl(c, { ...basis, life: 0.08 }, false); return c.aufrufe; })());
  assert.ok(Math.abs(start.x - 0) < 1, `am Anfang steht der Kopf am Abschuss (x=${start.x})`);
  assert.ok(Math.abs(mitte.x - 200) < 2, `in der Mitte steht er bei 200 (x=${mitte.x})`);
  assert.ok(ende.x > 360, `am Ende nahe dem Ziel (x=${ende.x})`);
  assert.ok(start.x < mitte.x && mitte.x < ende.x, 'die Reihenfolge ist monoton wachsend');
  // Reduzierte Bewegung: keine Wanderung, die Bahn steht fertig da.
  const still = kopfPosition((() => { const c = attrappe(); zeichneStrahl(c, { ...basis, life: 1 }, true); return c.aufrufe; })());
  assert.ok(Math.abs(still.x - 400) < 1, `reduziert steht der Kopf am Ziel (x=${still.x})`);
  // Determinismus wie in N-11.
  const lauf = () => { const c = attrappe(); zeichneStrahl(c, { ...basis, life: 0.4 }, false); return JSON.stringify(c.aufrufe); };
  assert.equal(lauf(), lauf(), 'gleicher Effekt, gleiches Bild');
});

test('2.13j: das uboot-Event spawn die Bahn und knallt erst bei der Ankunft', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  const texte = [];
  const beams = [];
  const einschlaege = [];
  const toene = [];
  const k = {
    hud: { log: (text, art) => texte.push({ text, art }) },
    renderer: {
      addBeam: (...a) => beams.push(a),
      sheetEinschlag: (...a) => einschlaege.push(a),
      time: 0,
    },
    sound: { verarbeite: s => toene.push(s) },
    nameOf: id => `P${id}`,
  };
  const ziel = { x: 640, y: 300 };
  EREIGNIS_WIRKUNGEN.ereignis.lokal(k, { art: 'uboot', ausgang: 'torpedo', x: 120, y: 500, ziel, getroffen: [] });

  assert.equal(beams.length, 1, 'eine sichtbare Bahn');
  assert.equal(beams[0][0], 120);
  assert.equal(beams[0][2], 640, 'vom Abschuss…');
  assert.equal(beams[0][4].art, 'torpedo');
  assert.ok(Math.abs(beams[0][4].decay - 1 / 38) < 1e-9, 'Reisedauer steckt im decay');
  assert.equal(einschlaege.length, 0, 'KEIN Einschlag vor der Ankunft');
  assert.equal(toene.length, 0, 'KEIN Knall vor der Ankunft');
  assert.ok(texte.some(t => t.text.includes('Torpedo')), 'die HUD-Meldung kommt sofort');

  mock.timers.tick(640);
  assert.equal(einschlaege.length, 1, 'nach der Reise schlägt es ein');
  assert.deepEqual(einschlaege[0], [640, 300, 50, 'feuer'], 'am Ziel, Radius 50, Feuer');
  assert.equal(toene.length, 1);
  assert.equal(toene[0].type, 'explosion');
  assert.equal(toene[0].x, 640);
  mock.timers.reset();
});

test('2.13j: die Oberflächenexplosion des U-Boots knallt weiter sofort', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  const beams = [];
  const einschlaege = [];
  const k = {
    hud: { log() {} },
    renderer: { addBeam: (...a) => beams.push(a), sheetEinschlag: (...a) => einschlaege.push(a), time: 0 },
    sound: { verarbeite() {} },
    nameOf: id => `P${id}`,
  };
  EREIGNIS_WIRKUNGEN.ereignis.lokal(k, { art: 'uboot', ausgang: 'explosion', x: 300, y: 400, getroffen: [] });
  assert.equal(beams.length, 0, 'keine Torpedobahn');
  assert.equal(einschlaege.length, 1, 'sofortiger Einschlag am Auftauchpunkt');
  assert.deepEqual(einschlaege[0], [300, 400, 55, 'feuer']);
  mock.timers.tick(2000);
  assert.equal(einschlaege.length, 1, 'und kein zweiter später');
  mock.timers.reset();
});

test('2.13j: ein Torpedo ohne Zielangabe crasht nicht und knallt nicht ins Leere', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  const beams = [];
  const einschlaege = [];
  const k = {
    hud: { log() {} },
    renderer: { addBeam: (...a) => beams.push(a), sheetEinschlag: (...a) => einschlaege.push(a), time: 0 },
    sound: { verarbeite() {} },
    nameOf: id => `P${id}`,
  };
  EREIGNIS_WIRKUNGEN.ereignis.lokal(k, { art: 'uboot', ausgang: 'torpedo', x: 120, y: 500, getroffen: [] });
  assert.equal(beams.length, 0, 'ohne Ziel keine Bahn');
  mock.timers.tick(2000);
  assert.equal(einschlaege.length, 0, 'und kein Einschlag ohne Ziel');
  mock.timers.reset();
});
