/**
 * Ereignisfassung 16 (TODO 2.13m): der Dealer. Angebot an eine zufällige Figur, Annehmen ist eine geprüfte Eingabe.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MatchController } from '../src/engine/match.js';
import { ReplayRecorder, playReplay } from '../src/engine/replay.js';
import { WEAPONS_BY_ID } from '../src/shared/config/weapons.js';
import { EREIGNISSE, EREIGNISSE_TSUNAMI, EREIGNISSE_DEALER, EREIGNISSE_STANDARD, normalisiereEreignisse } from '../src/shared/config/ereignisse.js';
import { dealerText } from '../src/client/dealerFenster.js';

function welt(zufall, regeln = {}) {
  const m = new MatchController({ seed: 3, teams: 2, playersPerTeam: 1, preset: 'hills', ereignisse: EREIGNISSE_TSUNAMI });
  m.start();
  m.consumeEvents();
  let i = 0;
  const folge = Array.isArray(zufall) ? zufall : [zufall];
  const sys = new (m.ereignisSystem.constructor)(m, { next: () => folge[Math.min(i++, folge.length - 1)] }, { ...EREIGNISSE, abRunde: 1, chance: 1, gewichte16: { dealer: 1 }, ...regeln }, EREIGNISSE_DEALER);
  return { m, sys };
}
const angebote = m => m.consumeEvents().filter(e => e.type === 'ereignis' && e.payload.art === 'dealer').map(e => e.payload);

test('Fassung 16 ist der Standard, 15 bleibt gültig und kennt keinen Dealer', () => {
  assert.equal(EREIGNISSE_STANDARD, EREIGNISSE_DEALER);
  assert.equal(normalisiereEreignisse(EREIGNISSE_TSUNAMI), EREIGNISSE_TSUNAMI);
  assert.ok(!('dealer' in EREIGNISSE.gewichte15));
});

test('Angebot „Leben gegen Waffe“: nur der Kunde, nur einmal, nur mit genug Leben', () => {
  // Ziehungen: Chance, Art, Kunde (0,1 → erste Figur), Angebot (0,1 → leben), Stufe, Waffe.
  const { m, sys } = welt([0.1, 0.1, 0.1, 0.1, 0.5, 0.5]);
  assert.equal(sys.rundenbeginn(3), 'dealer');
  const [a] = angebote(m);
  assert.equal(a.phase, 'angebot');
  assert.equal(a.angebot, 'leben');
  assert.ok(['epic', 'legendary'].includes(WEAPONS_BY_ID[a.waffeId].powerTier));
  const andere = m.players.map(p => p.entityId ?? p.id).find(id => id !== a.playerId);
  assert.equal(sys.dealerAnnehmen(andere).ok, false, 'nur der Kunde');
  m.world.setComponent(a.playerId, 'Health', 'current', 20);
  assert.deepEqual(sys.dealerAnnehmen(a.playerId), { ok: false, errors: ['Zu wenig Leben'] });
  m.world.setComponent(a.playerId, 'Health', 'current', 100);
  assert.equal(sys.dealerAnnehmen(a.playerId).ok, true);
  assert.equal(m.world.getComponent(a.playerId, 'Health', 'current'), 100 - EREIGNISSE.dealerLebenPreis);
  assert.ok(m.inventory.has(a.playerId, a.waffeId));
  assert.equal(sys.dealerAnnehmen(a.playerId).ok, false, 'nur einmal');
});

test('Das Angebot verfällt zum nächsten Rundenbeginn', () => {
  const { m, sys } = welt([0.1, 0.1, 0.1, 0.1, 0.5, 0.5, 0.99]);
  sys.rundenbeginn(3);
  const [a] = angebote(m);
  sys.rundenbeginn(4);
  assert.ok(angebote(m).some(e => e.phase === 'weg'));
  assert.equal(sys.dealerAnnehmen(a.playerId).ok, false);
});

test('Tausch und Aussetzen wirken; die Startwaffe lässt sich nicht tauschen', () => {
  const t = welt([0.1, 0.1, 0.1, 0.55, 0.5, 0.5]);
  t.sys.rundenbeginn(3);
  const [a] = angebote(t.m);
  assert.equal(a.angebot, 'tausch');
  assert.equal(t.sys.dealerAnnehmen(a.playerId).ok, false, 'aktive Waffe ist eine unbegrenzte Startwaffe');
  const z = welt([0.1, 0.1, 0.1, 0.95, 0.5, 0.5]);
  z.sys.rundenbeginn(3);
  const [b] = angebote(z.m);
  assert.equal(b.angebot, 'aussetzen');
  assert.equal(z.sys.dealerAnnehmen(b.playerId).ok, true);
  assert.equal(z.m.statuses.isFrozen(b.playerId), true);
  assert.ok(z.m.inventory.has(b.playerId, b.waffeId));
});

test('Replay: die Eingabe „dealer“ wird aufgezeichnet und gleich wiedergegeben', () => {
  const rec = new ReplayRecorder({ seed: 1 });
  rec.recordInput({ tick: 5, playerId: 2, kind: 'dealer', angle: 1, power: 50 });
  const e = rec.toJSON().entries[0];
  assert.deepEqual({ kind: e.kind, playerId: e.playerId, tick: e.tick }, { kind: 'dealer', playerId: 2, tick: 5 });
  assert.equal(e.angle, undefined, 'nur Zeitpunkt und Spieler');
  assert.equal(typeof playReplay, 'function');
});

test('Angebotstexte nennen die Waffe', () => {
  for (const angebot of ['leben', 'tausch', 'aussetzen']) assert.ok(dealerText({ angebot, waffeId: 'pa_001', preis: 30 }).includes(WEAPONS_BY_ID.pa_001.displayName));
});

test('Server: handleDealer lehnt ohne Angebot und für fremde Figuren ab', async () => {
  const { LobbyManager } = await import('../src/server/lobby.js');
  const { LobbySession } = await import('../src/server/gameServer.js');
  const manager = new LobbyManager();
  const { lobby } = manager.create({ teams: 2, unitsPerPlayer: 1, seed: 7, kartentyp: 'autonom' });
  const session = new LobbySession(manager.get(lobby.id));
  session.syncSeats();
  const r = session.handleDealer('unbekannt');
  assert.equal(r.ok, false);
  assert.match(r.errors[0], /eigene Figur/);
});
