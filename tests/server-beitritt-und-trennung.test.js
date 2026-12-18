/**
 * Zwei Befunde an derselben Stelle: Beim Beitritt und beim Trennen.
 *
 * BEFUND 3 (belegt): Der LETZTE Beitretende las eine volle Lobby als wartend.
 * `attach` sendet die `lobby_state`-Nachricht mit `laeuft: this.laeuft` — und
 * lief VOR der Startprüfung. Gemessen (zwei Teams, zwei Menschen):
 *
 *     1. Beitritt → laeuft=false besetzteTeams=1/2
 *     2. Beitritt → laeuft=false besetzteTeams=2/2   ← der letzte
 *     danach: alleTeamsBesetzt=true, Sitzung läuft
 *
 * Der letzte Beitretende ist genau der, mit dem das Match beginnt — und er las
 * „Warte auf Mitspieler: 2/2 Teams besetzt" (`main.js`, Handler für
 * `lobby_state`). Der Test hält die REIHENFOLGE fest, nicht den Text.
 *
 * BEFUND 2 (B-9 erledigt, B-9a OFFEN): Beim Trennen ging ursprünglich KEINE
 * Meldung an den verbliebenen Spieler (gemessen: in 1,5 s nur Anzeige-Ereignisse
 * und Snapshots). Seit B-9 sendet der Server nach dem `disconnect` einen
 * aktualisierten `lobby_state` über den vorhandenen Kanal — der Verbliebene
 * sieht die geänderte Zahl `besetzteTeams`. Was weiterhin FEHLT (B-9a), ist ein
 * Merkmal JE PLATZ: `lobby_state` nennt nur die Zahl, nicht wer getrennt ist,
 * und der Client wertet den Zustand mitten im Match nicht als Verbindungsanzeige
 * aus. Ein solches Merkmal braucht Protokoll- und Client-Änderung (siehe
 * `docs/EndSSOT.md`, B-9a; Messung in `tests/server-kontrollfluss-a4.test.js`).
 *
 * `tests/server-beitritt-und-trennung.test.js` (dritter Test unten) hält den
 * heutigen Zustand fest: Der Broadcast kommt an, das Platzmerkmal nicht.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { LobbyManager } from '../src/server/lobby.js';
import { CONTROL } from '../src/shared/protocol.js';
import { starteServer, erstelleLobby, trittBei, TestClient } from './helfer/server-testclient.js';

test('Der LETZTE Beitretende liest eine volle Lobby nicht als wartend', async () => {
  const { server, url, wsUrl } = await starteServer();
  try {
    const erstellt = await erstelleLobby(url, { teams: 2, seed: 5150, name: 'Host' });
    const lobbyId = erstellt.lobby.id;

    const host = await trittBei(wsUrl, lobbyId, { name: 'Host', token: erstellt.player.token });
    const hostStand = await host.client.warte(CONTROL.LOBBY_STATE);
    assert.ok(hostStand, 'Der Host bekam keinen Lobby-Zustand');

    const zweiter = await trittBei(wsUrl, lobbyId, { name: 'Zweiter' });
    // Die Nachricht kommt VOR dem WELCOME des Beitritts nicht — Reihenfolge
    // egal: `attach` schickt sie unmittelbar beim Anmelden.
    const zweiterStand = await zweiter.client.warte(CONTROL.LOBBY_STATE);
    assert.ok(zweiterStand, 'Der letzte Beitretende bekam keinen Lobby-Zustand');

    assert.equal(zweiterStand.teams, 2);
    assert.equal(
      zweiterStand.besetzteTeams, 2,
      'Beim letzten Beitritt müssen beide Teams besetzt sein',
    );
    assert.equal(
      zweiterStand.laeuft, true,
      'Eine VOLLE Lobby darf nicht als wartend gemeldet werden — der letzte Beitretende '
      + 'startet das Match mit seinem Beitritt',
    );
    assert.equal(server.getSession(lobbyId).laeuft, true, 'Die Sitzung muss jetzt laufen');

    // Und der Vorherige bekommt den ehrlichen Wartehinweis — die Gegenprobe.
    assert.equal(hostStand.besetzteTeams, 1, 'Beim ersten Beitritt ist ein Team besetzt');
    assert.equal(hostStand.laeuft, false, 'Solange Teams frei sind, läuft nichts');

    host.client.close();
    zweiter.client.close();
  } finally {
    await server.close();
  }
});

test('Der erste Beitretende bekommt den Wartehinweis, der letzte die Bestätigung', async () => {
  // Dieselbe Aussage in einem Durchgang mit DREI Teams: erst warten, dann voll.
  const { server, url, wsUrl } = await starteServer();
  try {
    const erstellt = await erstelleLobby(url, { teams: 3, seed: 6001, name: 'Host' });
    const lobbyId = erstellt.lobby.id;
    const stands = [];

    const host = await trittBei(wsUrl, lobbyId, { name: 'Host', token: erstellt.player.token });
    stands.push({ wer: 'Host', stand: await host.client.warte(CONTROL.LOBBY_STATE) });

    const zweiter = await trittBei(wsUrl, lobbyId, { name: 'Zweiter' });
    stands.push({ wer: 'Zweiter', stand: await zweiter.client.warte(CONTROL.LOBBY_STATE) });

    const dritter = await trittBei(wsUrl, lobbyId, { name: 'Dritter' });
    stands.push({ wer: 'Dritter', stand: await dritter.client.warte(CONTROL.LOBBY_STATE) });

    const [a, b, c] = stands.map(eintrag => eintrag.stand);
    assert.deepEqual(
      [a.laeuft, b.laeuft, c.laeuft], [false, false, true],
      'Nur der Beitritt, mit dem alle Teams voll sind, darf „laeuft" melden',
    );
    assert.deepEqual([a.besetzteTeams, b.besetzteTeams, c.besetzteTeams], [1, 2, 3]);

    host.client.close();
    zweiter.client.close();
    dritter.client.close();
  } finally {
    await server.close();
  }
});

test('B-9: Beim Trennen kommt ein aktualisierter lobby_state an (B-9a: ohne Platzmerkmal)', async () => {
  const { server, url, wsUrl } = await starteServer();
  try {
    const erstellt = await erstelleLobby(url, { teams: 2, seed: 777, name: 'Host' });
    const lobbyId = erstellt.lobby.id;
    const host = await trittBei(wsUrl, lobbyId, { name: 'Host', token: erstellt.player.token });
    const zweiter = await trittBei(wsUrl, lobbyId, { name: 'Zweiter' });
    await host.client.warte(CONTROL.LOBBY_STATE);

    zweiter.client.close();
    const fenster = await host.client.ruhe(1200);

    // Was der Server WEISS (und nur über HTTP zeigt): Ein Platz ist getrennt.
    const sicht = await (await fetch(`${url}/api/lobby/${lobbyId}`)).json();
    assert.equal(sicht.lobby.connected, 1, 'Der Server muss die Trennung kennen');
    const getrennt = sicht.lobby.seats.filter(seat => seat.connected === false);
    assert.equal(getrennt.length, 1, 'Der getrennte Platz muss als getrennt geführt sein');

    // Was auf der LEITUNG ankommt: jetzt ein `lobby_state`-Broadcast nach dem Trennen.
    // Der Pin war: keine Meldung, heute ist die Meldung da.
    const spuren = fenster.control.filter(nachricht => 
      /lobby_state/i.test(String(nachricht.t))
    );
    assert.ok(spuren.length > 0, 'Nach dem Trennen sollte ein lobby_state-Broadcast ankommen');

    // Prüfen, dass der Lobbyzustand aktuell ist (besetzteTeams passt)
    const letztesLobby = spuren[spuren.length - 1];
    assert.equal(letztesLobby.besetzteTeams, 1, 'Im Lobbyzustand muss besetzteTeams auf 1 reduziert sein');
    assert.ok(fenster.snapshots > 0, 'Die Sitzung läuft weiter und sendet Zustände');
  } finally {
    await server.close();
  }
});

test('Beide Startwege enden im selben Lobby-Zustand „running" (SRV-3)', async () => {
  /*
   * Vorher war dies ein ZUSTANDS-PIN ohne Entscheidung: Start durch den letzten
   * BEITRITT ließ die Lobby „open" (ein Nachrücker übernahm das verfallene Team),
   * Start per `START_MATCH` setzte „running" (der Nachrücker wurde abgewiesen).
   *
   * ENTSCHIEDEN (Auftraggeber, 2026-11-02): Nach dem Auto-Start gilt derselbe
   * Zustand wie nach `START_MATCH`, also „running". Der Pin hielt ausdrücklich
   * das alte Verhalten fest und ist deshalb auf die Entscheidung umgestellt:
   * Beide Wege werden jetzt mit DENSELBEN Erwartungen geprüft.
   */
  const lobbyManager = new LobbyManager({ reconnectWindowMs: 120 });
  const { server, url, wsUrl } = await starteServer({ lobbyManager, pruneIntervalMs: 40 });
  try {
    // --- Weg 1: Start durch den letzten Beitritt (jetzt ebenfalls running) ---
    const erste = await erstelleLobby(url, { teams: 2, seed: 1234, name: 'Host' });
    const host1 = await trittBei(wsUrl, erste.lobby.id, { name: 'Host', token: erste.player.token });
    const zweiter1 = await trittBei(wsUrl, erste.lobby.id, { name: 'Zweiter' });
    assert.equal(
      lobbyManager.get(erste.lobby.id).status, 'running',
      'Nach einem Start durch den Beitritt trägt die Lobby „running" (vorher „open")',
    );
    zweiter1.client.close();
    await new Promise(resolve => setTimeout(resolve, 400));
    assert.equal(lobbyManager.get(erste.lobby.id).status, 'running');
    const spaeter1 = new TestClient(wsUrl);
    await spaeter1.open();
    spaeter1.send(CONTROL.JOIN_LOBBY, { lobbyId: erste.lobby.id, name: 'Nachrücker' });
    const fehler1 = await spaeter1.warte(CONTROL.ERROR, 2000);
    assert.ok(fehler1, 'Wie bei START_MATCH wird der Nachrücker abgewiesen');
    assert.match(fehler1.error, /nimmt keine Spieler mehr auf/);
    host1.client.close(); spaeter1.close();

    // --- Weg 2: Start per START_MATCH (Status wird running) ---
    const zweite = await erstelleLobby(url, { teams: 2, seed: 4321, name: 'Host' });
    const host2 = await trittBei(wsUrl, zweite.lobby.id, { name: 'Host', token: zweite.player.token });
    const zweiter2 = await trittBei(wsUrl, zweite.lobby.id, { name: 'Zweiter' });
    host2.client.send(CONTROL.START_MATCH);
    await new Promise(resolve => setTimeout(resolve, 200));
    assert.equal(
      lobbyManager.get(zweite.lobby.id).status, 'running',
      'Nach START_MATCH trägt die Lobby „running"',
    );
    zweiter2.client.close();
    await new Promise(resolve => setTimeout(resolve, 400));
    const spaeter = new TestClient(wsUrl);
    await spaeter.open();
    spaeter.send(CONTROL.JOIN_LOBBY, { lobbyId: zweite.lobby.id, name: 'Nachrücker' });
    const fehler = await spaeter.warte(CONTROL.ERROR, 2000);
    assert.ok(fehler, 'Auf diesem Weg wird der Nachrücker abgewiesen (Status „running")');
    assert.match(fehler.error, /nimmt keine Spieler mehr auf/);
    host2.client.close(); spaeter.close();
  } finally {
    await server.close();
  }
});

