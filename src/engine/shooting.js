/**
 * Der Schieß-Ablauf als eigenständige, reine Funktionen.
 *
 * ## Warum diese Datei
 *
 * `fire()` stand in `MatchController` und war 211 Zeilen lang — der heiße
 * Stein der Schießerei. Sie war gleichzeitig für Validierung, Sichtlinie,
 * Munitionsverbrauch, Selbstwirkung, Hitscan, Projektil-Spawn und Ereignisse
 * zuständig und griff dabei 20-mal in private Felder.
 *
 * Diese Datei lagert den **Ablauf** des Schießens aus. Das Muster ist dasselbe
 * wie bei `stateSnapshot.js` (W1-4a): Der Match baut eine **Quelle** — ein
 * schlichtes Objekt mit genau den Werten, die das Schießen liest — und gibt sie
 * an **reine Funktionen**. Keine Objektbindung, keine privaten Felder — nur die
 * Quelle.
 *
 * ## Was hier liegt — und was nicht
 *
 * Hier liegt der ABLAUF: `fire` (Validierung, Verzweigung, Selbstwirkung),
 * `applySelfEffect` (was ein Schuss mit dem SCHÜTZEN macht), `resolveStrike`
 * (Anflugart), `projectileLifetime`, `aimPreview`, `hasLineOfSight`,
 * `launchOrigin` und `fuseTicksFor`.
 *
 * Im Match bleiben die PRIMITIVE, die an Kartenmaß oder Terrainzugriff hängen:
 * `resolveHitscan` (Strahllänge = `maxRange × weitenFaktor(Kartenbreite)`),
 * `launchVector` (Abschussgeschwindigkeit mit `kartenbreite`), `findMuzzle` und
 * `playerAt`. `shooting.js` ruft sie über die Quelle. Eine zweite Fassung hier
 * wäre genau die Doppelregel, die `tests/reichweite-konsistenz.test.js`
 * festhält.
 *
 * ## Die Schnittstelle
 *
 * Die Quelle (`#schussQuelle()` in `match.js`) hat diese Felder:
 *
 *   world, terrain, events, inventory, statuses, players, turnOrder,
 *   shotsInFlight, width, height, status, activePlayerId, rng,
 *   isPlayerAlive(id), cooldownFor(id, weaponId), surfaceYAt(x),
 *   deployTurret(id, effect), legeMine(id, {angle, power}), applyTargetEffect(effect, target, attacker),
 *   applyCooldown(id, weapon),
 *   hasFired() -> boolean, markFired(id), endTurn(),
 *   resolveHitscan(ox, oy, angle, power, weapon, shooterId),
 *   findMuzzle(ox, oy, dirX, dirY, shooterId),
 *   playerAt(x, y, excludeId), launchVector(playerId, angle, power, weapon)
 *
 * Wer ein Feld umbenennt, zieht `#schussQuelle()` mit — beide gehören
 * zusammen.
 *
 * @module shooting
 */
import { PORTAL_REGEL } from '../shared/config/bodenobjekte.js';
import { beameZumPortal } from './portal.js';
import { validateCommand } from '../shared/validation.js';
import { getWeapon } from '../shared/config/weapons.js';
import { getWaffe, WAFFEN_BOOT, WAFFEN_TREFFER, WAFFEN_VORSTRAHL, WAFFEN_SICHT, WAFFEN_KLASSE, WAFFEN_NACHSCHUB, WAFFEN_STREU, WAFFEN_FEUERWESEN, WAFFEN_ENTSCHEIDUNG } from '../shared/config/waffen-fassung.js';
import { WIND_JE_ZUG, WIND_FAKTOR_MAX } from '../shared/config/wind.js';
import { combatProfile, klassenKennung } from '../shared/config/classes.js';
import { PLAYER_HALF_HEIGHT, PLAYER_HALF_WIDTH } from '../shared/config/player.js';
import { bodenNaheHoehe } from './boden.js';
import { bootFahrt } from './bootFahrt.js';
import { istZuendzeit } from '../shared/config/waffen-f21.js';
import { raycastSegment, simulateFlight, PROJECTILE_GRAVITY, PROJECTILE_DRAG } from '../shared/ballistics.js';
import { weitenFaktor } from '../shared/reichweite.js';
import { damageTypeId } from './damageTypes.js';
import { wendeElementAn } from './elementSpur.js';
import {
  buildEffect, SELF_TARGET_KINDS, EFFECT_KIND, RANDOM_EFFECT_POOL,
} from './specials.js';

/*
 * Mindestwerte für Zufallswaffen, damit auch schwache Waffen spürbar wirken.
 * Sie standen früher in `match.js`; sie gehören zur Wirkung eines Schusses und
 * liegen deshalb hier — bei `applySelfEffect`, das sie benutzt.
 */
const SPECIAL_HEAL_MIN = 35;
const SPECIAL_SHIELD_MIN = 40;
const RANDOM_MOVE_DISTANCE = 60;

/**
 * Feuert mit der aktiven Waffe — die vollständige Schießlogik.
 *
 * Die Funktion ist ein reiner Ablauf über die `quelle`: Sie validiert, prüft
 * Sichtlinie und Munition, und verzweigt dann in Selbstwirkung, Hitscan oder
 * Projektil-Spawn. Der Match ruft sie aus `fire()` auf und meldet das
 * Ergebnis unverändert weiter.
 *
 * @param {object} quelle - die Schnittstelle (siehe Modulkopf)
 * @param {number} playerId
 * @param {number} angle
 * @param {number} power
 * @param {string|null} weaponId
 * @returns {{ok:boolean, errors?:string[], projectileId?:number|null, hit?:object|null, special?:object}}
 */
export function fire(quelle, playerId, angle, power, weaponId = null, zuendzeit = null) {
  // Vom Seil (Seilfassung 2, `engine/seil.js`): alles außer Nahkampf; ein Schuss löst das Seil (der Schwung bleibt).
  const vomSeil = quelle.seil?.vorWaffe(playerId, weaponId ?? quelle.inventory.getActiveWeaponId(playerId)) ?? null;
  if (vomSeil && !vomSeil.ok) return vomSeil;
  const ergebnis = feuere(quelle, playerId, angle, power, weaponId, zuendzeit);
  if (vomSeil && ergebnis.ok) quelle.seil.loesen(playerId, 'waffe');
  return ergebnis;
}

