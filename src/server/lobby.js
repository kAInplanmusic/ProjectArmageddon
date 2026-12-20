/**
 * In-Memory-Lobby-Verwaltung.
 *
 * Eine Lobby hält Spielerplätze, Wiederbeitritts-Token und die Match-
 * Konfiguration. Zustand liegt bewusst nur im Speicher des autoritativen
 * Servers — es gibt keine Client-Autorität über Slot-Belegung.
 *
 * @module LobbyManager
 */
import { bereinigeFraktionenJePlatz } from '../shared/config/darstellung.js';
import { randomUUID, randomBytes } from 'node:crypto';
import { ORIENTATIONS, TEAM_COLORS, normalisiereFormat, ausrichtungFuerFormat } from '../engine/match.js';
import { getTurnDurationForSize } from '../engine/systems/turnSystem.js';
import { isKnownSidegrade } from '../shared/config/sidegrades.js';
import { normalisiereBiomWahl, normalisiereKartenart } from '../shared/config/gelaende.js';
import { wirksameGroesse } from '../engine/kartenWahl.js';
import { kartenMasseFuer, MAP_GROESSE_AUTO } from '../engine/karte.js';
import { CLASS_DEFINITIONS, LEGACY_CLASS_DEFINITIONS, CLASS_ARCHETYPES } from '../shared/config/classes.js';

export const LOBBY_STATUS = Object.freeze({
  OPEN: 'open',
  RUNNING: 'running',
  FINISHED: 'finished',
});

/**
 * Wie viele FIGUREN eine Lobby fassen darf.
 *
 * Die Matcharten nennen im Kriegsmodus **8 Spieler × 5 Einheiten = 40 Figuren**.
 * Der Motor trägt sie (gemessen: 40 Figuren kosten 0,312 ms je Tick = 1,9 %
 * eines Kerns, `npm run measure:figures`).
 *
 * Eine zweite Grenze für die Zahl der MENSCHEN gibt es nicht mehr: Ein Beitritt
 * belegt ein ganzes Team, und Teams gibt es 2 bis 8 (`TEAM_COLORS`). Die alte
 * Konstante `MAX_LOBBY_PLAYERS = 12` zählte Plätze im Modus „ein Platz je
 * Beitritt" — den gibt es nicht, seit ein Mensch ein Team führt.
 */
export const MAX_LOBBY_FIGURES = 40;

/**
 * Wie viele EINHEITEN ein Team haben darf — also wie viele Einheiten ein Mensch
 * steuert, wenn er ein ganzes Team besetzt.
 *
 * Zwei Grenzen passen zusammen: Die Summe der Figuren darf `MAX_LOBBY_FIGURES`
 * (40) nicht überschreiten, die Einheiten je Team `MAX_PLAYERS_PER_TEAM` (6).
 * Beide müssen zusammenpassen — vorher taten sie es nicht (3 je Team, aber 12 in
 * der Summe).
 *
 * Gemessen: Der Motor trägt 40 Figuren (1,9 % eines Kerns).
 *
 * ## Wer steuert welche Figur (berichtigt 2026-09-20)
 *
 * **Ein Mensch steuert ein TEAM, nicht eine Figur.** Die Matcharten kennen
 * keinen Modus mit einer Einheit je Spieler; sie nennen 3, 4 bzw. 5 Einheiten je
 * Spieler (klein 2–4 × 3, groß 4 × 4, Krieg 6–8 × 5 = bis 40 Figuren). Mit
 * `unitsPerPlayer` (siehe `create`) besetzt ein Beitritt deshalb ein ganzes Team.
 *
 * **Es gibt KEINE Bot-KI.** Teams werden ausschließlich von Menschen gespielt;
 * ein unbesetztes Team ist kein Bot-Team, sondern ein unbesetztes Team, und das
 * Match startet erst, wenn alle Teams besetzt sind (`alleTeamsBesetzt`). Die
 * SPEZIELLEN NPCs (Günther, Geschütze) sind davon unberührt: Sie stecken im
 * Motor, laufen deterministisch mit und besetzen kein Team.
 *
 * Lokal ist es ein Hot-Seat: Der Mensch am Gerät spielt JEDE Figur der Reihe
 * nach — also auch die gegnerischen, weil ein zweiter Mensch am selben Gerät
 * fehlt. Für die Kennzahlen zählt sein EIGENES Team (Team 0).
 *
 * Der Zug läuft dabei immer „jede Einheit einzeln" (S1E1, S2E1, S1E2 — nie
 * zweimal dieselbe Seite hintereinander). Das klassische Modell ist damit
 * umgesetzt und durch `tests/zugreihenfolge.test.js` festgehalten; es ist NICHT
 * das gleichzeitige Ziehen (siehe MASTERDOTO, „Gleichzeitige Züge").
 *
 * *Frühere Fassung (falsch):* „Ein Platz = eine Figur, online besitzt ein Mensch
 * einen Platz." Das beschrieb den Code, nicht das Modell — und widersprach den
 * Matcharten. Der Fehler ist hier festgehalten, damit er nicht zurückkommt.
 */
export const MAX_PLAYERS_PER_TEAM = 6;

