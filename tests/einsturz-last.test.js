/**
 * Biomregel-Fassung 19 (Wunsch des Auftraggebers 2026-12-02): dünner Boden gibt unter einer stehenden Figur zu Zugbeginn nach.
 * Fassung 18 bitgleich.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MatchController } from '../src/engine/match.js';
import { BIOMREGELN_WEHE, BIOMREGELN_LAST, BIOMREGELN_STANDARD, LAST, normalisiereBiomregeln } from '../src/shared/config/biomregeln.js';
import { bodenDicke } from '../src/engine/lastBruch.js';
import { PLAYER_HALF_HEIGHT } from '../src/shared/config/player.js';
import { stoffByKey } from '../src/shared/config/stoffe.js';

/** Alle Figuren landen lassen, dann unter jeder einen Hohlraum graben, sodass nur `dicke` px Boden bleiben. */
function bruecke(biomregeln, dicke, stoff = 'erde') {
  const m = new MatchController({ seed: 77, teams: 2, playersPerTeam: 1, kartentyp: 'autonom', biom: 'klassisch', biomregeln, turnDurationMs: 1e9, turnPauseTicks: 0 });
  m.start();
  for (let i = 0; i < 60; i += 1) m.step();
  m.consumeEvents();
  if (m.stoffkarte) { m.stoffkarte.feld.fill(stoffByKey(stoff).id); m.stoffkarte.ueber?.fill(0); }
  const lagen = [];
  for (const p of m.players) {
    const x = Math.round(m.world.getComponent(p.entityId, 'Position', 'x'));
    const y = m.world.getComponent(p.entityId, 'Position', 'y');
    let fuss = Math.floor(y + PLAYER_HALF_HEIGHT);
    while (!m.terrain.isSolid(x, fuss)) fuss += 1;
    for (let gx = x - 40; gx <= x + 40; gx += 1) for (let gy = fuss + dicke; gy < fuss + dicke + 60; gy += 1) m.terrain.setPixel(gx, gy, false);
    lagen.push({ id: p.entityId, y });
  }
  return { m, lagen };
}

function zugwechsel(m) {
  m.endTurn();
  const e = [];
  for (let i = 0; i < 120; i += 1) { m.step(); e.push(...m.consumeEvents()); }
  return e;
}

test('Fassung 19 bleibt gültig (Standard ist neuer); 18 ebenso', () => {
  assert.ok(BIOMREGELN_STANDARD >= BIOMREGELN_LAST);
  assert.equal(normalisiereBiomregeln(BIOMREGELN_WEHE), BIOMREGELN_WEHE);
});

test('bodenDicke: zählt bis zur Luft; Boden bis zum Kartenrand gilt als dick', () => {
  const t = { height: 20, isSolid: (x, y) => y >= 10 && y < 13 };
  assert.equal(bodenDicke(t, 0, 10, 8), 3);
  const voll = { height: 20, isSolid: (x, y) => y >= 10 };
  assert.equal(bodenDicke(voll, 0, 10, 20), Infinity);
});

test('Dünne Brücke (3 px) bricht zu Zugbeginn, die Figur stürzt; dicke (12 px) hält; Fassung 18 hält immer', () => {
  const duenn = bruecke(BIOMREGELN_LAST, 3);
  const e = zugwechsel(duenn.m);
  assert.ok(e.some(x => x.type === 'last_bricht'), 'bricht');
  const gefallen = duenn.lagen.some(l => duenn.m.world.getComponent(l.id, 'Position', 'y') > l.y + 10);
  assert.ok(gefallen, 'eine Figur ist gestürzt');

  const dick = bruecke(BIOMREGELN_LAST, 12);
  assert.ok(!zugwechsel(dick.m).some(x => x.type === 'last_bricht'), 'dicker Boden hält');

  const alt = bruecke(BIOMREGELN_WEHE, 3);
  assert.ok(!zugwechsel(alt.m).some(x => x.type === 'last_bricht'), 'Fassung 18 kennt kein Nachgeben');
});

test('Holz trägt weniger: 5 px Holz brechen, 5 px Erde halten', () => {
  assert.ok(LAST.duennHolz >= 5 && LAST.duenn < 5);
  assert.ok(zugwechsel(bruecke(BIOMREGELN_LAST, 5, 'holz').m).some(x => x.type === 'last_bricht'), 'Holz bricht');
  assert.ok(!zugwechsel(bruecke(BIOMREGELN_LAST, 5, 'erde').m).some(x => x.type === 'last_bricht'), 'Erde hält');
});