function feuere(quelle, playerId, angle, power, weaponId, zuendzeit = null) {
  const errors = [];
  if (quelle.status !== 'playing') errors.push('Match läuft nicht');
  if ((quelle.turnPauseMs ?? 0) > 0) errors.push('Zugpause: der Zug beginnt gleich');

  const command = validateCommand(
    { playerId, angle, power, weaponId, tick: quelle.world.tickCount, type: 'fire' },
    {
      currentTick: quelle.world.tickCount,
      activePlayerId: quelle.activePlayerId,
      knownPlayerIds: quelle.turnOrder,
      vollkreis: quelle.zielVollkreis === true, // Biomregel 14: Planet, ganzer Kreis (TODO 2.12a C3)
    }
  );
  if (!command.valid) return { ok: false, errors: command.errors };
  if (errors.length > 0) return { ok: false, errors };

  if (!quelle.isPlayerAlive(playerId)) {
    return { ok: false, errors: ['Spieler ist nicht mehr aktiv'] };
  }

  const resolvedWeaponId = weaponId ?? quelle.inventory.getActiveWeaponId(playerId);
  let weapon = resolvedWeaponId ? getWaffe(resolvedWeaponId, quelle.waffenFassung) : null;
  if (!weapon) return { ok: false, errors: ['Keine Waffe ausgewählt'] };
  /*
   * Fassung 21 (Entscheidung 10): Der Schütze stellt die Zündzeit einer Zünderwaffe auf 1, 3 oder 5 s (wie Worms).
   * Ohne Angabe bleibt der Katalogwert der Waffe. Die Eingabe wird hier gegen die erlaubten Werte geprüft (der Server
   * vertraut dem Client nicht); bis Fassung 20 und bei Waffen ohne Zünder bleibt sie ohne Wirkung und wird abgelehnt
   * nur, wenn sie ungültig ist. Die Zeit steckt in einer Kopie der Waffe: Lebensdauer und Zünder lesen sie von dort.
   */
  if (zuendzeit !== null && zuendzeit !== undefined) {
    if (!istZuendzeit(zuendzeit)) return { ok: false, errors: ['Zündzeit muss 1, 3 oder 5 Sekunden sein'] };
    if (quelle.waffenFassung >= WAFFEN_ENTSCHEIDUNG && (weapon.fuseTime ?? 0) > 0 && weapon.fuseTime !== zuendzeit) {
      weapon = Object.freeze({ ...weapon, fuseTime: zuendzeit });
    }
  }

  // Nachladezeit prüfen, BEVOR Munition verbraucht wird — sonst kostet ein
  // abgelehnter Schuss eine Ladung.
  const restCooldown = quelle.cooldownFor(playerId, weapon.id);
  if (restCooldown > 0) {
    return {
      ok: false,
      errors: [`${weapon.displayName} lädt nach — noch ${restCooldown} ${restCooldown === 1 ? 'Zug' : 'Züge'}`],
      cooldown: restCooldown,
    };
  }

  /*
   * EIN Schuss je Zug.
   *
   * Fund (belegt): Diese Prüfung fehlte. Der Zug endet erst, wenn das Geschoss
   * verflogen ist (`#hasFired && !projectilesActive` in `step()`). Solange ein
   * Schuss noch flog, konnte derselbe Spieler ERNEUT feuern — und mit dem
   * nächsten Takt noch einmal.
   *
   * Gemessen im Aufzeichnungslauf (Seed 4242): Spieler 3 feuerte bei Takt 452
   * und 453, ohne dass dazwischen ein `turn_end` lag. Zwei Schüsse in einem
   * Zug, jeder mit voller Munition abgezogen.
   *
   * Im Mehrspieler wäre das ein Cheat: Ein Client muss nur schnell genug
   * nachlegen, bevor sein erster Schuss landet. Die bestehende Prüfung
   * ("Spieler ist nicht am Zug") greift erst NACH dem Zugwechsel und deckt
   * dieses Zeitfenster nicht ab.
   *
   * REIHENFOLGE: Diese Prüfung steht NACH Nachladezeit und Munition, nicht
   * davor. Fund (belegt): Zuerst stand sie ganz oben, und damit verdeckte sie
   * die genauere Begründung — der Test "Nachladezeit erscheint in der
   * Waffenliste und blockiert den Schuss" (Seed 4711) feuerte zweimal im selben
   * Zug und erwartete "lädt nach", bekam aber "In diesem Zug wurde bereits
   * geschossen". Beide Aussagen sind wahr; die Waffe ist die nützlichere
   * Auskunft, weil sie dem Spieler sagt, WAS ihn hindert.
   *
   * Blockiert wird in beiden Fällen — es geht nur um die Begründung.
   */
  if (quelle.hasFired()) {
    return { ok: false, errors: ['In diesem Zug wurde bereits geschossen'] };
  }

  /*
   * SICHTLINIE — steht VOR dem Munitionsverbrauch.
   *
   * Ein abgelehnter Schuss darf keine Ladung kosten (dieselbe Regel wie bei
   * der Nachladezeit oben). Selbstwirkungen (Heilung, Schild, Sprung, Buff)
   * sind ausgenommen: Sie gehen auf den Schützen und brauchen kein Ziel —
   * ein Verband benötigt keine Sichtlinie.
   *
   * FUND (belegt, gemessen 2026-09-25): `requiresLineOfSight` stand im
   * Katalog, der Motor las es nirgends. Jetzt entscheidet es über die
   * Abgabe: Ein Direktschütze (Präzision, Strahl, Plasma, Pfeil, Blitz)
   * kann nicht über Deckung schießen — dafür gibt es Steilfeuerwaffen.
   */
  if (weapon.requiresLineOfSight) {
    const sichtEffekt = buildEffect(weapon);
    const selbstwirkung = Boolean(sichtEffekt) && SELF_TARGET_KINDS.has(sichtEffekt.kind);
    if (!selbstwirkung && !hasLineOfSight(quelle, playerId, angle, power, weapon)) {
      return {
        ok: false,
        errors: [`${weapon.displayName} verlangt freie Sicht zum Ziel — die Sichtlinie ist versperrt`],
      };
    }
  }

  if (!quelle.inventory.consume(playerId, weapon.id, 1)) {
    return { ok: false, errors: ['Keine Munition'] };
  }

  const player = quelle.players.find(entry => entry.entityId === playerId);
  const profile = combatProfile(
    klassenKennung(player?.classId ?? 0, quelle.klassen),
    player?.archetypeId ?? 0,
    player?.sidegradeId ?? null, quelle.klassen,
  );
  const { x, y, vx, vy } = quelle.launchVector(playerId, angle, power, weapon);

  quelle.world.setComponent(playerId, 'Weapon', 'angle', angle);
  quelle.world.setComponent(playerId, 'Weapon', 'power', power);
  quelle.markFired(playerId);

  /*
   * Jeder abgegebene Schuss wird gemeldet — an EINER Stelle, vor der
   * Verzweigung nach Anflugart.
   *
   * Fund (belegt): Für Projektile gab es `projectile_spawn`, für Treffer
   * `hitscan`/`projectile_impact` — aber nichts für einen Schuss, der weder
   * trifft noch ein Projektil erzeugt. Die Trefferquote (`Treffer / Schüsse`)
   * ließ sich damit nicht rechnen: Der Nenner fehlte, und für Hitscan-Waffen
   * wäre er grundsätzlich 0 gewesen.
   *
   * Die drei Wege (Selbstwirkung, Hitscan, Projektil) melden alle hier.
   */
  quelle.events.emit('shot', {
    playerId,
    weaponId: weapon.id,
    angle,
    power,
    /*
     * Die ZIELART reist im Ereignis mit.
     *
     * FUND (belegt, gemessen 2026-09-25): `weapon.targeting` stand im
     * Katalog, aber der Motor las das Feld nirgends — er entschied die
     * Frage „geht das auf den Schützen oder ins Ziel?" allein aus der
     * Wirkung (`buildEffect`/`SELF_TARGET_KINDS`). Die Designdatei
     * widersprach ihm dabei bei 11 Waffen (Heilzauber als "directional").
     * Beide Seiten sind jetzt in Übereinstimmung (`npm run check:targeting`),
     * und die Zielart steht den Verbrauchern — Anzeige, Aufzeichnung, Ton —
     * als eigenes Feld zur Verfügung.
     */
    targeting: weapon.targeting ?? null,
  });

  // Wirkungen, die auf den Schützen selbst gehen (Heilung, Schild, Sprung,
  // Munition, Aufklärung), werden sofort ausgelöst. Es wird bewusst KEIN
  // Geschoss erzeugt: ein Projektil, das nur dazu dient, den eigenen Effekt
  // auszulösen, wäre im Spiel irreführend.
  const special = buildEffect(weapon);
  if (special && SELF_TARGET_KINDS.has(special.kind)) {
    const outcome = applySelfEffect(quelle, special, playerId, weapon, { angle, power });
    quelle.events.emit('special_effect', {
      playerId, weaponId: weapon.id, kind: special.kind, ...outcome,
    });
    quelle.applyCooldown(playerId, weapon);
    quelle.endTurn();
    return { ok: true, projectileId: null, hit: null, special: { kind: special.kind, ...outcome } };
  }

  /*
   * Fassung 20 (Feuerwesen, `pa_118`): Der Schuss setzt einen Läufer ab (`engine/feuerwesen.js`). Er zählt als
   * „unterwegs", der Zug endet erst, wenn er und seine Feuerkugeln aufgelöst sind. Bis Fassung 19 war es ein Strahl.
   */
  if (quelle.waffenFassung >= WAFFEN_FEUERWESEN && weapon.laeufer && quelle.feuerwesen) {
    const gnom = quelle.feuerwesen.setze(playerId, angle, weapon.laeufer, weapon);
    quelle.applyCooldown(playerId, weapon);
    return { ok: true, projectileId: null, feuerwesenId: gnom.id, hit: null };
  }

  if (weapon.delivery === 'hitscan') {
    const hit = quelle.resolveHitscan(x, y, angle, power, weapon, playerId);
    quelle.events.emit('hitscan', { playerId, weaponId: weapon.id, ...hit });
    /*
     * Waffenfassung 17 (BAL-02): Der strahlgebundene Zusatzschaden (Kettenblitz)
     * folgt demselben Klassenvertrag wie der Direkttreffer. `combatProfile()`
     * liefert den Faktor; er wirkt EINMAL auf den Basisschaden, davor der Buff —
     * der Sprungabfall (`falloff`) kommt erst danach. Bis Fassung 16 bleibt der
     * Kettenblitz beim alten Wert (bitgleiche Replays).
     */
    const klassenFaktor = quelle.waffenFassung >= WAFFEN_KLASSE ? profile.damageMultiplier : 1;
    nachStrahl(quelle, special, playerId, weapon, angle, hit, klassenFaktor);
    quelle.applyCooldown(playerId, weapon);
    return { ok: true, projectileId: null, hit };
  }

  // Anflugart: Ein Luftangriff kommt von oben auf den Zielpunkt, schwere
  // Artillerie von der Seite. Beides wird hier in Startpunkt und
  // Geschwindigkeit übersetzt — der Zielpunkt bleibt der der normalen Zielung.
  const strike = resolveStrike(quelle, weapon, x, y, angle, power);

  const streuung = quelle.waffenFassung >= WAFFEN_STREU ? weapon.streuung : null;
  if (!streuung) {
    const projectileId = erzeugeGeschoss(quelle, { playerId, weapon, profile, strike, x, y, vx, vy, angle, power, anteil: 1 });
    quelle.applyCooldown(playerId, weapon);
    return { ok: true, projectileId, hit: null };
  }
  /*
   * Fassung 19 (BAL-16): Ein Streuschuss sind `streuung.anzahl` Geschosse in einem festen Fächer
   * um den Zielwinkel — ohne Zufall, damit Zielhilfe, KI und Replay denselben Fächer sehen. Jedes
   * trägt den gleichen Anteil; aus der Nähe treffen alle (zusammen der volle Schaden), auf Distanz
   * nur die mittleren.
   */
  const anteil = 1 / streuung.anzahl;
  const projectileIds = streuWinkel(streuung).map((versatz) => {
    const winkel = angle + versatz;
    const v = quelle.launchVector(playerId, winkel, power, weapon);
    return erzeugeGeschoss(quelle, {
      playerId, weapon, profile, strike, x: v.x, y: v.y, vx: v.vx, vy: v.vy, angle: winkel, power, anteil,
    });
  });
  quelle.applyCooldown(playerId, weapon);
  return { ok: true, projectileId: projectileIds[Math.floor(projectileIds.length / 2)], projectileIds, hit: null };
}

