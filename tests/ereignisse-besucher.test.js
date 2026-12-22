/**
 * Ereignisfassung 10 (Entscheidung des Auftraggebers 2026-12-01): Besucher sind Ziele.
 * Blondine, Dr. Stilzchen-Rumpel und Strickoma erscheinen zu Rundenbeginn, wirken erst am Rundenende und lassen,
 * wenn sie vorher sterben, eine Kiste als „Grabstein“ zurück. Fassung 9 bleibt bitgleich (kein `besucher` im Zustand).
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MatchController } from '../src/engine/match.js';
import { EREIGNISSE, EREIGNISSE_RATTEN, EREIGNISSE_BESUCHER, EREIGNISSE_STANDARD, ZIEL_BESUCHER } from '../src/shared/config/ereignisse.js';

function bereit(gewichte9) {
  const m = new MatchController({ seed: 3, teams: 2, playersPerTeam: 2, preset: 'hills', ereignisse: EREIGNISSE_RATTEN });
  m.start();
  m.consumeEvents();
  const sys = new (m.ereignisSystem.constructor)(m, { next: () => 0.1 }, { ...EREIGNISSE, abRunde: 1, chance: 1, gewichte9 }, EREIGNISSE_BESUCHER);
  return { m, sys };
}

const ereignisse = m => m.consumeEvents().filter(e => e.type === 'ereignis').map(e => e.payload);
const leben = m => m.players.map(p => m.world.getComponent(p.entityId ?? p.id, 'Health', 'current'));

test('Fassung 10 bleibt gültig (Standard ist neuer); Ziel-Besucher sind Blondine, Heiler, Strickoma', () => {
  assert.ok(EREIGNISSE_STANDARD >= EREIGNISSE_BESUCHER);
  assert.deepEqual([...ZIEL_BESUCHER], ['blondine', 'heiler', 'strickoma']);
});

test('Fassung 10: Besucher erscheint, wirkt nicht sofort und steht mit Leben im Zustand', () => {
  const { m, sys } = bereit({ heiler: 1 });
  for (const p of m.players) m.world.setComponent(p.entityId ?? p.id, 'Health', 'current', 10);
  sys.rundenbeginn(3);
  const [kommt] = ereignisse(m);
  assert.equal(kommt.art, 'besucher_kommt');
  assert.equal(kommt.besucher, 'heiler');
  assert.deepEqual(leben(m), [10, 10, 10, 10], 'noch keine Wirkung');
  assert.deepEqual(sys.besucher, { art: 'heiler', x: kommt.x, y: kommt.y, leben: EREIGNISSE.besucherLeben, max: EREIGNISSE.besucherLeben });
});

test('Fassung 10: Überlebt der Besucher die Runde, wirkt er zum nächsten Rundenbeginn an seiner Stelle', () => {
  const { m, sys } = bereit({ heiler: 1 });
  for (const p of m.players) m.world.setComponent(p.entityId ?? p.id, 'Health', 'current', 10);
  sys.rundenbeginn(3);
  const [kommt] = ereignisse(m);
  sys.rundenbeginn(4);
  const liste = ereignisse(m);
  const heiler = liste.find(e => e.art === 'heiler');
  assert.ok(heiler, 'Heiler wirkt am Rundenende');
  assert.equal(heiler.x, kommt.x);
  assert.ok(liste.findIndex(e => e.art === 'heiler') < liste.findIndex(e => e.art === 'besucher_kommt'), 'erst wirken, dann kommt der nächste');
});

test('Fassung 10: Explosion tötet den Besucher; er wirkt nicht und hinterlässt eine Kiste als Grabstein', () => {
  const { m, sys } = bereit({ blondine: 1 });
  const vorher = leben(m);
  sys.rundenbeginn(3);
  const [kommt] = ereignisse(m);
  const kisten = m.tierKontext.kisten().length;
  m.events.emit('explosion', { x: kommt.x + 400, y: kommt.y, radius: 30, damage: 500 });
  assert.equal(sys.besucher.leben, EREIGNISSE.besucherLeben, 'weit weg: kein Treffer');
  m.events.emit('explosion', { x: kommt.x + 10, y: kommt.y - 10, radius: 40, damage: 15 });
  assert.ok(sys.besucher.leben < EREIGNISSE.besucherLeben && sys.besucher.leben > 0, 'Streifschuss kostet Leben');
  assert.equal(ereignisse(m).find(e => e.art === 'besucher_treffer').leben, sys.besucher.leben, 'Treffer geht an die Anzeige');
  m.events.emit('explosion', { x: kommt.x, y: kommt.y - 16, radius: 40, damage: 100 });
  assert.equal(sys.besucher, null);
  const tot = ereignisse(m).find(e => e.art === 'besucher_tot');
  assert.equal(tot.besucher, 'blondine');
  assert.equal(tot.kiste, true);
  assert.equal(m.tierKontext.kisten().length, kisten + 1, 'Grabstein-Kiste liegt');
  sys.rundenbeginn(4);
  assert.ok(!ereignisse(m).some(e => e.art === 'blondine'), 'tote Blondine wirkt nicht');
  assert.deepEqual(leben(m), vorher);
});

test('Fassung 9 bleibt ohne Besucher im Zustand; Fassung 10 ganze Partien sind deterministisch', () => {
  const lauf = fassung => {
    const m = new MatchController({ seed: 11, teams: 2, playersPerTeam: 2, preset: 'hills', ereignisse: fassung, maxRounds: 8, turnDurationMs: 300 });
    m.start();
    const arten = [];
    let besucherImZustand = false;
    for (let n = 0; m.status === 'playing' && n < 40_000; n += 1) {
      m.step();
      for (const e of m.consumeEvents()) if (e.type === 'ereignis') arten.push(e.payload.art);
      if (m.getState().besucher) besucherImZustand = true;
    }
    return { hash: m.stateHash(), arten, besucherImZustand };
  };
  assert.equal(lauf(EREIGNISSE_RATTEN).besucherImZustand, false);
  const a = lauf(EREIGNISSE_BESUCHER);
  const b = lauf(EREIGNISSE_BESUCHER);
  assert.equal(a.hash, b.hash);
  assert.deepEqual(a.arten, b.arten);
});

test('Client: wartender Besucher steht mit Lebensbalken, Treffer kürzen ihn, Tod oder Wirkung räumen ihn ab', async () => {
  const { TierBuehne } = await import('../src/client/tierBuehne.js');
  const balken = [];
  const ctx = new Proxy({}, {
    get: (_, name) => {
      if (name === 'measureText') return () => ({ width: 40 });
      if (name === 'fillRect') return (x, y, w) => balken.push(w);
      return () => {};
    },
    set: () => true,
  });
  const b = new TierBuehne();
  const zeichne = () => { balken.length = 0; b.schritt({}, 1 / 60); b.zeichne(ctx); return [...balken]; };
  b.ereignis('ereignis', { art: 'besucher_kommt', besucher: 'heiler', x: 500, y: 400, leben: 40 });
  assert.deepEqual(zeichne().slice(0, 2), [36, 34], 'Rahmen und voller Balken');
  b.ereignis('ereignis', { art: 'besucher_treffer', besucher: 'heiler', x: 500, y: 400, leben: 10 });
  assert.equal(zeichne()[1], 34 * 0.25);
  b.ereignis('ereignis', { art: 'besucher_tot', besucher: 'heiler', x: 500, y: 400, kiste: true });
  assert.ok(!zeichne().includes(36), 'nach dem Tod kein Balken mehr');
  b.ereignis('ereignis', { art: 'besucher_kommt', besucher: 'strickoma', x: 500, y: 400, leben: 40 });
  b.ereignis('ereignis', { art: 'strickoma', x: 500, y: 400, wirkung: [] });
  assert.ok(!zeichne().includes(36), 'nach der Wirkung kein wartender Besucher mehr');
});

test('Client: Besucher tritt auf die Seite der Figur, die zur Kartenmitte zeigt, und schaut zur Figur', async () => {
  const { TierBuehne } = await import('../src/client/tierBuehne.js');
  const bild = { width: 256, height: 256 };
  const zuege = [];
  let lauf = null;
  const ctx = new Proxy({}, {
    get: (_, name) => {
      if (name === 'measureText') return () => ({ width: 40 });
      if (name === 'save') return () => { lauf = { x: null, spiegel: false }; };
      if (name === 'translate') return (x) => { if (lauf && lauf.x === null) lauf.x = x; };
      if (name === 'scale') return (sx) => { if (lauf && sx < 0) lauf.spiegel = true; };
      if (name === 'drawImage') return (b) => { if (b === bild && lauf) zuege.push({ ...lauf }); };
      return () => {};
    },
    set: () => true,
  });
  const besucherAn = (karteBreite, art, x) => {
    const b = new TierBuehne();
    b.karteBreite = karteBreite;
    b.besucherBild = () => ({ bild, anker: { x: 128, y: 240 }, kante: 72, spiegeln: false });
    b.ereignis('ereignis', { art, x, y: 400, ausgang: 'kuss', wirkung: [] });
    zuege.length = 0;
    b.schritt({}, 1 / 60); b.zeichne(ctx);
    assert.equal(zuege.length, 1, `${art} wird gezeichnet`);
    return zuege[0];
  };
  for (const art of ['blondine', 'heiler', 'strickoma', 'yeti']) {
    assert.deepEqual(besucherAn(2000, art, 300), { x: 346, spiegel: true }, `${art} links auf der Karte → rechts neben der Figur, Blick nach links`);
    assert.deepEqual(besucherAn(2000, art, 1700), { x: 1654, spiegel: false }, `${art} rechts auf der Karte → links neben der Figur, Blick nach rechts`);
  }
  assert.deepEqual(besucherAn(0, 'heiler', 300), { x: 254, spiegel: false }, 'ohne Kartenbreite links wie bisher');
});