test('Niemand springt für den Getrennten ein: sein Zug läuft über die Zeit ab', async () => {
  const { server, url, wsUrl } = await starteServer();
  try {
    const erstellt = await erstelleLobby(url, { teams: 2, seed: 8181, name: 'Host' });
    const lobbyId = erstellt.lobby.id;
    const host = await trittBei(wsUrl, lobbyId, { name: 'Host', token: erstellt.player.token });
    const zweiter = await trittBei(wsUrl, lobbyId, { name: 'Zweiter' });
    const ersterTakt = await host.client.warteAufSnapshot();
    assert.ok(ersterTakt, 'Ohne Snapshot lässt sich das Weiterlaufen nicht belegen');

    zweiter.client.close();
    const taktZwei = await host.client.warteAufTakt(ersterTakt.tick, 6000);
    assert.ok(taktZwei, 'Nach dem Trennen kam kein NEUER Zustand mehr');
    assert.ok(
      taktZwei.tick > ersterTakt.tick,
      'Die Simulation muss weiterlaufen — es gibt keine Bot-KI, die den Platz übernimmt',
    );
    // Die Figuren des Getrennten bleiben im Zustand: Sie sind Spielzustand, kein
    // Beiwerk, und verschwinden nicht, nur weil niemand mehr steuert.
    assert.equal(
      taktZwei.entities.length, 2,
      'Die Einheiten des Getrennten bleiben auf dem Feld',
    );
  } finally {
    await server.close();
  }
});