/**
 * Legt EIN Geschoss an (Komponenten, Flugregister, Ereignis) und gibt seine Kennung zurück.
 *
 * Bis Waffenfassung 18 stand dieser Block direkt in `feuere`. Seit Fassung 19 (BAL-16, Streuung
 * der Schrotflinte) entstehen aus einem Schuss mehrere Geschosse; jedes trägt den `anteil`
 * (1 / Anzahl) an Schaden, Rückstoß und Geländeschaden. Mit `anteil === 1` bleibt jeder Wert
 * unverändert (`anteilVon`), alte Fassungen laufen bitgleich.
 */
function erzeugeGeschoss(quelle, { playerId, weapon, profile, strike, x, y, vx, vy, angle, power, anteil, lebensdauer = null }) {
  const projectileId = quelle.world.createEntity();

  // Abschusspunkt aus dem Körper des Schützen herausschieben.
  //
  // `x, y` ist die Fußposition auf dem Boden und liegt damit IM festen
  // Terrain. Ein Projektil, das dort entsteht, kollidiert im ersten
  // Simulationsschritt mit dem Boden und verschwindet, ohne das Ziel je zu
  // erreichen — Direktschaden war so unmöglich.
  const spawn = strike
    ? strike.spawn
    : (quelle.findMuzzle(x, y, Math.cos(angle), -Math.sin(angle), playerId) ?? { x, y });
  quelle.world.addComponent(projectileId, 'Position', { x: spawn.x, y: spawn.y });
  quelle.world.addComponent(projectileId, 'Velocity', {
    x: strike ? strike.vx : vx,
    y: strike ? strike.vy : vy,
  });
  quelle.world.addComponent(projectileId, 'Projectile', {
    owner: playerId,
    weaponId: weapon.index,
    /*
     * Die SCHADENSART reist als Zahl mit dem Geschoss.
     *
     * FUND (belegt, gemessen 2026-09-25): `weapon.damageType` stand im
     * Katalog (27 Arten), aber kein Stück Motor las ihn — jede Waffe wirkte
     * gleich. Über `damageType` im Projektil erreicht die Art jetzt das
     * Schadenereignis (`damageSystem.applyDamage` → `damage`-Event) und steht
     * damit Resistenzen, Anzeige und Aufzeichnung zur Verfügung.
     */
    damageType: damageTypeId(weapon.damageType),
    // Der Schadensbonus aus Buffs wirkt auf den tatsaechlichen Schaden.
    damage: anteilVon(weapon.damage * profile.damageMultiplier * quelle.statuses.damageMultiplier(playerId), anteil),
    /*
     * Trefferfenster und Schadensradius sind ZWEI Dinge (Waffenfassung 16, W01).
     *
     * FUND (belegt, docs/waffen-audit-2026-11-08 W01): Hier stand
     * `weapon.blastRadius || 24` — der Fallback landete im Feld `blastRadius`
     * und damit in `explosion.js`. Für 33 tatsächlich erzeugte Projektile
     * (u. a. Maschinenpistole `pa_040`) wies der Katalog Radius 0 aus, das
     * Geschoss trug aber 24 und verteilte echten Flächenschaden mit Abfall;
     * selbst der Krater (0,6 × Radius = 14 px) entstand daraus. Ein
     * Trefferfenster war das nie — es war ein verdeckter Sprengradius.
     *
     * Ab Fassung 16 gilt:
     *  - `blastRadius` ist AUSSCHLIESSLICH der Katalogwert. 0 bleibt 0: kein
     *    Flächenschaden, kein Krater aus einem Radius, den niemand angezeigt hat.
     *  - `trefferRadius` (24 px) vergrößert NUR die Kollision gegen eine Figur
     *    (`projectileSystem.js`, `#raycast`). Das Geschoss trifft damit
     *    zuverlässig, richtet seinen Schaden aber allein am getroffenen Ziel an.
     *  - Nahkampf-/Wurfwaffen bekommen KEIN Trefferfenster: Sie starten direkt
     *    am Körper (gemessen: Baseballschläger traf sich selbst mit 104 Schaden).
     *  - Echte Flächenwaffen (Katalog-Radius > 0) bleiben unverändert; ihr
     *    Radius wirkt weiter als Explosion, ein zweites Fenster brauchen sie nicht.
     *
     * Fassungen 1 bis 15 behalten den alten Spawnwert bitgleich — Aufzeichnungen
     * davor dürfen nicht nachträglich anders laufen (AGENTS.md §2).
     */
    blastRadius: (!(quelle.waffenFassung >= WAFFEN_TREFFER) && weapon.category !== 'melee')
      ? (weapon.blastRadius || 24)
      : weapon.blastRadius,
    trefferRadius: (quelle.waffenFassung >= WAFFEN_TREFFER
      && weapon.category !== 'melee'
      && !(weapon.blastRadius > 0)) ? 24 : 0,
    // Waffenfassung 11: Waffen mit Richtung (`stossRichtung`) stoßen den Direkttreffer gerichtet (`engine/stoss.js`), nicht radial.
    knockback: weapon.stossRichtung === undefined ? anteilVon(weapon.knockback, anteil) : 0,
    stossKraft: weapon.stossRichtung === undefined ? 0 : anteilVon(weapon.knockback, anteil),
    stossGrad: weapon.stossRichtung ?? 0,
    drag: 0.995,
    gravityScale: (weapon.gravityScale || 1) * (quelle.schwerkraft ?? 1), // Biomregel B
    // AERO: Windfaktor der Waffe — erst ab Windfassung 2 (alte Replays: 1, Bit für Bit).
    windFactor: windFaktorFuerWaffe(weapon, quelle.windFassung),
    terrainDamage: anteilVon(weapon.terrainDamage, anteil),
    bounces: weapon.bounces,
    /*
     * Durchschlag und Zielsuche kommen aus der Waffe in das GESCHOSS.
     *
     * Das Projektil ist die einzige Stelle, an der beide wirken können: Der
     * Durchschlag entscheidet im Flug, die Zielsuche krümmt die Bahn je Tick.
     * Beide Werte sind Zahlen — der Komponentenspeicher führt nur Zahlen.
     */
    pierce: weapon.piercing > 0 ? Math.round(weapon.piercing) : 0,
    homing: weapon.homing > 0 ? weapon.homing : 0,
    letztesZiel: -1,
    pierceSchutz: 0,
    /*
     * Die Lebensdauer kommt aus EINER Quelle (`projectileLifetime`) — die KI
     * liest sie von dort und plant deshalb keine Schüsse mehr, deren Geschoss
     * mitten im Flug verfällt.
     */
    lifetime: lebensdauer ?? projectileLifetime(quelle, playerId, angle, power, weapon),
    /**
     * Zünder in Ticks (0 = Aufprallwaffe). Eine Granate explodiert nicht beim
     * Aufprall, sondern nach Ablauf — sie bleibt liegen und zündet.
     *
     * ENTSCHIEDEN (2026-09-20): Die Absicht steht als `mechanic.fuseIntent` in
     * der Designdatei, der Generator leitet `fuseTime` daraus ab
     * (`npm run weapons:build`). `impact` → 0 (beim Aufprall), `timed` → die
     * gestufte Dauer. Vorher wurde die Absicht aus dem NAMEN erschlossen;
     * dadurch zündete jede Zünderwaffe erst nach der Landung, und der
     * „Explosive Energieball" war die einzige Waffe ohne Wirkung.
     *
     * Geprüft wird die Zusage von `npm run check:fuses`: `impact` verlangt
     * Zünder 0, `timed` verlangt Zünder > Flugzeit, ein Hitscan darf gar
     * keinen Zünder tragen (er erzeugt kein Geschoss, das liegen bleiben
     * könnte). Ein Verstoß endet dort mit Exit-Code 1.
     */
    fuseTicks: fuseTicksFor(weapon),
    armiert: 0,
    alive: 1,
  });

  quelle.shotsInFlight.set(projectileId, weapon.id);

  quelle.events.emit('projectile_spawn', { playerId, projectileId, weaponId: weapon.id, x, y, vx, vy });
  return projectileId;
}

