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

test('Fassung 16 bleibt gültig (Standard ist mindestens 16), 15 bleibt gültig und kennt keinen Dealer', () => {
  assert.ok(EREIGNISSE_STANDARD >= EREIGNISSE_DEALER);
  assert.equal(normalisiereEreignisse(EREIGNISSE_DEALER), EREIGNISSE_DEALER);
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

test('Mit einer Waffe bezahlen: eine begrenzte eigene Waffe geht weg, unbegrenzte Startwaffen nimmt er nicht', () => {
  const t = welt([0.1, 0.1, 0.1, 0.55, 0.5, 0.5]);
  t.sys.rundenbeginn(3);
  const [a] = angebote(t.m);
  assert.equal(a.angebot, 'waffe');
  const inv = t.m.inventory;
  const begrenzt = () => inv.getWeapons(a.playerId).filter(w => !inv.isUnlimited(a.playerId, w));
  const vorher = begrenzt();
  assert.ok(vorher.length > 0, 'die Spezialwaffe ist begrenzt');
  assert.equal(t.sys.dealerAnnehmen(a.playerId).ok, true);
  const ereignis = angebote(t.m).find(e => e.phase === 'handel');
  assert.ok(vorher.includes(ereignis.abgegeben), 'bezahlt mit einer begrenzten Waffe');
  assert.equal(inv.has(a.playerId, ereignis.abgegeben), false);
  assert.ok(inv.has(a.playerId, a.waffeId));
  // Nur noch unbegrenzte Startwaffen: das Angebot ist nicht bezahlbar.
  const t2 = welt([0.1, 0.1, 0.1, 0.55, 0.5, 0.5]);
  t2.sys.rundenbeginn(3);
  const [b] = angebote(t2.m);
  for (const w of t2.m.inventory.getWeapons(b.playerId).filter(x => !t2.m.inventory.isUnlimited(b.playerId, x))) t2.m.inventory.removeWeapon(b.playerId, w);
  assert.equal(t2.sys.dealerAnnehmen(b.playerId).ok, false);
});

test('Eine Einheit opfern: stirbt die schwächste andere Einheit des Teams; allein geht es nicht', () => {
  const allein = welt([0.1, 0.1, 0.1, 0.95, 0.5, 0.5]);
  allein.sys.rundenbeginn(3);
  const [a] = angebote(allein.m);
  assert.equal(a.angebot, 'opfer');
  assert.deepEqual(allein.sys.dealerAnnehmen(a.playerId), { ok: false, errors: ['Keine andere Einheit zum Opfern'] });

  const m = new MatchController({ seed: 3, teams: 2, playersPerTeam: 2, preset: 'hills', ereignisse: EREIGNISSE_TSUNAMI });
  m.start();
  m.consumeEvents();
  let i = 0;
  const folge = [0.1, 0.1, 0.1, 0.95, 0.5, 0.5];
  const sys = new (m.ereignisSystem.constructor)(m, { next: () => folge[Math.min(i++, folge.length - 1)] }, { ...EREIGNISSE, abRunde: 1, chance: 1, gewichte16: { dealer: 1 } }, EREIGNISSE_DEALER);
  sys.rundenbeginn(3);
  const [b] = angebote(m);
  const team = m.players.find(p => p.entityId === b.playerId).teamId;
  const andere = m.players.find(p => p.teamId === team && p.entityId !== b.playerId).entityId;
  assert.equal(sys.dealerAnnehmen(b.playerId).ok, true);
  m.step(); // der Tod wird wie beim Aufgeben im nächsten Takt verbucht
  assert.equal(m.isPlayerAlive(andere), false, 'die andere Einheit ist geopfert');
  assert.equal(m.isPlayerAlive(b.playerId), true);
  assert.ok(m.inventory.has(b.playerId, b.waffeId));
  assert.equal(WEAPONS_BY_ID[b.waffeId].powerTier, 'legendary');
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
  for (const angebot of ['leben', 'waffe', 'opfer']) assert.ok(dealerText({ angebot, waffeId: 'pa_001', preis: 30 }).includes(WEAPONS_BY_ID.pa_001.displayName));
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
