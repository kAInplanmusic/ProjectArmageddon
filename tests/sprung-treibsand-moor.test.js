/**
 * Biomregel-Fassung 22: Aus Treibsand und Moor kann man herausspringen.
 *
 * Geprüft über den echten Weg `MatchController.jump` (die älteren Tests setzen das Tempo direkt und merkten deshalb nicht,
 * dass der Sprung abgelehnt wurde). Die Figur versinkt in einem 220 px tiefen Becken; Treibsand entsteht durch Tausch der
 * Wasserwirkung, weil die Karten dieser Seeds nur Moor haben.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { MatchController } from '../src/engine/match.js';
import { BEWEGUNG_STANDARD } from '../src/shared/config/bewegung.js';
import {
  BIOMREGELN_MOOR, BIOMREGELN_STANDARD, BIOMREGELN_STRAMPELN, normalisiereBiomregeln, planetRundum2, treibsandFuer, wasserWirkungFuer,
} from '../src/shared/config/biomregeln.js';

/** Partie, deren Figur am Zug seit einer halben Sekunde im tiefen Becken versinkt. `art` null = gewöhnliches Wasser. */
function versunken(biomregeln, art) {
  const m = new MatchController({ seed: 5, players: [{ name: 'a', team: 0 }, { name: 'b', team: 1 }], biomregeln, bewegung: BEWEGUNG_STANDARD });
  m.start();
  assert.equal(m.scenery.waterId, 'swamp_sludge', 'Testaufbau: Seed 5 hat Moor');
  m.world.services.match.treibsand = art ? treibsandFuer(art, biomregeln) : null;
  if (art) m.world.services.match.wasserSchaden = wasserWirkungFuer(art, biomregeln).schaden;
  const id = m.activePlayerId;
  let best = { tiefe: 0 };
  for (let x = 60; x < m.width - 60; x += 10) {
    for (let y = 40; y < m.height - 30; y += 10) {
      if ((m.waterLevelAt(x, y) ?? 0) <= 0.9 || m.terrain.isSolid(x, y)) continue;
      let tiefe = 0;
      while (tiefe < 220 && !m.terrain.isSolid(x, y + tiefe)) tiefe += 2;
      if (tiefe > best.tiefe) best = { x, y, tiefe };
    }
  }
  assert.ok(best.tiefe >= 200, 'Testaufbau: tiefes Becken');
  const setze = (k, f, w) => m.world.setComponent(id, k, f, w);
  setze('Position', 'x', best.x); setze('Position', 'y', best.y + 60); setze('Velocity', 'x', 0); setze('Velocity', 'y', 0);
  for (let i = 0; i < 30; i++) m.step();
  assert.equal(m.isGrounded(id), false, 'Testaufbau: kein Bodenkontakt');
  return { m, id, oben: best.y, y: () => m.world.getComponent(id, 'Position', 'y') };
}

test('Fassung 22 ist Standard, ältere bleiben gültig, Fassung 21 wird nicht mit eingeschaltet', () => {
  assert.equal(BIOMREGELN_STRAMPELN, 22);
  assert.equal(BIOMREGELN_STANDARD, BIOMREGELN_STRAMPELN);
  for (const f of [20, 21, 22]) assert.equal(normalisiereBiomregeln(f), f);
  assert.equal(planetRundum2(22), false);
});

for (const art of ['swamp_sludge', 'quicksand']) {
  test(`${art}: Fassung 20 lehnt den Sprung ab (bitgleich), 22 erlaubt ihn als vollen Bodensprung, der Salto bleibt verboten`, () => {
    const alt = versunken(BIOMREGELN_MOOR, art);
    assert.equal(alt.m.jump(alt.id).ok, false);

    const neu = versunken(BIOMREGELN_STRAMPELN, art);
    assert.equal(neu.m.jump(neu.id, 1, true).ok, false, 'Salto nur vom Boden');
    const vorher = neu.y();
    const sprung = neu.m.jump(neu.id);
    assert.equal(sprung.ok, true);
    assert.equal(sprung.double, false, 'zählt nicht als Doppelsprung');
    assert.equal(neu.m.world.getSystem('character').luftsprungeSeitBoden(neu.id), 0, 'kein Zuschlag auf den Fallschaden');
    for (let i = 0; i < 10; i++) neu.m.step();
    assert.ok(neu.y() < vorher - 5, `hebt die Figur (${vorher} → ${neu.y()})`);
  });

  test(`${art}: wiederholtes Springen trägt aus dem tiefen Becken an die Oberfläche`, () => {
    const { m, id, oben, y } = versunken(BIOMREGELN_STRAMPELN, art);
    let spruenge = 0, takte = 0;
    while (y() > oben && takte < 600 && m.isPlayerAlive(id)) {
      if (takte % 15 === 0 && m.jump(id).ok) spruenge++;
      m.step(); takte++;
    }
    if (process.env.PA_MESSEN) console.log(`${art}: ${spruenge} Sprünge, ${takte} Takte, LP ${m.world.getComponent(id, 'Health', 'current')}`);
    assert.ok(m.isPlayerAlive(id) && y() <= oben, `oben nach ${spruenge} Sprüngen und ${takte} Takten`);
  });
}

test('Gewöhnliches Wasser: der erste Sprung verlangt weiter festen Boden', () => {
  const { m, id } = versunken(BIOMREGELN_STRAMPELN, null);
  assert.equal(m.jump(id).ok, false);
});