/**
 * Fassung 20: Ein Feuerwesen zerbirst in genau `kugeln.anzahl` Feuerkugeln — gewöhnliche Geschosse der Waffe `pa_118`
 * (Einschlag, Fläche, Brand über `elemental.fire` wie jedes Geschoss), in festem Fächer symmetrisch um die Senkrechte,
 * ohne Zufall (`streuWinkel`). Schaden je Kugel `kugeln.schaden` × Klassenfaktor × Bonus des Werfers.
 *
 * @param {object} quelle - die Schießquelle
 * @param {{ownerId:number, waffe:object, werte:object}} gnom
 * @param {number} x
 * @param {number} y
 * @returns {number[]} die Geschosskennungen
 */
export function feuerkugeln(quelle, gnom, x, y) {
  const k = gnom.werte.kugeln;
  const kugel = {
    ...gnom.waffe, damage: k.schaden, blastRadius: k.radius, knockback: k.rueckstoss, terrainDamage: k.gelaende,
    bounces: 0, piercing: 0, homing: 0, fuseTime: 0,
  };
  const profile = profilVon(quelle, gnom.ownerId);
  return streuWinkel({ anzahl: k.anzahl, faecherGrad: k.faecherGrad }).map((versatz) => {
    const winkel = Math.PI / 2 + versatz;
    const vx = Math.cos(winkel) * k.tempo;
    const vy = -Math.sin(winkel) * k.tempo;
    return erzeugeGeschoss(quelle, {
      playerId: gnom.ownerId, weapon: kugel, profile, strike: { spawn: { x, y }, vx, vy },
      x, y, vx, vy, angle: winkel, power: 0, anteil: 1, lebensdauer: k.lebensdauerTakte,
    });
  });
}

/** Kampfprofil (Klassenfaktor) einer Figur — dieselbe Rechnung wie beim Schuss. */
function profilVon(quelle, playerId) {
  const player = quelle.players.find(entry => entry.entityId === playerId);
  return combatProfile(
    klassenKennung(player?.classId ?? 0, quelle.klassen),
    player?.archetypeId ?? 0,
    player?.sidegradeId ?? null, quelle.klassen,
  );
}

/** `wert × anteil`, aber bei `anteil === 1` exakt `wert` (bitgleiche alte Fassungen). */
function anteilVon(wert, anteil) {
  return anteil === 1 ? wert : wert * anteil;
}

/**
 * Winkelversätze (Bogenmaß) eines Streufächers: `anzahl` Werte, gleichmäßig von
 * −faecherGrad/2 bis +faecherGrad/2; bei ungerader Anzahl liegt einer genau auf dem Zielwinkel.
 *
 * @param {{anzahl: number, faecherGrad: number}} streuung
 * @returns {number[]}
 */
export function streuWinkel({ anzahl, faecherGrad }) {
  if (anzahl <= 1) return [0];
  const halb = (faecherGrad * Math.PI) / 360;
  return Array.from({ length: anzahl }, (_, i) => -halb + (2 * halb * i) / (anzahl - 1));
}

/**
 * Wirkungen eines Strahls, die über den Treffer hinausgehen: Kettenblitz (Sprung
 * auf nahe Gegner) und Bohrstrahl (Tunnel im Gelände).
 */
function nachStrahl(quelle, effekt, schuetzeId, weapon, winkel, hit, klassenFaktor = 1) {
  if (effekt?.kind === EFFECT_KIND.CHAIN && hit.target !== null) kettenblitz(quelle, effekt, schuetzeId, weapon, hit.target, klassenFaktor);
  if (effekt?.kind === EFFECT_KIND.DRILL && hit.target === null && hit.hit && !hit.blocked) bohre(quelle, effekt, winkel, hit);
}

/**
 * Kettenblitz: vom getroffenen Ziel zum jeweils NÄCHSTEN noch nicht getroffenen
 * Gegner in Sprungweite, höchstens `jumps` Sprünge, der Schaden fällt je Sprung
 * auf `falloff` des vorigen. Gleichstände entscheidet die kleinere Kennung —
 * kein Zufall, gleiche Lage ergibt denselben Blitz.
 */
