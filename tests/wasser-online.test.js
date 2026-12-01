/**
 * Wasser online sichtbar (TODO 2.13b): Der Server schickt das Wasserfeld als Steuernachricht `wasser` (`shared/wasserNetz.js`).
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { LobbyManager } from '../src/server/lobby.js';
import { LobbySession } from '../src/server/gameServer.js';
import { kodiereWasser, dekodiereWasser, WASSER_STUFEN, WASSER_MAX_ZELLEN } from '../src/shared/wasserNetz.js';

test('Kodieren und Dekodieren: Stufen bleiben erhalten, die Nachricht ist klein', () => {
  const w = 160;
  const h = 90;
  const levels = new Float32Array(w * h);
  for (let x = 0; x < w; x += 1) for (let y = 70; y < h; y += 1) levels[y * w + x] = 1;
  levels[50 * w + 30] = 0.5;
  const nachricht = kodiereWasser(levels, w, h);
  assert.ok(nachricht.rle.length < 200, 'lauflängenkodiert');
  const zurueck = dekodiereWasser(JSON.parse(JSON.stringify(nachricht)));
  assert.equal(zurueck.width, w);
  for (let i = 0; i < levels.length; i += 1) assert.ok(Math.abs(zurueck.levels[i] - levels[i]) <= 0.5 / WASSER_STUFEN + 1e-6);
});

test('Kaputte oder übergroße Nachrichten werden abgelehnt', () => {
  for (const schlecht of [null, {}, { w: 2, h: 2, rle: [0, 3] }, { w: 2, h: 2, rle: [16, 4] }, { w: 2, h: 2, rle: [1, -4] },
    { w: 2, h: 2, rle: [1, 2, 0] }, { w: 2, h: 2, rle: 'x' }, { w: WASSER_MAX_ZELLEN, h: 2, rle: [0, WASSER_MAX_ZELLEN * 2] }]) {
    assert.equal(dekodiereWasser(schlecht), null, JSON.stringify(schlecht)?.slice(0, 50));
  }
});

test('Server schickt das Wasser mit dem Vollsnapshot und danach nur, wenn es sich ändert', () => {
  const manager = new LobbyManager();
  const { lobby } = manager.create({ teams: 2, unitsPerPlayer: 1, seed: 7, kartentyp: 'autonom' });
  const session = new LobbySession(manager.get(lobby.id));
  session.syncSeats();
  const gesendet = [];
  session.clients.set('t', { readyState: 1, send: m => { if (typeof m === 'string') gesendet.push(JSON.parse(m)); } });
  const wasser = () => gesendet.filter(m => m.t === 'wasser');
  for (let i = 0; i < 20; i += 1) session.broadcastSnapshot();
  const erste = wasser();
  assert.ok(erste.length >= 1, 'mit dem Vollsnapshot kommt das Feld');
  const feld = dekodiereWasser(erste[0]);
  assert.equal(feld.width, session.match.water.width);
  assert.equal(feld.height, session.match.water.height);
  const ruhig = wasser().length;
  for (let i = 0; i < 18; i += 1) session.broadcastSnapshot();
  assert.ok(wasser().length - ruhig <= 1, 'ruhiges Wasser wird nicht ständig neu geschickt');
  const f = session.match.water;
  for (let y = 0; y < 6; y += 1) for (let x = 0; x < 6; x += 1) f.setLevel(10 + x, 5 + y, 1);
  const vorher = wasser().length;
  for (let i = 0; i < 12; i += 1) session.broadcastSnapshot();
  assert.ok(wasser().length > vorher, 'neues Wasser geht raus');
  assert.equal(dekodiereWasser(wasser().at(-1)).levels[5 * f.width + 10] > 0, true);
});
