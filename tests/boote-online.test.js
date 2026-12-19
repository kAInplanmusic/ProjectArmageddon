/**
 * Boote online sichtbar (Bodenobjektfassung 13, TODO 2.12f): Der Server schickt die Bootslage als
 * Steuernachricht `boote` (wie `wasser`), der Client hängt sie an `state.boote` des Ansichtszustands,
 * und der Renderer zeichnet aus `state.boote` (`client/bootBild.js`).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { LobbyManager } from '../src/server/lobby.js';
import { LobbySession } from '../src/server/gameServer.js';
import { CONTROL } from '../src/shared/protocol.js';
import { zeichneBoote } from '../src/client/bootBild.js';

const HIER = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HIER, '..');
const quelle = relativ => fs.readFileSync(path.join(ROOT, relativ), 'utf8');

test('Server schickt die Bootslage mit dem Vollsnapshot und danach nur bei Änderung', () => {
  const manager = new LobbyManager();
  const { lobby } = manager.create({ teams: 2, unitsPerPlayer: 1, seed: 3, kartentyp: 'autonom' });
  const session = new LobbySession(manager.get(lobby.id));
  session.syncSeats();
  assert.ok(session.match.boote, 'die Partie hat Boote (Bodenobjekte-Standard 13)');
  const motor = session.match.boote.snapshot();
  assert.ok(motor.length >= 1, 'der Motor führt mindestens ein Boot');
  assert.deepEqual(session.match.getState().boote, motor, 'getState trägt boote (Anzeige lokal)');

  const gesendet = [];
  session.clients.set('t', { readyState: 1, send: m => { if (typeof m === 'string') gesendet.push(JSON.parse(m)); } });
  const nachrichten = () => gesendet.filter(m => m.t === CONTROL.BOOTE);

  for (let i = 0; i < 20; i += 1) session.broadcastSnapshot();
  const erste = nachrichten();
  assert.ok(erste.length >= 1, 'mit dem Vollsnapshot kommt die Bootslage');
  const liste = erste.at(-1).boote;
  assert.ok(Array.isArray(liste) && liste.length >= 1, 'mindestens ein Boot in der Nachricht');
  for (const b of liste) {
    assert.ok(Number.isFinite(b.x) && Number.isFinite(b.y), 'Lage numerisch');
    assert.equal(typeof b.gestrandet, 'boolean');
  }
  assert.deepEqual(liste, motor, 'dieselbe Lage wie der Motor');

  // Ohne Boote wird nach der Änderung nichts mehr geschickt (Änderungsschluss wie `wasser`).
  session.match.boote = null;
  const vorher = nachrichten().length;
  for (let i = 0; i < 12; i += 1) session.broadcastSnapshot();
  const nachher = nachrichten();
  assert.ok(nachher.length > vorher, 'der Wegfall der Boote geht raus');
  assert.deepEqual(nachher.at(-1).boote, [], 'jetzt eine leere Liste');
  const letzte = nachher.length;
  for (let i = 0; i < 12; i += 1) session.broadcastSnapshot();
  assert.ok(nachrichten().length - letzte <= 1, 'ruhige Liste bleibt still (höchstens der periodische Vollsnapshot)');
});

test('Client hängt die Nachricht an state.boote und der Renderer zeichnet sie', () => {
  const main = quelle('src/client/main.js');
  assert.ok(main.includes("client.on('boote'"), 'main.js lauscht auf die Steuernachricht');
  assert.ok(main.includes('boote: this.onlineBoote ?? null'), 'der Ansichtszustand trägt boote');
  const netz = quelle('src/client/networkClient.js');
  assert.ok(netz.includes('case CONTROL.BOOTE:'), 'networkClient leitet die Nachricht weiter');
  const renderer = quelle('src/client/renderer.js');
  assert.ok(renderer.includes('zeichneBoote(this.ctx, state.boote)'), 'der Renderer ruft das Bootsbild');

  // Funktionsprobe ohne Browser: der Zeichner läuft durch und zeichnet (fill/stroke), ohne Eingabe nichts.
  const aufrufe = [];
  const ctx = new Proxy({}, {
    get: (_z, k) => (typeof k === 'string' ? (..._a) => { aufrufe.push(k); } : undefined),
    set: () => true,
  });
  zeichneBoote(ctx, null);
  zeichneBoote(ctx, [{ id: 1, x: 100, y: 200, gestrandet: false }]);
  assert.ok(aufrufe.includes('translate') && aufrufe.includes('fill') && aufrufe.includes('stroke'), 'Rumpf und Deck werden gezeichnet');
  const stille = [];
  zeichneBoote(new Proxy({}, { get: () => () => stille.push(1), set: () => true }), 'kaputt');
  assert.equal(stille.length, 0, 'fremde Eingaben zeichnen nichts');
});