function kettenblitz(quelle, effekt, schuetzeId, weapon, erstesZiel, klassenFaktor = 1) {
  const schuetze = quelle.players.find(entry => entry.entityId === schuetzeId);
  const reichweite = effekt.range * weitenFaktor(quelle.width);
  const getroffen = new Set([schuetzeId, erstesZiel]);
  let aktuell = erstesZiel;
  /*
   * Der Klassenfaktor kommt von `feuere` (Waffenfassung 17, BAL-02) und wirkt
   * EINMAL auf den Basisschaden; der Sprungabfall multipliziert danach. So ist
   * die Mehrfachwirkung derselbe Vertrag wie der Direkttreffer und nicht ein
   * zweiter, unabhängiger Schadenspfad.
   */
  let schaden = weapon.damage * klassenFaktor * quelle.statuses.damageMultiplier(schuetzeId);
  for (let sprung = 0; sprung < effekt.jumps; sprung++) {
    const ax = quelle.world.getComponent(aktuell, 'Position', 'x') ?? 0;
    const ay = quelle.world.getComponent(aktuell, 'Position', 'y') ?? 0;
    let bestes = null;
    let besteWeite = reichweite;
    for (const eintrag of quelle.players) {
      const id = eintrag.entityId;
      if (getroffen.has(id) || !quelle.isPlayerAlive(id)) continue;
      if (schuetze && eintrag.teamId === schuetze.teamId) continue;
      const weite = Math.hypot(
        (quelle.world.getComponent(id, 'Position', 'x') ?? 0) - ax,
        (quelle.world.getComponent(id, 'Position', 'y') ?? 0) - ay,
      );
      if (weite < besteWeite || (weite === besteWeite && bestes !== null && id < bestes)) {
        bestes = id;
        besteWeite = weite;
      }
    }
    if (bestes === null) return;
    schaden *= effekt.falloff;
    quelle.world.getSystem('damage')?.applyDamage(quelle.world, bestes, schaden, schuetzeId, {
      damageType: damageTypeId(weapon.damageType),
    });
    getroffen.add(bestes);
    aktuell = bestes;
  }
}

/**
 * Bohrstrahl: ein Mundloch an der Auftreffstelle, dann ein Tunnel in
 * Strahlrichtung (Löcher im Abstand von 0,8 Radius, Kreise überlappen). Jedes
 * Loch geht über `terrain_destroyed` an die Clients wie ein Einschlagkrater.
 */
function bohre(quelle, effekt, winkel, hit) {
  const dx = Math.cos(winkel);
  const dy = -Math.sin(winkel);
  const abstand = effekt.radius * 0.8;
  for (let i = 0; i <= effekt.steps; i++) {
    const x = Math.round(hit.hitX + dx * abstand * i);
    const y = Math.round(hit.hitY + dy * abstand * i);
    if (x < 0 || y < 0 || x >= quelle.width || y >= quelle.height) break;
    const radius = i === 0 ? effekt.entryRadius : effekt.radius;
    const zerstoerung = quelle.world?.services?.zerstoerung;
    if (zerstoerung) {
      zerstoerung.krater(x, y, radius, 100, 'durchschlag');
    } else {
      quelle.terrain.punchCrater(x, y, radius);
      quelle.events.emit('terrain_destroyed', { x, y, radius });
    }
  }
}

/**
 * Löst einen Anflugstil (sky, flank) in Startpunkt und Geschwindigkeit auf.
 *
 * Für `self` gibt die Funktion `null` zurück — dann gilt der normale Weg.
 * `sky`: Das Geschoss entsteht oberhalb des Zielpunkts und fällt herab. Der
 *   Zielpunkt wird aus der normalen Zielung bestimmt (Winkel und Kraft), nicht
 *   aus der Schützenposition: ein Luftangriff soll dort einschlagen, wohin der
 *   Schütze zielt.
 * `flank`: Das Geschoss kommt von der Seite, entgegen der Schussrichtung, und
 *   fliegt waagerecht auf den Zielpunkt zu.
 *
 * @returns {{spawn:{x:number,y:number}, vx:number, vy:number}|null}
 */
function resolveStrike(quelle, weapon, x, y, angle, power) {
  const style = weapon?.strikeStyle ?? 'self';
  if (style === 'self') return null;

  // Zielpunkt über die normale Bahn bestimmen.
  // Ab Waffenfassung 9 schadenfrei: Der Vorstrahl bestimmt nur den Zielpunkt, Schaden macht allein der Einschlag.
  const bahn = quelle.resolveHitscan(x, y, angle, power, weapon, null, quelle.waffenFassung >= WAFFEN_VORSTRAHL);
  const zielX = Number.isFinite(bahn.hitX) ? bahn.hitX : x;
  const zielY = Number.isFinite(bahn.hitY) ? bahn.hitY : y;

  if (style === 'sky') {
    const hoehe = 320;
    const fall = 14;
    return { spawn: { x: zielX, y: Math.max(0, zielY - hoehe) }, vx: 0, vy: fall };
  }

  // `flank`: von der Seite, aus der Richtung, aus der „geschossen" wird.
  const richtung = Math.cos(angle) >= 0 ? -1 : 1;
  const weite = 420;
  const tempo = 12;
  const spawnY = Math.max(0, zielY - 60);
  /*
   * Fassung 21: Ein Flankenschlag ist ein Projektil (Höllenkanone). Mit dem festen Abwärtstempo 2 sinkt es auf 420 px
   * Flug um rund 200 px und verfehlt das Ziel (Beleg: `tools/waffenbalance-kollisionsmatrix.mjs`, 35 Versuche ohne
   * Treffer). Die Steigung wird deshalb so gewählt, dass die Bahn (Schwerkraft, Luftwiderstand wie `integrateStep`)
   * den Zielpunkt in der Höhe erreicht. Bis Fassung 20 bleibt es beim festen Wert.
   */
  if (quelle.waffenFassung >= WAFFEN_ENTSCHEIDUNG && weapon.delivery === 'projectile') {
    const g = PROJECTILE_GRAVITY * (weapon.gravityScale || 1) * (quelle.schwerkraft ?? 1);
    let vx = tempo; let vy = 0; let x = 0; let y = 0; let steigung = 0; let faktor = 1;
    for (let k = 0; k < 400 && x < weite; k += 1) {
      vy += g; vx *= PROJECTILE_DRAG; vy *= PROJECTILE_DRAG;
      x += vx; y += vy;
      faktor *= PROJECTILE_DRAG; steigung += faktor;
    }
    return { spawn: { x: zielX + richtung * weite, y: spawnY }, vx: -richtung * tempo, vy: (zielY - spawnY - y) / steigung };
  }
  return {
    spawn: { x: zielX + richtung * weite, y: spawnY },
    vx: -richtung * tempo,
    vy: 2,
  };
}

/**
 * Zünderdauer einer Waffe in Simulationsschritten.
 * Die Waffe nennt Sekunden; die Simulation rechnet in Ticks zu 60 Hz.
 */
function fuseTicksFor(weapon) {
  const sekunden = weapon?.fuseTime ?? 0;
  if (!(sekunden > 0)) return 0;
  return Math.max(1, Math.round(sekunden * 60));
}

/**
 * Wie viele Ticks ein Geschoss dieses Schusses lebt.
 *
 * ## Warum das eine eigene, öffentliche Methode ist
 *
 * FUND (belegt, gemessen mit dem damaligen Server-Bot — die Bot-KI ist am
 * 2026-09-20 entfallen): Die Lebensdauer des Geschosses begrenzt die Flugzeit
 * — und die Zielberechnung wusste davon nichts. Der Bot plante Bögen mit
 * 83 Ticks Flugzeit für ein Geschoss, das nach 72 Ticks verfällt
 * (`projectile_expired` mitten im Flug, gemessen an Seed 1000, Zug 3). Der
 * Schuss verschwand vor dem Ziel, und die Rechnung sah trotzdem „Treffer".
 *
 * @returns {number} Ticks
 */