/** Längste erlaubte Zeichenkette für Namen und Kennungen aus Clientnachrichten. */
export const NAME_MAX_ZEICHEN = 64;
/** Längster erlaubter Token (der Server vergibt UUIDs mit 36 Zeichen). */
export const TOKEN_MAX_ZEICHEN = 128;
/**
 * Länge des Fortsetzungs-Tokens in Zeichen (Hex).
 *
 * ## Warum ein ZWEITER Token neben `seat.token`
 *
 * `seat.token` ist die Identität eines Beitrags: Mit ihm hängt JEDES Spielkommando
 * (`handleInput`, `handleJump`, …) an einem Platz, und er lebt so lange wie der
 * Platz. Der Fortsetzungs-Token (`CONTROL.RESUME`) hat eine andere Aufgabe und
 * eine andere Lebensdauer: Er ist der SCHLÜSSEL zum Wiedereinstieg nach einem
 * Neuladen und wird beim Match-Ende bewusst entwertet, ohne die Identität des
 * Platzes zu zerstören. Zwei Aufgaben, zwei Schlüssel — würde man den
 * Kommando-Token entwerten, verlöre die laufende Sitzung ihren Bezug; würde man
 * ihn nie entwerten, bliebe ein einmal gesehener Token für immer gültig.
 *
 * 16 zufällige Bytes (`randomBytes`) ergeben 32 Hex-Zeichen = 128 Bit. Das ist
 * derselbe Zufall wie bei einer UUID, nur in der Form, die der Auftrag für RT-1
 * nennt. Geraten wird hier nichts: Der Token wird ausschließlich vom Server
 * erzeugt und verlässt ihn nur im WELCOME an den eigenen Client.
 */
export const RESUME_TOKEN_LAENGE = 32;
const RESUME_TOKEN_MUSTER = /^[0-9a-f]{32}$/;

/**
 * Erzeugt einen Fortsetzungs-Token (32 Hex-Zeichen, kryptografischer Zufall).
 *
 * Bewusst KEIN `Math.random`: Der Token ist ein Zugangsschlüssel zu einem
 * fremden Spielplatz (AGENTS.md §6); ein vorhersagbarer Zufall wäre eine
 * Einladung, fremde Sitze zu übernehmen. Die Engine-Regel „kein `Math.random`
 * in `src/engine` und `src/shared`" (AGENTS.md §2) gilt hier ohnehin nicht —
 * dieser Token ist Sitzungszustand, kein Spielzustand, und beeinflusst keinen
 * Replay.
 */
export function erzeugeResumeToken() {
  return randomBytes(RESUME_TOKEN_LAENGE / 2).toString('hex');
}

/** Ist das ein Token, wie ihn `erzeugeResumeToken` erzeugt? (Formprüfung VOR der Suche) */
export function istResumeToken(wert) {
  return typeof wert === 'string' && RESUME_TOKEN_MUSTER.test(wert);
}

export class LobbyManager {
  #lobbies = new Map();
  #reconnectWindowMs;

  constructor({ reconnectWindowMs = 30_000 } = {}) {
    this.#reconnectWindowMs = reconnectWindowMs;
  }

