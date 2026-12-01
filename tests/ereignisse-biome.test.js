/**
 * Ereignisfassung 12 (TODO 2.13f): Ereignisgewichte je Biom. Fassung 11 bleibt unverändert.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MatchController } from '../src/engine/match.js';
import { createRng } from '../src/shared/prng.js';
import { waehleSonderbiom } from '../src/shared/config/gelaende.js';
import { EREIGNISSE, EREIGNISSE_UNGLUECKE, EREIGNISSE_BIOME, EREIGNISSE_STANDARD, BIOM_EREIGNIS_FAKTOREN, normalisiereEreignisse } from '../src/shared/config/ereignisse.js';

test('Fassung 12 bleibt gültig (Standard ist neuer); jede Faktorzeile gehört zu einem echten Biom', () => {
  assert.ok(EREIGNISSE_STANDARD >= EREIGNISSE_BIOME);
  assert.equal(normalisiereEreignisse(EREIGNISSE_UNGLUECKE), EREIGNISSE_UNGLUECKE);
  const biome = new Set(['forest', 'deluge', 'caverns', 'island', 'alpine']);
  for (let i = 0; i < 3000; i += 1) { const b = waehleSonderbiom(i); if (b) biome.add(b); }
  for (const b of Object.keys(BIOM_EREIGNIS_FAKTOREN)) assert.ok(biome.has(b), `unbekanntes Biom ${b}`);
  // Alle Arten aller Gewichtstabellen (spätere Fassungen bringen neue Arten mit, z. B. den Hurrikan der Fassung 14).
  const arten = new Set(Object.entries(EREIGNISSE).filter(([k]) => k.startsWith('gewichte')).flatMap(([, g]) => Object.keys(g)));
  for (const [b, f] of Object.entries(BIOM_EREIGNIS_FAKTOREN)) for (const a of Object.keys(f)) assert.ok(arten.has(a), `${b}: unbekannte Art ${a}`);
});

function zaehle(biom, fassung, runden = 160) {
  const m = new MatchController({ seed: 5, teams: 2, playersPerTeam: 2, biom, ereignisse: EREIGNISSE_UNGLUECKE });
  m.start();
  const sys = new (m.ereignisSystem.constructor)(m, createRng(9), { ...EREIGNISSE, abRunde: 1, chance: 1 }, fassung);
  const n = {};
  for (let r = 0; r < runden; r += 1) {
    const art = sys.rundenbeginn(3 + r);
    if (art) n[art] = (n[art] ?? 0) + 1;
    for (const p of m.players) m.world.setComponent(p.entityId ?? p.id, 'Health', 'current', 100); // weiterspielen
    m.consumeEvents();
  }
  return { n, biom: m.sonderbiom };
}

test('Im All kein Wetter, kein Flugzeug, keine Ratten, aber viele UFOs; Fassung 11 kennt das nicht', () => {
  const neu = zaehle('kosmos', EREIGNISSE_BIOME);
  assert.equal(neu.biom, 'kosmos');
  for (const art of ['regen', 'gewitter', 'blizzard', 'flugzeugabsturz', 'ratten', 'uboot']) assert.ok(!neu.n[art], `kein ${art} im All`);
  const alt = zaehle('kosmos', EREIGNISSE_UNGLUECKE);
  assert.ok((neu.n.ufo ?? 0) > (alt.n.ufo ?? 0) * 1.5, `UFO öfter (${neu.n.ufo} gegen ${alt.n.ufo})`);
  assert.ok(['regen', 'gewitter', 'flugzeugabsturz'].some(a => alt.n[a]), 'Fassung 11 zieht im All weiter Wetter');
});

test('Kein Blizzard im Vulkan, dort aber Ausbrüche; in der Eiswüste öfter Blizzard', () => {
  const vulkan = zaehle('vulkan', EREIGNISSE_BIOME);
  assert.ok(!vulkan.n.blizzard);
  assert.ok(vulkan.n.vulkanausbruch > 0);
  const eis = zaehle('eiswueste', EREIGNISSE_BIOME);
  const eisAlt = zaehle('eiswueste', EREIGNISSE_UNGLUECKE);
  assert.ok(!eis.n.vulkanausbruch);
  assert.ok((eis.n.blizzard ?? 0) > (eisAlt.n.blizzard ?? 0), `Blizzard öfter (${eis.n.blizzard} gegen ${eisAlt.n.blizzard})`);
});