export function projectileLifetime(quelle, playerId, angle, power, weapon = null) {
  const waffe = weapon ?? getWaffe(quelle.inventory.getActiveWeaponId(playerId), quelle.waffenFassung);
  if (!waffe) return 30;
  const { vx, vy } = quelle.launchVector(playerId, angle, power, waffe);
  /*
   * Lebensdauer aus der eigenen Reichweite und der TATSÄCHLICHEN
   * Anfangsgeschwindigkeit: sonst verfällt ein schnelles Geschoss mitten im
   * Flug oder ein langsames bleibt unnötig lange bestehen.
   *
   * UND aus der KARTE (FUND belegt, gemessen 2026-09-19): Der Deckel lautet
   * `maxRange * 1,5` — mit einem kartenunabhängigen Katalogwert. Seit die
   * ballistische Weite mit der Kartenbreite wächst, schneidet er sie ab:
   * gemessen über 150 Waffen × 3 Klassen greift er bei **96 von 285**
   * Kombinationen, am stärksten bei Artillerie auf 2560 px (Weite 2367 px
   * gegen Deckel 1593 px — es fehlen 774 px). Deshalb skaliert `maxRange`
   * hier mit dem WEITENfaktor der Karte.
   */
  const reichweite = waffe.maxRange * weitenFaktor(quelle.width);
  const deckel = Math.max(30, Math.round(
    reichweite / Math.max(1, Math.hypot(vx, vy)),
  ) * 1.5, fuseTicksFor(waffe) + 30);
  if (!(quelle.waffenFassung >= WAFFEN_ENTSCHEIDUNG)) return deckel;
  /*
   * Fassung 21 (Entscheidung 25, BAL-1): Der Deckel `maxRange × 1,5` lag bei 465 von 1425 Kombinationen unter der
   * tatsächlichen Wurfweite (Waffe × Klasse × Kartengröße) — das Geschoss verfiel (detonierte) mitten im Flug. Jetzt
   * ist der Deckel mindestens die Flugzeit über ebenem Grund (`2·v_auf / g`, mit 25 % Reserve für Luftwiderstand
   * und tiefer liegendes Ziel). Der alte Deckel bleibt die Untergrenze; kein Schuss wird kürzer als vorher.
   */
  const g = PROJECTILE_GRAVITY * (waffe.gravityScale || 1) * (quelle.schwerkraft ?? 1);
  const aufwaerts = Math.max(0, -vy);
  return Math.max(deckel, Math.ceil((2 * aufwaerts / g) * 1.25));
}

/**
 * Windfaktor, mit dem ein Schuss dieser Waffe fliegt (AERO).
 *
 * Die Konvention steht in `integrateStep`: `undefined` = 1, ausdrückliche 0 =
 * windfrei. Bis Windfassung 1 gab es nur Faktor 1 — alte Aufzeichnungen dürfen
 * deshalb weder den Katalogwert noch die 0 sehen (AGENTS.md §2). Fehlt der Wert
 * im Katalog, gilt 1 (Standardgeschoss).
 *
 * @param {object|null} waffe
 * @param {number} windFassung - `config.wind` des Matches
 * @returns {number} 0 bis `WIND_FAKTOR_MAX`
 */
export function windFaktorFuerWaffe(waffe, windFassung) {
  if (!(windFassung >= WIND_JE_ZUG)) return 1;
  const faktor = waffe?.windFactor;
  if (!Number.isFinite(faktor)) return 1;
  return Math.max(0, Math.min(WIND_FAKTOR_MAX, faktor));
}

/**
 * Zielvorschau: simuliert die Flugbahn mit exakt derselben Physik wie das
 * ProjectileSystem (Gravitation, Wind, Drag) und bricht beim ersten
 * Terraintreffer ab.
 *
 * Die Schleife ist NICHT hier nachgebaut, sondern `simulateFlight` aus
 * `src/shared/ballistics.js` — dieselbe Funktion, die auch die clientseitige
 * Vorhersage benutzt. Eine eigene Kopie war der Ursprung des
 * Ballistik-Fehlers im Geschütz-Pfad (siehe `tests/turret-ballistics.test.js`).
 *
 * @returns {{x:number,y:number}[]}
 */
export function aimPreview(quelle, playerId, angle, power, steps = 180, weapon = null, sampleEvery = 3) {
  if (!quelle.isPlayerAlive(playerId)) return [];
  // Die Vorschau muss dieselbe Geschwindigkeit nutzen wie der echte Schuss,
  // sonst zeigt sie eine Bahn, die die Waffe nicht fliegt.
  const waffe = weapon ?? getWaffe(quelle.inventory.getActiveWeaponId(playerId), quelle.waffenFassung);
  const launch = quelle.launchVector(playerId, angle, power, waffe);

  const bahn = simulateFlight({
    x: launch.x,
    y: launch.y,
    angle,
    power,
    speed: launch.speed,
    // Der Schwerkraftfaktor der Waffe gehört dazu: 28 der 150 Waffen fliegen
    // mit einem anderen Faktor, und ohne ihn zeigte die Vorschau dort eine
    // Bahn, die das Projektil nicht fliegt.
    gravityScale: (waffe?.gravityScale ?? 1) * (quelle.schwerkraft ?? 1), // Biomregel B
    zentrum: quelle.zentrum ?? null, // Biomregel-Fassung 12: Planeten ziehen zur Mitte
    /*
     * AERO: Der Wind der VORSCHAU ist der Wind der Waffe. Ohne den Faktor zeigte
     * die Bahn bei einer Rakete (1,8) und einem Strahl (0) dieselbe Kurve — und
     * die Vorhersage wäre genau dort falsch, wo der Wind am meisten ausmacht.
     */
    windFactor: windFaktorFuerWaffe(waffe, quelle.windFassung),
    wind: quelle.world.services.match.wind ?? 0,
    steps,
    /*
     * Fassung 4 (Zielhilfe): Wie dicht die Vorschau abgetastet wird. 3 ist der
     * alte Wert; ein Zielhilfe-Faktor macht die Bahn feiner oder gröber, ohne
     * ihre Form zu ändern. Ohne Wirkung bleibt es bei 3.
     */
    sampleEvery,
    /*
     * Ohne Startpunkt: `aimPreview` liefert seit jeher die Punkte NACH dem
     * ersten Schritt, und Aufrufer lesen `punkte[0]` als ersten Schritt
     * (`tests/sidegrades-match.test.js`, `tests/shot-prediction.test.js`
     * vergleicht den letzten Punkt mit dem Einschlag).
     */
    includeStart: false,
    isSolid: (x, y) => quelle.terrain.isSolid(x, y),
    bounds: { minX: 0, maxX: quelle.width, minY: 0, maxY: quelle.height },
  });
  return bahn.points;
}

/**
 * Freie Sichtlinie für einen Schuss?
 *
 * ## Was hier gemessen wird
 *
 * Geprüft wird die GERADE von der Mündung in Zielrichtung — bis zur
 * Reichweite der Waffe bzw. bis zum Kartenrand. Liegt Gestein auf dieser
 * Geraden, hat der Schütze in dieser Richtung keine Sicht und der Schuss
 * wird abgelehnt.
 *
 * ## Warum die Zielgerade und nicht die Flugbahn
 *
 * Der naheliegende Ansatz — die Bahn simulieren und die Sehne von der
 * Mündung zum Einschlag prüfen — wurde gebaut und VERWORFEN. Er ist an
 * einem Grenzfall gescheitert: Trifft das Geschoss 20 px vor der Mündung auf
 * eine Wand, dann IST der Einschlag die Wand, und die Sehne dorthin ist
 * trivial frei. Der Schütze hätte „Sicht" gemeldet bekommen, obwohl er in
 * eine Wand direkt vor sich schießt.
 *
 * Die Zielgerade kennt diesen Grenzfall nicht: Sie geht von der Mündung aus
 * und trifft die Wand nach 20 px — gesperrt. Sie ist außerdem unabhängig von
 * Kraft und Schwerkraft, also allein eine Aussage über die Richtung.
 *
 * ## Steilfeuer ist ausgenommen — über das Merkmal, nicht über diese Funktion
 *
 * Mörser, Granaten und das Geschütz schießen über Deckung hinweg. Bei ihnen
 * ist `requiresLineOfSight` false, deshalb wird diese Funktion für sie gar
 * nicht erst befragt.
 *
 * FUND (belegt, gemessen 2026-09-25): Das Merkmal stand im Katalog, der
 * Motor las es nirgends — eine Zusage ohne Wirkung.
 *
 * @returns {boolean} true, wenn die Zielgerade frei ist
 */
