/** Herzschlag: Ein Gerät, das ohne Abschied verschwindet, gibt seinen Platz frei; antwortende bleiben. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { WebSocket } from 'ws';

import { GameServer } from '../src/server/gameServer.js';
import { createLogger } from '../src/server/logger.js';
import { CONTROL, controlMessage } from '../src/shared/protocol.js';

async function beitreten(port, lobbyId, optionen) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/ws`, optionen);
  await new Promise((ok, fehler) => { socket.once('open', ok); socket.once('error', fehler); });
  const willkommen = new Promise(ok => socket.on('message', (raw, binaer) => {
    if (!binaer && JSON.parse(raw).t === CONTROL.WELCOME) ok();
  }));
  socket.send(controlMessage(CONTROL.JOIN_LOBBY, { lobbyId }));
  await willkommen;
  return socket;
}

test('Herzschlag: stumme Verbindung wird getrennt und der Platz frei, eine antwortende bleibt', { timeout: 10_000 }, async () => {
  const server = new GameServer({ persistence: null, logger: createLogger({ level: 'silent' }), herzschlagMs: 60 });
  const { port } = await server.listen(0);
  const sockets = [];
  try {
    const { lobby } = server.lobbyManager.create({ teams: 3, unitsPerPlayer: 1, seed: 7 }); // Platz 1 gehört dem Ersteller, ohne Socket
    const lebt = await beitreten(port, lobby.id);
    sockets.push(lebt);
    const stumm = await beitreten(port, lobby.id, { autoPong: false });
    sockets.push(stumm);
    const verbunden = () => server.lobbyManager.get(lobby.id).seats.filter(seat => seat.connected).length;
    const vorher = verbunden();
    assert.ok(vorher >= 2, 'Prüfstand: beide sitzen');
    await Promise.race([
      new Promise(ok => stumm.once('close', ok)),
      new Promise((_, fehler) => setTimeout(() => fehler(new Error('stumme Verbindung wurde nicht getrennt')), 3000)),
    ]);
    await new Promise(ok => setTimeout(ok, 200));
    assert.equal(verbunden(), vorher - 1);
    assert.equal(lebt.readyState, WebSocket.OPEN);
  } finally {
    for (const socket of sockets) socket.terminate();
    await server.close();
  }
});
