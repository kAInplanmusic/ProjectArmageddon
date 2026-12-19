/**
 * Ereignisfassung 17 (TODO 2.13, offener Punkt der Fassung 10): direkte Treffer auf Besucher.
 * Strahlen und Geschosse (Kugeln, Nahkampf) halten am Körper des wartenden Besuchers an und treffen ihn; bis Fassung 16
 * fliegt alles durch ihn hindurch (bitgleich).
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MatchController } from '../src/engine/match.js';
import { EREIGNISSE, EREIGNISSE_DEALER, EREIGNISSE_DIREKT, EREIGNISSE_OEL, EREIGNISSE_STANDARD } from '../src/shared/config/ereignisse.js';

/** Flache Karte, ein Besucher neben einer Figur, Schütze `abstand` px links von ihm auf gleicher Höhe. */
function bereit(fassung, abstand) {
  const m = new MatchController({ seed: 5, teams: 2, playersPerTeam: 1, preset: 'flat', ereignisse: fassung, turnDurationMs: 1e9, turnPauseTicks: 0 });
  m.start();
  const sys = new (m.ereignisSystem.constructor)(m, { next: () => 0.5 }, { ...EREIGNISSE, abRunde: 1, chance: 1, gewichte9: { heiler: 1 } }, fassung);
  m.ereignisSystem = sys;
  sys.rundenbeginn(3);
  m.consumeEvents();
  const b = sys.besucher;
  const schuetze = m.activePlayerId;
  const anderer = m.players.map(p => p.entityId ?? p.id).find(id => id !== schuetze);
  m.world.setComponent(schuetze, 'Position', 'x', b.x - abstand);
  m.world.setComponent(schuetze, 'Position', 'y', b.y - 15); // Schulterhöhe des Besuchers (der Boden ist nicht ganz eben)
  m.world.setComponent(anderer, 'Position', 'x', b.x + 300); // die andere Figur steht weit hinter dem Besucher
  m.world.setComponent(anderer, 'Position', 'y', m.surfaceYAt(b.x + 300));
  return { m, sys, b, schuetze };
}

function schiesse(m, schuetze, waffe) {
  m.inventory.register(schuetze, [waffe]);
  m.inventory.selectWeapon(schuetze, waffe);
  const r = m.fire(schuetze, 0, 100, waffe);
  assert.equal(r.ok, true, JSON.stringify(r));
  m.letzterStrahl = r.hit;
  const liste = [];
  for (let n = 0; n < 300 && m.status === 'playing'; n += 1) {
    m.step();
    for (const e of m.consumeEvents()) if (e.type === 'ereignis') liste.push(e.payload);
  }
  return liste;
}

test('Fassung 18 ist Standard; Fassung 17 und 16 bleiben gültig', () => {
  assert.equal(EREIGNISSE_STANDARD, EREIGNISSE_OEL);
  assert.ok(EREIGNISSE_OEL > EREIGNISSE_DIREKT);
  assert.ok(EREIGNISSE_DIREKT > EREIGNISSE_DEALER);
});

test('Fassung 17: Körper des Besuchers (Füße am Boden, 32 px hoch); bis Fassung 16 kein Körper', () => {
  const { sys, b } = bereit(EREIGNISSE_DIREKT, 80);
  assert.equal(sys.trifftBesucher(b.x, b.y - 10), true);
  assert.equal(sys.trifftBesucher(b.x + EREIGNISSE.besucherKoerperBreite, b.y - EREIGNISSE.besucherKoerperHoehe), true);
  assert.equal(sys.trifftBesucher(b.x + EREIGNISSE.besucherKoerperBreite + 1, b.y - 10), false, 'daneben');
  assert.equal(sys.trifftBesucher(b.x, b.y - EREIGNISSE.besucherKoerperHoehe - 1), false, 'darüber');
  const alt = bereit(EREIGNISSE_DEALER, 80);
  assert.equal(alt.sys.trifftBesucher(alt.b.x, alt.b.y - 10), false);
  alt.sys.direktTreffer(30);
  assert.equal(alt.sys.besucher.leben, EREIGNISSE.besucherLeben, 'Fassung 16: kein Direkttreffer');
});

test('Fassung 17: Explosion mit Mitte im Körper wirkt voll, Fassung 16 mit Abfall', () => {
  const neu = bereit(EREIGNISSE_DIREKT, 80);
  neu.m.events.emit('explosion', { x: neu.b.x + 6, y: neu.b.y - 4, radius: 0, damage: 20 });
  assert.equal(neu.sys.besucher.leben, EREIGNISSE.besucherLeben - 20);
  const alt = bereit(EREIGNISSE_DEALER, 80);
  alt.m.events.emit('explosion', { x: alt.b.x + 6, y: alt.b.y - 4, radius: 0, damage: 20 });
  assert.ok(alt.sys.besucher.leben > EREIGNISSE.besucherLeben - 20, 'Abfall zum Rand');
});

test('Fassung 17: ein Strahl (Goldene Hand) hält am Besucher an und trifft ihn; Fassung 16 geht durch', () => {
  const { m, sys, b, schuetze } = bereit(EREIGNISSE_DIREKT, 80);
  const liste = schiesse(m, schuetze, 'pa_083');
  const treffer = liste.find(e => e.art === 'besucher_treffer' || e.art === 'besucher_tot');
  assert.ok(treffer, JSON.stringify(liste));
  assert.ok(sys.besucher === null || sys.besucher.leben < b.leben, 'Leben sinkt');
  assert.ok(Math.abs(m.letzterStrahl.hitX - (b.x - EREIGNISSE.besucherKoerperBreite)) <= 1, 'Strahl endet am Körper');
  const alt = bereit(EREIGNISSE_DEALER, 80);
  const altListe = schiesse(alt.m, alt.schuetze, 'pa_083');
  assert.ok(!altListe.some(e => e.art === 'besucher_treffer' || e.art === 'besucher_tot'), JSON.stringify(altListe));
  assert.equal(alt.sys.besucher.leben, EREIGNISSE.besucherLeben);
});

test('Fassung 17: Nahkampf (Baseballschläger) trifft den Besucher direkt', () => {
  const { m, sys, schuetze } = bereit(EREIGNISSE_DIREKT, 16);
  const liste = schiesse(m, schuetze, 'pa_001');
  assert.ok(liste.some(e => e.art === 'besucher_treffer' || e.art === 'besucher_tot'), JSON.stringify(liste));
  assert.ok(sys.besucher === null || sys.besucher.leben < EREIGNISSE.besucherLeben);
});

test('Fassung 17: ganze Partien sind deterministisch', () => {
  const lauf = () => {
    const m = new MatchController({ seed: 11, teams: 2, playersPerTeam: 2, preset: 'hills', ereignisse: EREIGNISSE_DIREKT, maxRounds: 6, turnDurationMs: 300 });
    m.start();
    for (let n = 0; m.status === 'playing' && n < 30_000; n += 1) m.step();
    return m.stateHash();
  };
  assert.equal(lauf(), lauf());
});
