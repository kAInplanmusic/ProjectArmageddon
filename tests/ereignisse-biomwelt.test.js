/**
 * Ereignisfassung 13 (Wunsch des Auftraggebers 2026-12-01): Biom-Ereignisse (Meteoritenschauer, Sandsturm, Lawine,
 * Sporenwolke, Kristallregen) und Biom-Besucher (Yeti, Pilzschamanin Morchella, Schrotti). Fassung 12 bleibt unverändert.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MatchController } from '../src/engine/match.js';
import { createRng } from '../src/shared/prng.js';
import { EREIGNISSE, EREIGNISSE_BIOME, EREIGNISSE_BIOMWELT, EREIGNISSE_STANDARD, BIOM_NUR, ZIEL_BESUCHER_13, normalisiereEreignisse } from '../src/shared/config/ereignisse.js';

const NEU = ['meteoritenschauer', 'sandsturm', 'lawine', 'sporenwolke', 'kristallregen', 'yeti', 'pilzschamanin', 'schrotthaendler'];

function welt(biom, fassung = EREIGNISSE_BIOMWELT, regeln = {}, rng = createRng(9)) {
  const m = new MatchController({ seed: 5, teams: 2, playersPerTeam: 2, biom, ereignisse: EREIGNISSE_BIOME });
  m.start();
  m.consumeEvents();
  const sys = new (m.ereignisSystem.constructor)(m, rng, { ...EREIGNISSE, abRunde: 1, chance: 1, ...regeln }, fassung);
  return { m, sys };
}
const ereignisse = m => m.consumeEvents().filter(e => e.type === 'ereignis').map(e => e.payload);
const ids = m => m.players.map(p => p.entityId ?? p.id);

function zaehle(biom, fassung, runden = 200) {
  const { m, sys } = welt(biom, fassung);
  const n = {};
  for (let r = 0; r < runden; r += 1) {
    for (const e of ereignisse(m)) n[e.art] = (n[e.art] ?? 0) + 1;
    sys.rundenbeginn(3 + r);
    for (const id of ids(m)) m.world.setComponent(id, 'Health', 'current', 100);
  }
  for (const e of ereignisse(m)) n[e.art] = (n[e.art] ?? 0) + 1;
  return n;
}

test('Fassung 13 bleibt gültig (Standard ist neuer); jede neue Art hat ihre Biome, Besucher sind Ziele', () => {
  assert.ok(EREIGNISSE_STANDARD >= EREIGNISSE_BIOMWELT);
  assert.equal(normalisiereEreignisse(EREIGNISSE_BIOME), EREIGNISSE_BIOME);
  for (const art of NEU) assert.ok(BIOM_NUR[art]?.length >= 3, `${art} hat Biome`);
  for (const art of ['yeti', 'pilzschamanin', 'schrotthaendler']) assert.ok(ZIEL_BESUCHER_13.includes(art));
  const ueberschneidung = Object.values(BIOM_NUR).flat().filter((b, i, a) => a.indexOf(b) !== i);
  assert.ok(ueberschneidung.length >= 3, 'Biome teilen sich Ereignisse');
});

test('Biom-Ereignisse nur in ihren Biomen; Fassung 12 kennt sie nicht', () => {
  const wald = zaehle('kristallwald', EREIGNISSE_BIOMWELT);
  assert.ok(wald.kristallregen > 0, 'Kristallregen im Kristallwald');
  for (const art of NEU.filter(a => a !== 'kristallregen')) assert.ok(!wald[art], `kein ${art} im Kristallwald`);
  const duene = zaehle('duenen', EREIGNISSE_BIOMWELT);
  assert.ok(duene.sandsturm > 0);
  assert.ok(!duene.lawine && !duene.meteoritenschauer);
  const eis = zaehle('eiswueste', EREIGNISSE_BIOMWELT);
  assert.ok(eis.lawine > 0 && eis.besucher_kommt > 0);
  const alt = zaehle('duenen', EREIGNISSE_BIOME);
  for (const art of NEU) assert.ok(!alt[art], `Fassung 12 kennt ${art} nicht`);
});

test('Meteore, Sandsturm, Lawine und Kristallregen töten nie; Sporen vergiften; Kristalle frieren manchmal ein', () => {
  for (const [biom, art] of [['kosmos', 'meteoritenschauer'], ['duenen', 'sandsturm'], ['eiswueste', 'lawine'], ['kristallhoehle', 'kristallregen'], ['pilzwald', 'sporenwolke']]) {
    const nur = { gewichte13: { [art]: 1 } };
    const { m, sys } = welt(biom, EREIGNISSE_BIOMWELT, { ...nur, meteorMin: 30, meteorMax: 30, kristallMin: 40, kristallMax: 40, kristallRadius: 4000, sporenRadius: 100000 });
    for (const id of ids(m)) m.world.setComponent(id, 'Health', 'current', 2);
    assert.equal(sys.rundenbeginn(3), art, biom);
    const e = ereignisse(m).find(x => x.art === art);
    assert.ok(e, art);
    for (const id of ids(m)) assert.ok(m.world.getComponent(id, 'Health', 'current') >= 1, `${art} nie tödlich`);
    if (art === 'sporenwolke') for (const id of ids(m)) assert.ok(m.statuses.dotCount(id) > 0, 'vergiftet');
    if (art === 'kristallregen') assert.ok(e.splitter.some(sp => sp.getroffen.some(g => g.eingefroren)), 'mindestens einer eingefroren');
  }
});

test('Biom-Besucher: Yeti, Morchella und Schrotti kommen, warten und wirken am Rundenende', () => {
  for (const [biom, art] of [['eiswueste', 'yeti'], ['pilzwald', 'pilzschamanin'], ['fabrik', 'schrotthaendler']]) {
    const { m, sys } = welt(biom, EREIGNISSE_BIOMWELT, { gewichte13: { [art]: 1 }, yetiRadius: 100000, schamaneRadius: 100000 });
    sys.rundenbeginn(3);
    const kommt = ereignisse(m).find(e => e.art === 'besucher_kommt');
    assert.equal(kommt?.besucher, art, biom);
    const kisten = m.tierKontext.kisten().length;
    sys.rundenbeginn(4);
    const wirkt = ereignisse(m).find(e => e.art === art);
    assert.ok(wirkt, `${art} wirkt am Rundenende`);
    if (art === 'schrotthaendler') assert.ok(wirkt.kisten >= 2 && m.tierKontext.kisten().length >= kisten + 2);
    else assert.equal(wirkt.wirkung.length, 4, 'alle Figuren im Umkreis');
  }
});

test('Client: Biom-Ereignisse und -Besucher zeichnen ohne Bild ein Ersatzzeichen und werfen nicht', async () => {
  const { TierBuehne } = await import('../src/client/tierBuehne.js');
  const texte = [];
  const ctx = new Proxy({}, {
    get: (_, name) => {
      if (name === 'measureText') return () => ({ width: 40 });
      if (name === 'fillText') return t => texte.push(t);
      return () => {};
    },
    set: () => true,
  });
  const b = new TierBuehne();
  b.besucherBild = () => null;
  b.ereignis('ereignis', { art: 'besucher_kommt', besucher: 'yeti', x: 400, y: 400, leben: 40 });
  b.schritt({}, 1 / 60); b.zeichne(ctx);
  assert.ok(texte.includes('🦍'), 'Ersatzzeichen des wartenden Yeti');
  for (const n of [
    { art: 'yeti', x: 400, y: 400, wirkung: [] }, { art: 'pilzschamanin', x: 400, y: 400, wirkung: [] }, { art: 'schrotthaendler', x: 400, y: 400, kisten: 2 },
    { art: 'meteoritenschauer', einschlaege: [{ x: 300, y: 400, getroffen: [] }] }, { art: 'kristallregen', splitter: [{ x: 300, y: 400, getroffen: [] }] },
    { art: 'lawine', richtung: 1, getroffen: [] }, { art: 'sandsturm', richtung: -1, getroffen: [] }, { art: 'sporenwolke', x: 300, y: 400, radius: 200, vergiftet: [] },
  ]) b.ereignis('ereignis', n);
  texte.length = 0;
  for (let i = 0; i < 30; i += 1) { b.schritt({}, 1 / 60); b.zeichne(ctx); }
  assert.ok(texte.includes('🍄') && texte.includes('🧰'));
});