  create({
    teams = 2, playersPerTeam = null, unitsPerPlayer = null, preset = 'hills', kartentyp = null,
    seed = undefined, hostName = 'Host', hostKontoId = null, orientation = 'landscape', sidegrades = null,
    loadouts = null, fraktionen = null, biom = null, kartenart = null, wiederhergestellt = false,
    /* Kartenform (`24:9` … `1:1`) und Größe (`klein`/`mittel`/`gross`, `krieg` nur lesbar). */
    mapFormat = null, mapSize = 'mittel',
  } = {}) {
    /*
     * Grenzen der Teamzahl.
     *
     * FUND (belegt, Skalierungsplanung): Hier stand **4** — so viele wie es
     * Teamfarben gab. Die Matcharten nennen bis zu 8 Spieler; in 2 Teams mit je
     * 3 Einheiten sind das 6 Figuren, die untergebracht werden müssen.
     *
     * Beide Grenzen richten sich jetzt an derselben Quelle aus: `TEAM_COLORS`.
     * Wer mehr Teams erlaubt, als Farben da sind, bricht die Anzeige — die
     * Zuordnung ist `TEAM_COLORS[teamId]`.
     */
    // Strenge Typprüfung VOR jeder Wirkung (Audit 2026-10-13: Dezimalzahlen, Texte, Objekte und riesige
    // Zeichenketten wurden angenommen und machten die Lobby unbenutzbar).
    if (!Number.isInteger(teams)) throw new Error('teams muss eine ganze Zahl sein');
    if (seed !== undefined && !(Number.isInteger(seed) && seed >= 0 && seed <= 0xFFFFFFFF)) {
      throw new Error('seed muss eine ganze Zahl von 0 bis 4294967295 sein');
    }
    for (const [feld, wert] of [['preset', preset], ['kartentyp', kartentyp], ['hostName', hostName]]) {
      if (wert !== null && wert !== undefined && (typeof wert !== 'string' || wert.length > NAME_MAX_ZEICHEN)) {
        throw new Error(`${feld} muss eine Zeichenkette mit höchstens ${NAME_MAX_ZEICHEN} Zeichen sein`);
      }
    }
    for (const [feld, wert] of [['playersPerTeam', playersPerTeam], ['unitsPerPlayer', unitsPerPlayer]]) {
      if (wert !== null && !Number.isInteger(wert)) throw new Error(`${feld} muss eine ganze Zahl sein`);
    }
    if (teams < 2 || teams > TEAM_COLORS.length) {
      throw new Error(`teams muss zwischen 2 und ${TEAM_COLORS.length} liegen`);
    }
    /*
     * Grenzen der Lobby.
     *
     * `teams`: 2 bis 8. Die Untergrenze ist sachlich (ein Duell braucht zwei
     * Seiten), die Obergrenze kommt aus der Anzeige: Die Teamfarben sind eine
     * feste Liste (`TEAM_COLORS`, 8 Einträge) — und daraus ergibt sich zugleich
     * die Zahl der MENSCHEN, denn ein Mensch führt ein Team.
     *
     * `playersPerTeam`: 1 bis 6 — die Zahl der EINHEITEN je Spieler.
     *
     * FUND (belegt, 2026-09-18): Hier stand eine Grenze von **3**, ohne
     * Begründung im Code. Die Messung zeigte, dass sie nicht nötig war:
     *
     *     Konfiguration   Figuren   Leben min/max   läuft
     *     2 × 4 = 8             8        63 / 104      OK
     *     2 × 5 = 10           10        63 / 104      OK
     *     2 × 6 = 12           12        63 / 104      OK
     *
     * Die alte Grenze 3 war zudem NIE die wirksame: Die Summengrenze lag
     * bereits darüber, also erlaubte die Lobby in der Summe mehr, als sie je
     * Team zuließ. Die beiden Zahlen widersprachen sich.
     *
     * NACHTRAG (2026-09-20): Die wirksame Grenze ist jetzt die FIGURENZAHL
     * (`MAX_LOBBY_FIGURES`, 40 — der Kriegsmodus nennt 8 Spieler × 5 Einheiten).
     * Eine eigene Grenze für „Plätze" gibt es nicht mehr; Menschen sind genau
     * so viele wie Teams.
     */
    /*
     * EINHEITEN JE SPIELER — der Modus der Matcharten (2026-09-20).
     *
     * Die Matcharten nennen 3, 4 bzw. 5 Einheiten JE SPIELER:
     *
     *     klein   2–4 Spieler × 3 Einheiten =  6–12 Figuren
     *     groß      4 Spieler × 4 Einheiten = 16    Figuren
     *     Krieg   6–8 Spieler × 5 Einheiten = 30–40 Figuren
     *
     * **Ein Beitritt = ein TEAM.** Der Mensch steuert ALLE `unitsPerPlayer`
     * Figuren einer Seite. Einen Modus mit einer Einheit je Spieler gibt es
     * nicht, und ein freies Team wird NICHT von einer KI übernommen: Das Match
     * startet erst, wenn alle Teams besetzt sind (`alleTeamsBesetzt`).
     *
     * `playersPerTeam` bleibt als gleichbedeutende Angabe erlaubt (der Motor
     * nennt die Zahl so, und Werkzeuge setzen sie); beide zusammen müssen
     * übereinstimmen.
     */
    const jeSpieler = Math.trunc(Number(unitsPerPlayer ?? playersPerTeam ?? 2));
    if (!Number.isFinite(jeSpieler) || jeSpieler < 1 || jeSpieler > MAX_PLAYERS_PER_TEAM) {
      throw new Error(
        `unitsPerPlayer muss zwischen 1 und ${MAX_PLAYERS_PER_TEAM} liegen (war ${jeSpieler})`,
      );
    }
    if (playersPerTeam !== null && jeSpieler !== Math.trunc(Number(playersPerTeam))) {
      throw new Error(
        `playersPerTeam (${playersPerTeam}) und unitsPerPlayer (${jeSpieler}) widersprechen sich`,
      );
    }
    // Figuren je Team: die eine Zahl, die der Motor braucht.
    const figurenProTeam = jeSpieler;
    const capacity = teams * figurenProTeam;
    /*
     * Die wirksame Grenze ist die FIGURENZAHL.
     *
     * `MAX_LOBBY_FIGURES` (40): Der Kriegsmodus nennt 8 Spieler × 5 Einheiten =
     * 40, und der Motor trägt sie (gemessen: 1,9 % eines Kerns,
     * `npm run measure:figures`).
     *
     * Die Zahl der MENSCHEN ist durch `teams` begrenzt (ein Mensch je Team, 2–8)
     * — dafür braucht es keine eigene Konstante mehr: Ein Beitritt belegt ein
     * Team, und mehr Teams als `teams` gibt es nicht.
     */
    if (capacity > MAX_LOBBY_FIGURES) {
      throw new Error(`Kapazität überschreitet ${MAX_LOBBY_FIGURES} Figuren`);
    }
    /*
     * Kartenform und -größe (Entscheidung 2026-11-05, Paket A2).
     *
     * Sieben Formate zu drei Stufen; `krieg` bleibt nur zum Lesen alter
     * Aufzeichnungen. Beide Angaben werden TOLERANT geprüft: Eine unbekannte
     * Form oder Stufe fällt auf die Vorgabe zurück (16:9/mittel), wie die übrige
     * Konfiguration — ein Tippfehler darf kein Match verhindern.
     *
     * Eine ausdrückliche Form ersetzt die alte Ausrichtung: Sie bestimmt, ob
     * die Karte hoch oder quer steht. Die Regel „neue Partien nur quer"
     * (2026-11-04) gilt deshalb nur noch für Lobbys OHNE Formangabe; die
     * sieben Formate schließen Hochformate ausdrücklich ein.
     */
    const formGewaehlt = typeof mapFormat === 'string' && mapFormat.length > 0;
    if (!formGewaehlt) {
      if (!ORIENTATIONS.includes(orientation)) throw new Error(`Unbekannte Ausrichtung: ${orientation}`);
      /*
       * Nur Querformat (Entscheidung des Auftraggebers 2026-11-04: „Nimm Hochformat ganz raus").
       *
       * Eine NEUE Lobby mit `portrait` wird abgelehnt, nicht still auf Querformat gesetzt: Wie bei
       * einer unbekannten Ausrichtung wäre ein stiller Ersatz eine andere Karte als bestellt. Die
       * Engine kennt das Hochformat weiter (`MAP_SIZES['9:16']`), damit alte Aufzeichnungen
       * unverändert laufen (AGENTS.md §2). Ausnahme ist die Wiederherstellung nach einem Neustart
       * (`persistence.js`, `wiederhergestellt: true`): Das Match lief schon vor der Entscheidung und
       * darf zu Ende gespielt werden.
       */
      if (orientation !== 'landscape' && !wiederhergestellt) {
        throw new Error('Hochformat wird nicht mehr angeboten: neue Partien nur im Querformat');
      }
    }
    const kartenformat = normalisiereFormat(formGewaehlt ? mapFormat : null, orientation);
    // `kolossal` gibt es nur auf 1:1 (5760²); auf jedem anderen Format wird die Lobby als `riesig` geführt (gleiche Maße und Zugzeit
    // wie in der Engine), damit sie nichts nennt, was es nicht gibt. Unbekanntes wird wie bisher `mittel`.
    const kartenGroesse = wirksameGroesse(mapSize, kartenformat);
    // „Automatisch“ (TODO 2.12b(3)): Dieselbe Flächenrechnung wie im Motor
    // (`kartenMasseFuer` mit denselben Teams, Format und Seed) — Lobby und
    // Motor nennen damit dieselbe Zugzeit. Ohne Seed (freie API) gilt der
    // Wert bis zum Sessionstart als Andeutung; verbindlich ist der Motor.
    const autoMasse = kartenGroesse === MAP_GROESSE_AUTO ? kartenMasseFuer(teams, kartenformat, seed) : null;
    const ausrichtung = formGewaehlt ? ausrichtungFuerFormat(kartenformat) : orientation;

    /*
     * Sidegrades prüfen — aber TOLERANT.
     *
     * Eine unbekannte Kennung wird auf `null` gesetzt, nicht abgelehnt: Sie
     * wirkt dann wie „kein Sidegrade", genau wie in `combatProfile()`. Der
     * Grund ist derselbe — ein Tippfehler oder eine Kennung aus einer älteren
     * Fassung darf ein Match nicht verhindern, und ein fehlendes Sidegrade ist
     * kein Fehler.
     *
     * Anders als bei `orientation`, wo ein falscher Wert abgelehnt wird: Dort
     * wäre ein stiller Ersatz eine andere KARTE als bestellt, also ein sichtbar
     * anderes Spiel. Beim Sidegrade ist der neutrale Zustand unschädlich.
     */
    const geprüfteSidegrades = Array.isArray(sidegrades)
      ? sidegrades
        .slice(0, capacity)
        .map(s => (isKnownSidegrade(s) ? s : null))
      : null;

    /*
     * Loadouts: Klasse und Archetyp je Platz — ebenfalls TOLERANT geprüft.
     *
     * Unbekannte Kennungen werden auf `null` gesetzt (dann gilt der Platzwert),
     * statt die Lobby abzulehnen. Dieselbe Haltung wie bei den Sidegrades: Eine
     * Konfiguration mit Tippfehler soll spielbar bleiben, und ein fehlender
     * Eintrag ist kein Fehler.
     */
    const geprüfteLoadouts = Array.isArray(loadouts)
      ? loadouts.slice(0, capacity).map(eintrag => {
        if (!eintrag || typeof eintrag !== 'object') return null;
        const klasse = CLASS_DEFINITIONS[eintrag.classId] || LEGACY_CLASS_DEFINITIONS[eintrag.classId]
          ? eintrag.classId : null;
        const archetyp = CLASS_ARCHETYPES[eintrag.archetypeId] ? eintrag.archetypeId : null;
        if (!klasse && !archetyp) return null;
        return {
          ...(klasse ? { classId: klasse } : {}),
          ...(archetyp ? { archetypeId: archetyp } : {}),
        };
      })
      : null;

    const id = randomUUID().slice(0, 8);
    const lobby = {
      id,
      teams,
      // Figuren je Team — die Zahl, die der Motor liest.
      playersPerTeam: figurenProTeam,
      /*
       * Einheiten je Spieler (3/4/5) oder `null` für die alte Aufteilung.
       *
       * `null` heißt: Ein Beitritt belegt EINEN Platz (Werkzeuge, Tests und
       * Replays aus einer älteren Fassung). Ein Wert heißt: Ein Beitritt besetzt
       * ein ganzes Team — der Modus der Matcharten.
       */
      unitsPerPlayer: jeSpieler,
      capacity,
      preset,
      /*
       * Der Kartentyp des neuen Generators (`terrainGen2`).
       *
       * Wie `preset` gehört er zur Lobby-Konfiguration: Der Server baut das
       * Gelände autoritativ, damit alle Teilnehmer dieselbe Karte sehen. Ein
       * unbekannter Wert fällt im Generator auf die Vorgabe zurück — der
       * Server muss ihn deshalb nicht gegen eine Liste prüfen.
       */
      kartentyp,
      // Biomwahl (`config/gelaende.js`): Sonderbiom, `klassisch` oder `null` (der Seed entscheidet); Unbekanntes wird `null`.
      biom: normalisiereBiomWahl(biom),
      // Kartenvorlage (ab Geländefassung 6): Unbekanntes wird `null` (der Seed zieht die Art).
      kartenart: normalisiereKartenart(kartenart),
      // Ausrichtung gehört zur Lobby: sie bestimmt die Kartengröße und muss für
      // alle Teilnehmer dieselbe sein.
      orientation: ausrichtung,
      // Kartenform und -stufe (2026-11-05): Sie bestimmen Maße UND Zugzeit.
      mapFormat: kartenformat,
      mapSize: kartenGroesse,
      // Die Zugzeit kommt aus DERSELBEN Quelle wie im Motor (30/40/50 s) —
      // die Spielerzahl beeinflusst sie nicht mehr. „Automatisch“ rechnet
      // aus der Fläche (TODO 2.12b(3)).
      turnDurationMs: getTurnDurationForSize(kartenGroesse, autoMasse),
      // Sidegrades je Spielerplatz — Teil der Match-Konfiguration wie `preset`.
      sidegrades: geprüfteSidegrades,
      // Klassenwahl je Spielerplatz — ebenfalls Konfiguration, kein Zufall.
      loadouts: geprüfteLoadouts,
      // Darstellung: Fraktion je Platz (nur Anzeige, nicht im Replay-Kopf).
      fraktionen: bereinigeFraktionenJePlatz(fraktionen, capacity),
      seed,
      status: LOBBY_STATUS.OPEN,
      createdAt: Date.now(),
      seats: [],
    };
    this.#lobbies.set(id, lobby);

    const host = this.join(id, { name: hostName, kontoId: hostKontoId });
    /*
     * Der Host-Platz ist RESERVIERT, nicht verbunden (SRV-2).
     *
     * `create` läuft über HTTP (`POST /api/lobby/create`); ein Socket existiert
     * zu diesem Zeitpunkt nicht. Vorher stand der Platz hier auf `connected: true`
     * — ein Host, dessen Browser nie verband, verfiel nie, zählte als verbundener
     * Mensch (`alleTeamsBesetzt`) und hielt sein Team besetzt. Jetzt beginnt sein
     * Reconnect-Fenster mit dem Anlegen: Verbindet er sich (Beitritt mit Token),
     * steht er auf `connected: true`; sonst verfällt das Team in
     * `pruneDisconnected` wie bei jedem getrennten Menschen.
     */
    const jetzt = Date.now();
    const hostPlaetze = lobby.seats.filter(seat => seat.token === host.token);
    for (const seat of hostPlaetze) {
      seat.connected = false;
      seat.disconnectedAt = jetzt;
    }
    return { lobby: this.describe(id), player: this.#antwort(lobby, hostPlaetze[0], hostPlaetze, { resumed: false }) };
  }

  get(id) {
    return this.#lobbies.get(id) ?? null;
  }

  /**
   * Setzt eine bereits aufgebaute Lobby unter ihrer ID ein (Wiederherstellung
   * nach Serverneustart). Erwartet ein vollständiges Lobby-Objekt.
   */
  restoreWithId(lobby) {
    if (!lobby || typeof lobby.id !== 'string') {
      throw new TypeError('Lobby mit gültiger ID erwartet');
    }
    this.#lobbies.set(lobby.id, lobby);
    return lobby;
  }

  describe(id) {
    const lobby = this.get(id);
    if (!lobby) return null;
    /*
     * „Belegt" zählt MENSCHEN, nicht Plätze.
     *
     * Ein Mensch belegt ein ganzes Team — bei drei Einheiten sind das drei
     * Plätze, aber EIN Spieler. Die alte Zählung (`seats.length`) hätte „3 von
     * 2" gemeldet, obwohl erst ein Mensch da ist.
     *
     * `seatsTotal` ist deshalb die Zahl der TEAMS: So viele Menschen passen
     * hinein. `capacity` bleibt die Zahl der Figuren.
     */
    const beitritte = new Set(lobby.seats.map(seat => seat.token));
    const plaetze = lobby.teams;
    return {
      id: lobby.id,
      teams: lobby.teams,
      playersPerTeam: lobby.playersPerTeam,
      unitsPerPlayer: lobby.unitsPerPlayer ?? null,
      capacity: lobby.capacity,
      preset: lobby.preset,
      orientation: lobby.orientation,
      // Form und Stufe samt Zugzeit — die Lobby zeigt damit dieselbe Zahl, die
      // der Motor durchsetzt (eine Quelle: `getTurnDurationForSize`; „automatisch“
      // wie im Motor aus der Fläche, TODO 2.12b(3)).
      mapFormat: lobby.mapFormat ?? '16:9',
      mapSize: lobby.mapSize ?? 'mittel',
      turnDurationMs: getTurnDurationForSize(lobby.mapSize, lobby.mapSize === MAP_GROESSE_AUTO
        ? kartenMasseFuer(lobby.teams, lobby.mapFormat ?? '16:9', lobby.seed) : null),
      // Die Sidegrades gehören in die Beschreibung: Ohne sie sähe der Client
      // nicht, mit welchem Profil die Figuren antreten.
      sidegrades: Array.isArray(lobby.sidegrades) ? [...lobby.sidegrades] : null,
      loadouts: Array.isArray(lobby.loadouts) ? lobby.loadouts.map(l => (l ? { ...l } : null)) : null,
      fraktionen: Array.isArray(lobby.fraktionen) ? [...lobby.fraktionen] : null,
      status: lobby.status,
      // Belegt = reservierte Plätze. Die Entity-ID existiert erst, wenn ein
      // Match gestartet und die Welt erzeugt wurde.
      occupied: beitritte.size,
      seatsOccupied: lobby.seats.length,
      seatsTotal: plaetze,
      connected: new Set(
        lobby.seats.filter(seat => seat.connected).map(seat => seat.token),
      ).size,
      seats: lobby.seats.map(seat => ({
        seatIndex: seat.seatIndex,
        figureIndex: seat.figureIndex ?? seat.seatIndex,
        name: seat.name,
        entityId: seat.entityId,
        connected: seat.connected,
        teamId: seat.teamId ?? seat.seatIndex % lobby.teams,
        unitIndex: seat.unitIndex ?? 0,
      })),
    };
  }

  /**
   * Lobbys für die Auswahlliste im Menü.
   *
   * Entschiedene Lobbys werden ausgelassen: Sie lassen sich nicht mehr
   * betreten (`join` lehnt bei status !== OPEN ab), und ihre Anzeige wäre eine
   * Sackgasse. In der Entwicklungsdatei sammelten sich 258 davon an und
   * verdeckten die spielbaren Einträge vollständig.
   *
   * @param {object} [optionen]
   * @param {boolean} [optionen.mitBeendeten=false] - auch entschiedene zeigen
   */
  list({ mitBeendeten = false } = {}) {
    return [...this.#lobbies.values()]
      .filter(lobby => mitBeendeten || lobby.status !== LOBBY_STATUS.FINISHED)
      .map(lobby => this.describe(lobby.id));
  }

  /**
   * Belegt ein TEAM.
   *
   * **Ein Beitritt = ein Team.** Ein Mensch führt alle `unitsPerPlayer` Figuren
   * einer Seite; einen Modus mit einer Einheit je Spieler gibt es nicht (siehe
   * die Matcharten). Freie Teams werden NICHT von einer KI übernommen — das
   * Match startet erst, wenn alle Teams von Menschen besetzt sind
   * (`alleTeamsBesetzt`).
   *
   * Der Rückgabewert trägt `seats` (alle Plätze dieses Beitrags) und `entityIds`
   * (alle Figuren; erst nach dem Matchstart gefüllt): Bei einem Team sind das
   * mehrere, und wer nur `entityId` liest, sähe eine einzige.
   */
  join(lobbyId, { name = 'Spieler', token = null, kontoId = null } = {}) {
    const lobby = this.get(lobbyId);
    if (!lobby) throw new Error('Lobby nicht gefunden');
    /*
     * Eingaben des Clients prüfen (AGENTS.md §6). Fund (Audit 2026-10-29): `name` kam ungeprüft aus der
     * Nachricht; ein Objekt oder 400 Zeichen landeten in `seat.name`, in `describe()`, in der Sicherung
     * und auf den Bildschirmen der Mitspieler. Dieselbe Grenze wie bei `create` (`hostName`).
     */
    if (name === null) name = 'Spieler'; // `create` lässt `hostName: null` zu
    if (typeof name !== 'string' || name.length > NAME_MAX_ZEICHEN) {
      throw new Error(`name muss eine Zeichenkette mit höchstens ${NAME_MAX_ZEICHEN} Zeichen sein`);
    }
    if (token !== null && (typeof token !== 'string' || token.length > TOKEN_MAX_ZEICHEN)) {
      throw new Error('token muss eine Zeichenkette oder null sein');
    }
    if (kontoId !== null && typeof kontoId !== 'string') {
      throw new Error('kontoId muss eine Zeichenkette oder null sein');
    }

    // Wiederverbindung: bekannter Token holt ALLE seine Plätze zurück.
    if (token) {
      const vorhandene = lobby.seats.filter(seat => seat.token === token);
      if (vorhandene.length > 0) {
        for (const seat of vorhandene) {
          seat.connected = true;
          seat.disconnectedAt = null;
          // Ein bisheriger Gast-Platz, der jetzt mit Konto fortgesetzt wird,
          // bekommt die Kontokennung nachgetragen — sonst zählte die Partie
          // nicht, obwohl der Mensch angemeldet ist.
          if (kontoId && !seat.kontoId) seat.kontoId = kontoId;
        }
        return this.#antwort(lobby, vorhandene[0], vorhandene, { resumed: true });
      }
    }

    if (lobby.status !== LOBBY_STATUS.OPEN) throw new Error('Lobby nimmt keine Spieler mehr auf');

    /*
     * Ein Konto = ein Platz je Lobby.
     *
     * Ohne diese Regel könnte derselbe Mensch mit zwei Tabs beide Teams
     * besetzen: Die Partie zählte (zwei „angemeldete Menschen" wären es zwar
     * nicht, aber zwei Plätze mit demselben Konto), und ein Konto könnte gegen
     * sich selbst Elo sammeln. Der Token-Weg (Wiederverbindung) ist davon nicht
     * betroffen — er kehrt oben schon zurück.
     */
    if (kontoId && lobby.seats.some(seat => seat.kontoId === kontoId)) {
      throw new Error('Dieses Konto spielt in dieser Lobby bereits');
    }

    const belegteTeams = new Set(lobby.seats.map(seat => seat.teamId));
    let teamId = -1;
    for (let t = 0; t < lobby.teams; t += 1) {
      if (!belegteTeams.has(t)) { teamId = t; break; }
    }
    if (teamId < 0) {
      throw new Error(`Alle ${lobby.teams} Teams sind besetzt — kein Platz frei`);
    }

    const neuerToken = randomUUID();
    const seats = [];
    for (let unitIndex = 0; unitIndex < lobby.playersPerTeam; unitIndex += 1) {
      seats.push({
        // Figur-Slot des Motors: `#spawnPlayers` setzt `teamId = index % teams`.
        figureIndex: unitIndex * lobby.teams + teamId,
        seatIndex: lobby.seats.length + seats.length,
        playerIndex: teamId,
        teamId,
        unitIndex,
        name,
        token: neuerToken,
        /*
         * Fortsetzungs-Token (RT-1): je Sitzplatz eigner Zufall, im WELCOME an
         * den Client. Bewusst je Platz und nicht je Beitrag — der Auftrag nennt
         * „je Sitzplatz", und ein Platz ist die kleinste Einheit, die der
         * Server einem Socket zuordnet. Fortgesetzt wird immer der ganze
         * BEITRITT (alle Plätze mit demselben `token`), weil ein Mensch ein
         * Team führt; der Token des ersten Platzes genügt dafür als Schlüssel.
         */
        resumeToken: erzeugeResumeToken(),
        connected: true,
        disconnectedAt: null,
        entityId: null,
        /**
         * Kontokennung des Menschen an diesem Platz (oder null = Gast).
         *
         * Sie entscheidet, ob die Partie in die Rangliste zählt: Nur Plätze mit
         * Konto zählen, und eine Partie braucht mindestens zwei davon. Sie ist
         * KEINE Berechtigung — der Platz gehört weiterhin dem Token.
         */
        kontoId,
      });
    }
    lobby.seats.push(...seats);
    return this.#antwort(lobby, seats[0], seats, { resumed: false });
  }

  /**
   * Ist die Lobby vollständig? — Jedes Team hat einen VERBUNDENEN Menschen.
   *
   * DAS ist die Startbedingung. Ohne sie müsste eine KI einspringen, und die
   * gibt es nicht: Ein unbesetztes Team ist kein Bot-Team, sondern ein
   * unbesetztes Team.
   *
   * „Verbunden" gehört zur Bedingung, nicht nur „beansprucht": Nach einem
   * Serverneustart stehen die Teams in der Sicherung, aber ihre Menschen sind
   * erst wieder da, wenn sie sich verbinden. Vorher loszulaufen hieße, gegen
   * leere Plätze zu spielen.
   */
  alleTeamsBesetzt(lobbyId) {
    const lobby = typeof lobbyId === 'string' ? this.get(lobbyId) : lobbyId;
    if (!lobby) return false;
    const belegt = new Set(
      lobby.seats.filter(seat => seat.token !== null && seat.connected).map(seat => seat.teamId),
    );
    for (let t = 0; t < lobby.teams; t += 1) {
      if (!belegt.has(t)) return false;
    }
    return true;
  }

  /**
   * Setzt einen BEITRITT über seinen Fortsetzungs-Token fort (RT-1).
   *
   * Der Token wird NICHT gegen `seat.token` getauscht: Der Platz behält seine
   * Identität, der neue Socket wird nur an ihn gebunden. Dadurch ist ein
   * Fortsetzen für die Spielbefehle ununterscheidbar von einer normalen
   * Wiederverbindung — der Zug läuft weiter, niemand bekommt einen zweiten Platz.
   *
   * Gesucht wird über ALLE Lobbys: Der Client nennt in `CONTROL.RESUME` nur den
   * Token (die Lobby-ID ist eine Hilfe für die Fehlermeldung, keine Bedingung).
   * Ein Token, der zu keiner Lobby mehr gehört — abgelaufenes Reconnect-Fenster,
   * Match-Ende, Serverneustart —, liefert `null`.
   *
   * ## Warum die Suche linear ist
   *
   * Ein Index `resumeToken -> Platz` wäre ein zweiter Zustand, der bei
   * `pruneDisconnected`, `restoreWithId` und beim Entwerten mitgepflegt werden
   * müsste — und genau solche Schattenkopien sind hier schon mehrfach veraltet.
   * Es gibt wenige Lobbys und wenige Plätze; die Suche kostet nichts Messbares.
   *
   * @param {string} resumeToken
   * @returns {{lobby: object, seat: object, seats: object[]}|null}
   */
  resume(resumeToken) {
    if (!istResumeToken(resumeToken)) return null;
    for (const lobby of this.#lobbies.values()) {
      const seat = lobby.seats.find(entry => entry.resumeToken === resumeToken);
      if (!seat) continue;
      // Der ganze Beitrag kommt zurück — ein Mensch führt ein Team.
      const seats = lobby.seats.filter(entry => entry.token === seat.token);
      if (seats.length === 0) return null;
      for (const entry of seats) {
        entry.connected = true;
        entry.disconnectedAt = null;
      }
      return { lobby, seat, seats };
    }
    return null;
  }

  /**
   * Entwertet alle Fortsetzungs-Token einer Lobby (Match-Ende, Abbruch).
   *
   * Der Platz und sein `token` bleiben bestehen: Eine Revanche über den
   * Kommandopfad (`JOIN_LOBBY` mit Token) ist weiter möglich, aber ein
   * entschiedenes Match lässt sich nicht mehr „fortsetzen" — es gibt nichts
   * fortzusetzen. Ohne diese Zeile bliebe der Schlüssel zu einer beendeten
   * Partie für immer gültig.
   *
   * @param {string} lobbyId
   * @returns {number} Zahl der entwerteten Plätze
   */
  entwerteResumeToken(lobbyId) {
    const lobby = this.get(lobbyId);
    if (!lobby) return 0;
    let anzahl = 0;
    for (const seat of lobby.seats) {
      if (seat.resumeToken) {
        seat.resumeToken = null;
        anzahl += 1;
      }
    }
    return anzahl;
  }

  /** Antwort auf einen Beitritt: alle Plätze und Figuren dieses Menschen. */
  #antwort(lobby, seat, seats, { resumed }) {
    /*
     * Der Fortsetzungs-Token verlässt den Server NUR im WELCOME am eigenen
     * Socket (RT-1) — nicht in der HTTP-Antwort von `create` und nicht in
     * `describe()`, die beide die Lobby nach außen beschreiben. Deshalb wird er
     * hier ausdrücklich abgezogen statt mitgespreizt: Wer die Beitrittsantwort
     * liest, braucht ihn nicht, und ein Token in einer HTTP-Antwort wäre ein
     * zweiter Weg nach draußen, den niemand mehr überblickt.
     */
    const { resumeToken: _resumeToken, ...ohneResumeToken } = seat;
    return {
      ...ohneResumeToken,
      lobbyId: lobby.id,
      resumed,
      // Alle Plätze dieses Beitritts — bei einem Team mehrere.
      seats: seats.map(entry => {
        const kopie = { ...entry };
        delete kopie.resumeToken;
        return kopie;
      }),
      entityIds: seats.map(entry => entry.entityId).filter(id => id !== null),
    };
  }

  /**
   * Markiert einen BEITRITT als getrennt und startet das Reconnect-Fenster.
   *
   * Alle Plätze desselben Tokens: Ein Mensch führt ein ganzes Team. Nur den
   * ersten Platz zu trennen wäre falsch — die übrigen Figuren gälten als
   * „verbunden" und der Mensch wäre halb da.
   *
   * Für seine Züge springt NIEMAND ein: Es gibt keine Bot-KI. Bis er
   * wiederkommt, läuft sein Zug über die Zugzeit ab.
   *
   * RT-2: In einer laufenden Lobby (Status RUNNING) werden Plätze nach Ablauf
   * des Reconnect-Fensters NICHT entfernt (`pruneDisconnected` überspringt
   * RUNNING-Lobbys). Der Platz bleibt reserviert, damit der ursprüngliche
   * Mensch auch später noch wiederkommen kann. Nur Lobbys im Status OPEN
   * (Wartephase) geben Plätze frei für Nachrücker.
   */
  disconnect(lobbyId, token) {
    const lobby = this.get(lobbyId);
    if (!lobby) return null;
    const seats = lobby.seats.filter(entry => entry.token === token);
    if (seats.length === 0) return null;
    for (const seat of seats) {
      seat.connected = false;
      seat.disconnectedAt = Date.now();
    }
    return seats[0];
  }

  /** Entfernt abgelaufene Beitritte. Gibt die betroffenen Token zurück. */
  pruneDisconnected(now = Date.now()) {
    const removed = [];
    for (const lobby of this.#lobbies.values()) {
      /*
       * RT-2: In einer laufenden Lobby (Status RUNNING) werden Plätze NICHT
       * entfernt — sie bleiben reserviert, damit der ursprüngliche Mensch
       * auch nach Ablauf des Reconnect-Fensters noch wiederkommen kann.
       * Nur Lobbys im Status OPEN (Wartephase) geben Plätze frei.
       */
      if (lobby.status === LOBBY_STATUS.RUNNING) continue;

      /*
       * Ein ganzes TEAM verfällt zusammen.
       *
       * Sonst bliebe nach dem Fenster eine halbe Mannschaft übrig: Zwei von drei
       * Einheiten fielen weg, die dritte stünde als „verbunden" da. Und das Team
       * wäre für einen neuen Menschen nicht mehr frei.
       */
      const abgelaufen = new Set();
      for (const seat of lobby.seats) {
        if (seat.connected || seat.disconnectedAt === null) continue;
        if (now - seat.disconnectedAt < this.#reconnectWindowMs) continue;
        abgelaufen.add(seat.token);
      }
      // Ein Eintrag je BEITRITT, nicht je Platz: Sonst stünde derselbe Mensch
      // dreimal in der Liste, nur weil er drei Einheiten führt.
      for (const token of abgelaufen) {
        const erster = lobby.seats.find(seat => seat.token === token);
        removed.push({ lobbyId: lobby.id, token, name: erster?.name ?? null });
      }
      lobby.seats = lobby.seats.filter(seat => !abgelaufen.has(seat.token));
      lobby.seats.forEach((seat, index) => { seat.seatIndex = index; });
    }
    return removed;
  }

  markRunning(lobbyId) {
    const lobby = this.get(lobbyId);
    if (!lobby) return null;
    lobby.status = LOBBY_STATUS.RUNNING;
    return lobby;
  }

  markFinished(lobbyId) {
    const lobby = this.get(lobbyId);
    if (!lobby) return null;
    lobby.status = LOBBY_STATUS.FINISHED;
    return lobby;
  }

  close(lobbyId) {
    return this.#lobbies.delete(lobbyId);
  }

  /**
   * Alle Lobbys als Rohobjekte (nicht die beschreibende Ansicht).
   *
   * Nötig für die Persistenz: `list()` liefert nur die nach außen sichtbaren
   * Felder, während zum Speichern auch Sitze und Token gebraucht werden.
   */
  all() {
    return [...this.#lobbies.values()];
  }

  get size() {
    return this.#lobbies.size;
  }
}

export default LobbyManager;