export function hasLineOfSight(quelle, playerId, angle, power, weapon = null) {
  const waffe = weapon ?? getWaffe(quelle.inventory.getActiveWeaponId(playerId), quelle.waffenFassung);
  if (!waffe) return false;

  const launch = quelle.launchVector(playerId, angle, power, waffe);
  const dirX = Math.cos(angle);
  const dirY = -Math.sin(angle);
  const start = quelle.findMuzzle(launch.x, launch.y, dirX, dirY, playerId);
  // Kein freies Feld in Schussrichtung: Der Schütze steht mit der Mündung in
  // der Wand — eine Sichtlinie gibt es dann nicht.
  if (start === null) return false;

  /*
   * Länge der Zielgeraden: die Reichweite der Waffe, aber nie über den
   * Kartenrand hinaus. Sonst meldete der Rand („Rand ist fest", siehe
   * `CollisionMask.isSolid`) eine Sichtlinie als versperrt, die offen ist.
   * Deshalb wird gegen den tatsächlichen Rand gekürzt, nicht gegen eine
   * feste Zahl.
   */
  let laenge = Math.max(1, (waffe.maxRange || 0) * weitenFaktor(quelle.width));
  if (dirX > 1e-6) laenge = Math.min(laenge, (quelle.width - 1 - start.x) / dirX);
  else if (dirX < -1e-6) laenge = Math.min(laenge, (0 - start.x) / dirX);
  if (dirY < -1e-6) laenge = Math.min(laenge, (0 - start.y) / dirY);
  else if (dirY > 1e-6) laenge = Math.min(laenge, (quelle.height - 1 - start.y) / dirY);
  if (!Number.isFinite(laenge) || laenge <= 1) return false;

  /*
   * Waffenfassung 13 (EREIGNIS-1): Die Gerade endet an der ersten Figur — dort endet auch der Strahl
   * (`resolveHitscan` hält an Gestein ODER Figur). Bis Fassung 12 lief sie über das Ziel hinaus bis
   * zur vollen Reichweite; ein Hang HINTER dem Gegner sperrte den Schuss (bitgleich erhalten).
   */
  const bisZurFigur = quelle.waffenFassung >= WAFFEN_SICHT;
  const blocker = raycastSegment(start.x, start.y, start.x + dirX * laenge, start.y + dirY * laenge, {
    isSolid: (x, y) => quelle.terrain.isSolid(x, y),
    hitTest: bisZurFigur ? (x, y) => quelle.playerAt(x, y, playerId) !== null : null, // Kennung 0 ist eine Figur
  });
  return blocker === null || (bisZurFigur && blocker.terrain === false);
}

/**
 * Der Punkt, an dem ein Schuss WIRKLICH beginnt — die Mündung.
 *
 * `fire()` schiebt den Abschusspunkt aus dem Körper des Schützen heraus
 * (`findMuzzle`): Ein Projektil, das in der Fußposition entsteht, kollidiert
 * im ersten Schritt mit dem Boden. Wer den Schuss vorausberechnen will
 * (Zielvorschau, clientseitige Vorhersage), muss denselben Punkt nehmen — sonst
 * rechnet er ab einer anderen Stelle und trifft daneben, obwohl die Rechnung
 * stimmt.
 *
 * Die Mündung hängt vom WINKEL ab (sie wird entlang der Schussrichtung
 * gesucht), deshalb ist der Winkel Parameter und nicht die Richtung.
 *
 * @returns {{x:number,y:number}} Mündung; fällt auf die Schützenposition
 *   zurück, wenn in Schussrichtung kein freies Feld liegt (dann lehnt
 *   `fire()` den Schuss ohnehin ab)
 */
export function launchOrigin(quelle, playerId, angle) {
  const x = quelle.world.getComponent(playerId, 'Position', 'x') ?? 0;
  const y = quelle.world.getComponent(playerId, 'Position', 'y') ?? 0;
  return quelle.findMuzzle(x, y, Math.cos(angle), -Math.sin(angle), playerId) ?? { x, y };
}

/**
 * Wendet eine Wirkung auf den SCHÜTZEN an.
 *
 * Hier liegt, was ein Schuss mit dem Schützen macht: Heilung, Schild,
 * Schadensbonus, Rüstung, Munition, Verschiebung, Geschütz, Aufklärung und
 * die Zufallswirkung. Sie gehörte früher in `match.js`; sie ist Teil dessen,
 * was ein Schuss BEWIRKT, und liegt deshalb bei `fire`.
 *
 * @param {object} quelle - die Schnittstelle (siehe Modulkopf)
 * @param {object} effect - aus buildEffect()
 * @returns {object} Beschreibung des tatsächlichen Ergebnisses
 */
