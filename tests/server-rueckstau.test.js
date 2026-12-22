/**
 * Leitung Server → Client: Rückstau langsamer Empfänger, Kompression großer Nachrichten und der Stand des
 * Allsehenden Auges nach einer Wiederverbindung. Alle Tests waren vor der Korrektur rot.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { WebSocket } from 'ws';

import { GameServer, LobbySession } from '../src/server/gameServer.js';
import { LobbyManager } from '../src/server/lobby.js';
import { createLogger } from '../src/server/logger.js';
import { ABBRUCH_STAU_BYTE, SNAPSHOT_STAU_BYTE } from '../src/server/netzGrenzen.js';
import { CONTROL, controlMessage, decodeSnapshot } from '../src/shared/protocol.js';

function falscherSocket() {
  return {
    readyState: 1,
    bufferedAmount: 0,
    beendet: 0,
    gesendet: [],
    send(m) { this.gesendet.push(m); },
    terminate() { this.beendet += 1; },
  };
}

const binaer = socket => socket.gesendet.filter(m => typeof m !== 'string');
const texte = (socket, art) => socket.gesendet.filter(m => typeof m === 'string').map(m => JSON.parse(m)).filter(m => m.t === art);

function sitzung() {
  const manager = new LobbyManager();
  const { lobby, token } = manager.create({ teams: 2, unitsPerPlayer: 1, seed: 7 });
  const session = new LobbySession(manager.get(lobby.id), { metrics: { snapshotsSent: 0, snapshotsSkipped: 0 } });
  return { session, token: token ?? manager.get(lobby.id).seats[0].token };
}

test('Rückstau: kein Snapshot für den Nachzügler, die anderen bekommen ihn weiter; danach ein Vollsnapshot', () => {
  const { session } = sitzung();
  const schnell = falscherSocket();
  const lahm = falscherSocket();
  session.clients.set('schnell', schnell);
  session.clients.set('lahm', lahm);
  session.broadcastSnapshot();
  lahm.bufferedAmount = SNAPSHOT_STAU_BYTE + 1;
  session.broadcastSnapshot();
  session.broadcastSnapshot();
  assert.equal(binaer(schnell).length, 3);
  assert.equal(binaer(lahm).length, 1);
  assert.equal(session.metrics.snapshotsSkipped, 2);
  assert.equal(lahm.beendet, 0, 'ein kurzer Stau beendet nichts');
  lahm.bufferedAmount = 0;
  session.broadcastSnapshot();
  const letzter = decodeSnapshot(binaer(lahm).at(-1));
  assert.equal(letzter.isFull, true, 'nach der Lücke gilt keine alte Delta-Basis');
});

test('Rückstau: eine Verbindung, die nicht mehr liest, wird beendet', () => {
  const { session } = sitzung();
  const tot = falscherSocket();
  tot.bufferedAmount = ABBRUCH_STAU_BYTE + 1;
  session.clients.set('tot', tot);
  session.broadcastSnapshot();
  assert.equal(tot.beendet, 1);
  assert.equal(binaer(tot).length, 0);
});

test('Wiederverbindung: der neue Socket bekommt den laufenden Kisteninhalt des Allsehenden Auges', () => {
  const { session, token } = sitzung();
  const erster = falscherSocket();
  session.attach(token, erster);
  const m = session.match;
  const figur = session.lobby.seats.find(seat => seat.token === token).entityId;
  const k = m.world.createEntity();
  m.world.addComponent(k, 'Position', { x: 500, y: m.surfaceYAt(500) - 8 });
  m.world.addComponent(k, 'Velocity', { x: 0, y: 0 });
  m.world.addComponent(k, 'Crate', { crateType: 0, crateX: 500, crateY: 0, rarity: 0, weaponId: 1, picked: 0, ammo: 0, inFlight: 0, flightTicks: 0 });
  m.statuses.reveal(figur, 2);
  session.broadcastSnapshot();
  const vorher = texte(erster, CONTROL.KISTEN_SICHT);
  assert.equal(vorher.length, 1, 'Prüfstand: das Auge muss wirken');

  session.detach(token);
  const zweiter = falscherSocket();
  session.attach(token, zweiter);
  session.broadcastSnapshot();
  const nachher = texte(zweiter, CONTROL.KISTEN_SICHT);
  assert.equal(nachher.length, 1);
  assert.deepEqual(nachher[0].kisten, vorher[0].kisten);
});

test('Kompression: große Nachrichten gehen komprimiert über die Leitung, kleine unverändert', async () => {
  const server = new GameServer({ persistence: null, logger: createLogger({ level: 'silent' }) });
  const { port } = await server.listen(0);
  const socket = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  try {
    await new Promise((ok, fehler) => { socket.once('open', ok); socket.once('error', fehler); });
    assert.match(socket.extensions, /permessage-deflate/);
    const antwort = () => new Promise(ok => socket.once('message', raw => ok(raw)));
    const leitung = () => socket._socket.bytesRead;

    // Die unbekannte Lobby-ID kommt in der Ablehnung zurück: eine Antwort von rund 800 Byte bleibt unkomprimiert.
    let start = leitung();
    const warte = antwort();
    socket.send(controlMessage(CONTROL.JOIN_LOBBY, { lobbyId: 'a'.repeat(300) }));
    const roh = await warte;
    assert.ok(roh.length < 1024);
    assert.ok(leitung() - start >= roh.length, 'unter der Schwelle: nichts gespart');

    const lobby = server.lobbyManager.create({ teams: 2, unitsPerPlayer: 6, seed: 7 }).lobby;
    start = leitung();
    const nachrichten = [];
    const fertig = new Promise(ok => socket.on('message', (raw, istBinaer) => {
      if (istBinaer) return;
      nachrichten.push(raw.length);
      if (JSON.parse(raw).t === CONTROL.WELCOME) ok();
    }));
    socket.send(controlMessage(CONTROL.JOIN_LOBBY, { lobbyId: lobby.id }));
    await fertig;
    const nutz = nachrichten.reduce((a, b) => a + b, 0);
    assert.ok(nutz > 4000, `Prüfstand braucht große Nachrichten (${nutz})`);
    assert.ok(leitung() - start < nutz / 2, `über die Leitung ${leitung() - start} von ${nutz} Byte`);
  } finally {
    socket.terminate();
    await server.close();
  }
});