function applySelfEffect(quelle, effect, playerId, weapon, schuss = null) {
  switch (effect.kind) {
    case EFFECT_KIND.HEAL: {
      const health = quelle.world.getComponent(playerId, 'Health', 'current') ?? 0;
      const max = quelle.world.getComponent(playerId, 'Health', 'max') ?? 0;
      // Heilung wird begrenzt: das Schild zählt mit, sonst wäre Heilung bei
      // vollem Schild wirkungslos verpufft.
      const headroom = Math.max(0, max - health);
      const healed = Math.min(quelle.heilung ? quelle.heilung(playerId, effect.amount) : effect.amount, headroom);
      if (healed > 0) quelle.world.setComponent(playerId, 'Health', 'current', health + healed);
      // Waffenfassung 11: die Heilung nimmt zusätzlich die genannten Mali (Heilzauber Frost, Heilspritze Schock).
      for (const malus of effect.reinigt ?? []) quelle.mali?.entferne(playerId, malus, 'heilung');
      return { healed, amount: effect.amount };
    }

    case EFFECT_KIND.SHIELD: {
      const shield = quelle.statuses.addShield(playerId, effect.amount, effect.gegen ?? null);
      return { shield, amount: effect.amount };
    }

    case EFFECT_KIND.DAMAGE_BOOST: {
      const multiplier = quelle.statuses.addBoost(playerId, effect.multiplier, effect.turns ?? 2, effect.element ?? null);
      return { multiplier };
    }

    case EFFECT_KIND.ARMOR: {
      const reduction = quelle.statuses.addArmor(playerId, effect.reduction);
      return { reduction };
    }

    case EFFECT_KIND.AMMO: {
      // BAL-05 (Waffenfassung 18): Die Nachschubwaffe füllt sich nie selbst auf.
      const ohne = quelle.waffenFassung >= WAFFEN_NACHSCHUB ? (weapon?.id ?? null) : null;
      const restored = restoreAmmo(quelle, playerId, effect.amount, ohne);
      return { restored };
    }

    case EFFECT_KIND.MOVE:
    case EFFECT_KIND.MOUNT: {
      // Bodenobjektfassung 8 (PORTAL-1): Teleportplattform und Portalkanone sind das Gegenstück zum Kartenportal und beamen dorthin.
      if (quelle.portal && PORTAL_REGEL.waffen.includes(weapon?.special)) {
        const sprung = beameZumPortal(quelle.world, playerId, quelle.portal);
        quelle.events?.emit('portal_sprung', { playerId, von: sprung.von, nach: sprung.nach });
        return { moved: { dx: sprung.nach.x - sprung.von.x, dy: sprung.nach.y - sprung.von.y }, portal: true };
      }
      const von = { x: quelle.world.getComponent(playerId, 'Position', 'x') ?? 0, y: quelle.world.getComponent(playerId, 'Position', 'y') ?? 0 };
      // Waffenfassung 24: das Schlauchboot fährt über Wasser zum anderen Ufer (sonst wie bisher versetzen).
      const fahrt = weapon?.special === 'water_mobility' && quelle.waffenFassung >= WAFFEN_BOOT ? bootFahrt(quelle, playerId, schuss?.angle ?? 0) : null;
      if (fahrt) { quelle.events?.emit('boot_fahrt', { playerId, von, nach: { x: von.x + fahrt.dx, y: von.y + fahrt.dy }, strecke: Math.round(fahrt.strecke) }); return { moved: { dx: fahrt.dx, dy: fahrt.dy }, boot: true }; }
      const moved = shiftPlayer(quelle, playerId, effect.distance);
      // Waffenfassung 11: Element der Bewegung (Feuerspur, Frostboden, Schock am Ziel), nur wenn sich die Figur bewegt hat.
      const element = effect.element && (moved.dx !== 0 || moved.dy !== 0)
        ? wendeElementAn(quelle, playerId, effect, von, { x: von.x + moved.dx, y: von.y + moved.dy })
        : null;
      return element ? { moved, element } : { moved };
    }

    case EFFECT_KIND.TURRET: {
      const turret = quelle.deployTurret(playerId, effect);
      // Ohne freien Platz in der Nähe wird nicht aufgestellt — ein Geschütz im
      // Fels wäre unsichtbar und nutzlos. Der Aufrufer meldet das.
      return turret
        ? { turretId: turret.entityId, x: turret.x, y: turret.y, rounds: turret.roundsLeft }
        : { turretId: null, reason: 'kein Platz für ein Geschütz' };
    }

    case EFFECT_KIND.MINE: {
      // Ohne Minensystem (Bodenobjektfassung 1) oder ohne Platz wird nichts gelegt; der Aufrufer meldet das.
      const mine = quelle.legeMine ? quelle.legeMine(playerId, schuss ?? { angle: 0, power: 0 }) : null;
      return mine
        ? { mineId: mine.id, x: mine.x, y: mine.y, art: mine.art }
        : { mineId: null, reason: 'keine Mine gelegt: kein Platz oder kein Minensystem' };
    }

    case EFFECT_KIND.REVEAL: {
      const turns = quelle.statuses.reveal(playerId, effect.turns);
      return { revealedTurns: turns };
    }

    case EFFECT_KIND.RANDOM: {
      // Auswahl über den Match-Zufallsgenerator: bei gleichem Seed dieselbe
      // Wirkung. Bewusst NICHT Math.random — sonst wäre ein Replay nicht mehr
      // reproduzierbar.
      const pool = effect.pool?.length ? effect.pool : RANDOM_EFFECT_POOL;
      const gewaehlt = pool[quelle.rng.nextIntBelow(pool.length)];
      const unterEffekt = buildSubEffect(gewaehlt, weapon, effect.element ?? null);
      const outcome = applySelfEffect(quelle, unterEffekt, playerId, weapon);
      return { randomKind: gewaehlt, ...outcome };
    }

    default:
      return { ignored: effect.kind, weaponId: weapon?.id ?? null };
  }
}

/**
 * Baut den konkreten Effekt für eine gewählte Wirkungsart.
 * Nötig für Zufallswaffen, deren Ziel erst beim Auslösen feststeht.
 */
function buildSubEffect(kind, weapon, element = null) {
  const schaden = weapon?.damage ?? 0;
  switch (kind) {
    case EFFECT_KIND.HEAL:
      return { kind, amount: Math.max(SPECIAL_HEAL_MIN, Math.round(schaden * 1.2)) };
    case EFFECT_KIND.SHIELD:
      return { kind, amount: Math.max(SPECIAL_SHIELD_MIN, Math.round(schaden * 1.1)), ...(element ? { gegen: element } : {}) };
    case EFFECT_KIND.DAMAGE_BOOST:
      return { kind, multiplier: 1.5, ...(element ? { element } : {}) };
    case EFFECT_KIND.ARMOR:
      return { kind, reduction: 0.3 };
    case EFFECT_KIND.AMMO:
      return { kind, amount: 3 };
    case EFFECT_KIND.MOVE:
      return { kind, distance: RANDOM_MOVE_DISTANCE };
    default:
      return { kind: EFFECT_KIND.HEAL, amount: SPECIAL_HEAL_MIN };
  }
}

/**
 * Füllt Munition der Waffen eines Spielers auf.
 *
 * Es wird von der ERSTEN Waffe an aufgefüllt, deren Vorrat nicht unbegrenzt
 * ist. Dadurch ist das Ergebnis deterministisch und unabhängig von der
 * Reihenfolge im Inventar.
 *
 * @param {string|null} [ohne] - Waffen-ID, die leer ausgeht (ab Waffenfassung 18 die Nachschubwaffe selbst)
 * @returns {number} tatsächlich aufgefüllte Ladungen
 */
function restoreAmmo(quelle, playerId, amount, ohne = null) {
  const weapons = quelle.inventory.getWeapons(playerId);
  let remaining = Math.max(0, Math.floor(amount));
  let restored = 0;

  for (const weaponId of weapons) {
    if (remaining <= 0) break;
    if (weaponId === ohne) continue;
    const weapon = getWeapon(weaponId);
    if (!weapon) continue;
    const current = quelle.inventory.getAmmo(playerId, weaponId);
    if (!Number.isFinite(current)) continue; // unbegrenzt: nichts aufzufüllen

    const capacity = quelle.inventory.kapazitaet?.(weaponId) ?? Math.max(1, weapon.maxAmmo || 1);
    const fehlt = Math.max(0, capacity - current);
    const give = Math.min(remaining, fehlt);
    if (give <= 0) continue;

    quelle.inventory.grantAmmo(playerId, weaponId, give);
    remaining -= give;
    restored += give;
  }
  return restored;
}

/**
 * Versetzt einen Spieler entlang der Geländeoberfläche.
 *
 * Für Sprung- und Teleportwaffen. Die Bewegung ist bewusst auf einen
 * Geländepunkt begrenzt: ein Teleport in festes Terrain oder aus der Karte
 * heraus wäre ein Fehler, kein Feature.
 *
 * @returns {{dx:number, dy:number}} tatsächliche Verschiebung
 */
function shiftPlayer(quelle, playerId, distance) {
  const startX = quelle.world.getComponent(playerId, 'Position', 'x') ?? 0;
  const startY = quelle.world.getComponent(playerId, 'Position', 'y') ?? 0;

  // In der aktuellen Blickrichtung nach vorne, sofern das Ziel frei ist;
  // sonst ein Stück zurück. Beides wird auf dem Gelände verankert.
  const candidates = [startX + distance, startX - distance];
  for (const targetX of candidates) {
    if (targetX < PLAYER_HALF_WIDTH || targetX > quelle.width - PLAYER_HALF_WIDTH) continue;
    const surface = bodenNaheHoehe(quelle, Math.round(targetX), startY);
    if (surface < 0) continue;
    // Kein Platz für eine stehende Figur (z. B. Wand): nächster Kandidat.
    if (quelle.terrain.isSolid(Math.floor(targetX), Math.floor(surface - PLAYER_HALF_HEIGHT))) continue;

    quelle.world.setComponent(playerId, 'Position', 'x', targetX);
    quelle.world.setComponent(playerId, 'Position', 'y', surface);
    quelle.world.setComponent(playerId, 'Velocity', 'x', 0);
    quelle.world.setComponent(playerId, 'Velocity', 'y', 0);
    return { dx: targetX - startX, dy: surface - startY };
  }
  return { dx: 0, dy: 0 };
}
