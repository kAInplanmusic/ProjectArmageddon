/**
 * ECS-System: LootSystem
 *
 * Spawnt Rundenkisten deterministisch aus dem Match-PRNG und behandelt das
 * Aufsammeln durch Figuren. Kisteninhalte und Seltenheit folgen den Regeln in
 * shared/config/loot.js.
 *
 * @module LootSystem
 */
import { treibweg as treibwegFuer, TREIBEN } from '../../shared/config/biomregeln.js';
import { COMPONENT_SIGNATURES } from '../ecs/world.js';
import {
  weightedRarity, rollCrateCount, rollCrateContents, LOOT_DROP_RULES,
} from '../../shared/config/loot.js';
import { KISTEN_ALT, KISTEN_OFT, KISTEN_STANDARD, KISTEN_WAFFEN, KISTEN_MUNITION, KISTEN_MUNITION_STUFE, KISTEN_STUFEN_GEWICHT, KISTE_KANTE } from '../../shared/config/kisten.js';
import { MUNITION_KISTE_MIN, MUNITION_KISTE_MAX } from '../../shared/config/munition.js';
import { pickWeaponForRarity, hasSpecialEffect, WEAPONS, WEAPONS_BY_ID } from '../../shared/config/weapons.js';

/*
 * Die Ausführungsreihenfolge steht in `engine/init.js` (`SYSTEM_PRIORITIES`).
 *
 * FUND (belegt, Code-Audit): Hier stand `export const LOOT_PRIORITY = ...`
 * — eine zweite Liste derselben Reihenfolge mit NULL Lesern. Wer sie änderte,
 * änderte nichts: Der Motor liest `SYSTEM_PRIORITIES.LOOT`. Genau das
 * war die Falle („eine Regel, eine Stelle").
 *
 * Die Konstante ist entfernt; die Reihenfolge wird nur noch an EINER Stelle
 * gepflegt. Ein Test hält das fest (`tests/system-priority.test.js`).
 */
/**
 * Der Radius, in dem eine Figur eine Kiste aufhebt.
 *
 * ## Warum 70 px (vorher 18)
 *
 * FUND (belegt, User-Flow-Audit): Mit **18 px** kam in **1 von 6** Partien eine
 * Figur überhaupt in Reichweite — die Kiste war damit eine Belohnung für
 * Zufall. Wer nicht zufällig auf ihr landete, kam nie an sie heran; es gibt
 * keine Wurf- oder Greifmechanik. Der ganze Loot-Strang war Kosmetik.
 *
 * Gemessen mit `npm run check:crates` über vier Partien, mit einem Aufbau, in
 * dem die Figuren WIRKLICH springen (22 Sprünge je Partie):
 *
 *     Radius   Partien mit Berührung   Berührungen gesamt
 *      18 px          1 von 4                    1
 *      40 px          1 von 4                    1
 *      70 px          1 von 4                    1
 *     110 px          4 von 4                  307
 *    160 px          4 von 4                  928
 *
 * Gewählt wurde **110 px**.
 *
 * ## Warum genau hier
 *
 * Die Messung zeigt eine SCHWELLE zwischen 70 und 110 px, keinen sanften
 * Verlauf: Darunter kommt praktisch nie eine Berührung zustande, darüber in
 * jeder Partie. Der kleinste gemessene Abstand zwischen Figur und Kiste lag bei
 * **71 px** — das ist die natürliche Distanz, die ein Sprungbogen überbrückt
 * (eine Figur ist 14 px breit, eine Kiste liegt 14 px über dem Boden).
 *
 * ## Warum nicht größer
 *
 * Bei 160 px würde die Kiste im Vorbeigehen eingesammelt — sie wäre keine
 * Entscheidung mehr, sondern ein Automatismus. Der Reiz des Loot-Strangs liegt
 * darin, dass man FÜR eine Kiste etwas tun muss.
 *
 * ## Der erste Versuch war zu niedrig
 *
 * Hier stand zunächst **70 px**, begründet mit einer Messung, die „6 von 6"
 * ergab. Diese Messung war falsch: Der Aufbau bewegte die Figuren kaum (drei
 * Sprünge je Partie), und `jump()` wurde von der Physik abgelehnt, weil die
 * Figur beim Aufstellen auf Kopfhöhe steht und erst fallen muss. Nach der
 * Korrektur des Aufbaus zeigte sich die Schwelle bei 110 px. Die Einzelheiten
 * stehen im Kopf von `scripts/check-crates.mjs`.
 *
 * ## Exportiert
 *
 * Damit Prüfwerkzeuge und Tests aus DERSELBEN Quelle lesen: `check-crates.mjs`
 * hatte den Wert als eigene Konstante (`HEUTE = 18`) — nach der Änderung meldete
 * es weiter „heute 18 px". Ein Meßwerkzeug, das eine Zahl abschreibt, misst nach
 * jeder Änderung die falsche Grundlage.
 */
export const PICKUP_RADIUS = 110;

/** `ammo`: Munitionskiste (Kistenfassung 4); `weaponId` trägt dort die Zufallswahl, `ammo` die Menge 1 bis 5. */
export const CRATE_TYPES = Object.freeze({ weapon: 0, sustain: 1, empty: 2, trap: 3, ammo: 4 });
/*
 * Die Seltenheits-Namen sind KEINE zweite Liste: sie kommen aus dem Katalog.
 * FUND (belegt, 2026-09-27): Hier stand dasselbe Vierfach-Literal ein zweites
 * Mal. Wertgleich, aber ohne Verbindung — wer den Katalog aenderte, haette hier
 * still eine andere Liste stehen lassen.
 */
export const RARITY_IDS = LOOT_DROP_RULES.rarities;
export const RARITY_WEIGHTS = Object.freeze({ common: 55, uncommon: 25, rare: 12, epic: 6, legendary: 2 });

/** Stufen in aufsteigender Folge; die Kistenfarbe (`RARITY_IDS`) kennt nur vier davon. */
export const STUFEN = Object.freeze(['common', 'uncommon', 'rare', 'epic', 'legendary']);
const STUFE_ZU_FARBE = Object.freeze({ common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 3 });
const STUFEN_POOL = new Map(STUFEN.map(s => [s, WEAPONS.filter(w => w.powerTier === s && hasSpecialEffect(w))]));

/**
 * Fassung 3: erst die Stufe nach Gewicht (`KISTEN_STUFEN_GEWICHT`), dann gleichverteilt eine Waffe der
 * Stufe. Zwei Ziehungen (`next()`), unabhängig von der Zahl der Waffen je Stufe.
 */
export function waehleWaffeNachStufe(rng, gewichte = KISTEN_STUFEN_GEWICHT) {
  const stufen = STUFEN.filter(s => (gewichte[s] ?? 0) > 0 && STUFEN_POOL.get(s).length);
  const summe = stufen.reduce((a, s) => a + gewichte[s], 0);
  let rest = rng.next() * summe;
  let stufe = stufen[stufen.length - 1];
  for (const s of stufen) {
    rest -= gewichte[s];
    if (rest < 0) { stufe = s; break; }
  }
  const pool = STUFEN_POOL.get(stufe);
  return pool[Math.min(pool.length - 1, Math.floor(rng.next() * pool.length))];
}

/** Waffen-IDs nach Index (1-basiert) fuer die projektion in Int32-Felder. */
const WEAPON_ID_BY_INDEX = new Map();
for (const weapon of Object.values(WEAPONS_BY_ID)) {
  WEAPON_ID_BY_INDEX.set(weapon.index, weapon.id);
}

export function weaponIdFromIndex(index) {
  return WEAPON_ID_BY_INDEX.get(index) ?? null;
}

/**
 * Legt EINE Kiste an (Ziehungsreihenfolge: Inhalt, Seltenheit, Waffe).
 *
 * Gemeinsam für Rundenkisten und Günthers Fund beim Wühlen (Fassung 2).
 */
export function legeKiste(world, rng, x, y, kisten = KISTEN_OFT) {
  const contents = rollCrateContents(rng);
  if (kisten >= KISTEN_WAFFEN) return legeKiste3(world, rng, x, y, contents, kisten);
  const crateType = CRATE_TYPES[contents] ?? CRATE_TYPES.empty;
  /*
   * BEWUSSTER ZUSTAND (gemessen, 2026-09-27) — NICHT versehentlich aendern.
   *
   * `RARITY_WEIGHTS` ist nach `powerTier` benannt (common/uncommon/rare/epic/
   * legendary), `RARITY_IDS` traegt die vier `rarity`-Namen (standard/
   * enhanced/premium/epic). Nur 'epic' kommt in beiden vor -> die Gewichte
   * aller anderen Namen sind 0 -> die Ziehung faellt IMMER auf 'epic'.
   *
   * GEMESSEN: 20 000 von 20 000 Ziehungen = 'epic'. Jede Rundenkiste traegt
   * damit Seltenheit 3.
   *
   * Das ist eine ENTSCHEIDUNG DES AUFTRAGGEBERS (2026-09-27): die vorherige
   * Fassung hat den Namensraum vereinheitlicht und damit echte Verteilungen
   * erzeugt (55/25/12/6/2 %). Sie wurde auf Wunsch ZURUECKGENOMMEN, weil sie
   * das Spielgefuehl der Kisten aendert.
   *
   * WAS EINE AENDERUNG KOSTET: der Zustandshash wandert (gemessen:
   * 9ec63e8c -> 384c51cf auf Seed 20260910) — Altreplays und die Pruefvorlage
   * `artifacts/replay-20260910.json` verifizieren dann nicht mehr. Der
   * Zufallsstrom bleibt dabei unberuehrt (genau ein `next()` je Ziehung, in
   * beiden Fassungen).
   *
   * Wer das umstellt, aendert das Spielgefuehl — also fragen, nicht tun.
   * Festgehalten in `tests/loot.test.js`.
   */
  const rarityName = weightedRarity(rng, RARITY_WEIGHTS, RARITY_IDS);
  const rarityId = Math.max(0, RARITY_IDS.indexOf(rarityName));

  const weapon = crateType === CRATE_TYPES.weapon ? pickWeaponForRarity(rng, RARITY_WEIGHTS) : null;

  const entityId = world.createEntity();
  world.addComponent(entityId, 'Position', { x, y });
  world.addComponent(entityId, 'Velocity', { x: 0, y: 0 });
  world.addComponent(entityId, 'Crate', {
    crateType,
    crateX: x,
    crateY: y,
    rarity: rarityId,
    weaponId: weapon ? weapon.index : 0,
    picked: 0,
    // 0 bedeutet "kein Vorrat hinterlegt" — beim Aufheben gilt das volle Magazin.
    ammo: 0,
    // Rundenkisten liegen bereits; nur abgeworfene Waffen fliegen.
    inFlight: 0,
    flightTicks: 0,
  });
  return entityId;
}

/** Kistenfassung 3 (`config/kisten.js`): Inhalt `weapons` wird eine Waffenkiste, Stufe vor Waffe, Farbe nach Stufe. */
function legeKiste3(world, rng, x, y, contents, kisten = KISTEN_WAFFEN) {
  if (kisten >= KISTEN_MUNITION && contents === 'empty') return legeMunitionskiste(world, rng, x, y);
  const crateType = CRATE_TYPES[contents === 'weapons' ? 'weapon' : contents] ?? CRATE_TYPES.empty;
  const weapon = crateType === CRATE_TYPES.weapon ? waehleWaffeNachStufe(rng) : null;
  const magazin = weapon && kisten < KISTEN_MUNITION ? KISTEN_MUNITION_STUFE[weapon.powerTier] : undefined;
  const entityId = world.createEntity();
  world.addComponent(entityId, 'Position', { x, y });
  world.addComponent(entityId, 'Velocity', { x: 0, y: 0 });
  world.addComponent(entityId, 'Crate', {
    crateType, crateX: x, crateY: y,
    rarity: weapon ? STUFE_ZU_FARBE[weapon.powerTier] : 0,
    weaponId: weapon ? weapon.index : 0,
    picked: 0,
    // 0 = volles Magazin; seltene Waffen liegen mit weniger Schuss in der Kiste.
    ammo: magazin !== undefined ? Math.min(magazin, weapon.maxAmmo || magazin) : 0,
    inFlight: 0, flightTicks: 0,
  });
  return entityId;
}

/**
 * Kiste mit seltener Waffe (Ereignisfassung 14: UFO-Absturz). Stufe nur episch oder legendär (`gewichte`), sonst wie eine
 * Waffenkiste der Kistenfassung 3 (volles Magazin).
 */
export function legeSelteneWaffenkiste(world, rng, x, y, gewichte = { epic: 3, legendary: 1 }) {
  const weapon = waehleWaffeNachStufe(rng, gewichte);
  const entityId = world.createEntity();
  world.addComponent(entityId, 'Position', { x, y });
  world.addComponent(entityId, 'Velocity', { x: 0, y: 0 });
  world.addComponent(entityId, 'Crate', {
    crateType: CRATE_TYPES.weapon, crateX: x, crateY: y,
    rarity: STUFE_ZU_FARBE[weapon.powerTier], weaponId: weapon.index,
    picked: 0, ammo: 0, inFlight: 0, flightTicks: 0,
  });
  return entityId;
}

/**
 * Munitionskiste (Kistenfassung 4): Menge 1 bis 5 gleichverteilt (`ammo`) und eine Zufallswahl 1 bis 1000 (`weaponId`),
 * aus der das Aufheben deterministisch EINE begrenzte Waffe des Spielers wählt (kein Zufall beim Aufheben nötig).
 */
function legeMunitionskiste(world, rng, x, y) {
  const menge = MUNITION_KISTE_MIN + rng.nextIntBelow(MUNITION_KISTE_MAX - MUNITION_KISTE_MIN + 1);
  const wahl = 1 + rng.nextIntBelow(1000);
  const entityId = world.createEntity();
  world.addComponent(entityId, 'Position', { x, y });
  world.addComponent(entityId, 'Velocity', { x: 0, y: 0 });
  world.addComponent(entityId, 'Crate', {
    crateType: CRATE_TYPES.ammo, crateX: x, crateY: y, rarity: 0,
    weaponId: wahl, picked: 0, ammo: menge, inFlight: 0, flightTicks: 0,
  });
  return entityId;
}

export class LootSystem {
  /**
   * ENG-6: EINE Figurenliste je System statt einer neuen pro Kiste und Tick.
   * `update` füllt sie zu Beginn neu; innerhalb des Ticks ändert sich die
   * Figurenmenge nicht (Aufsammeln entfernt nur die Kiste).
   */
  #spielerPuffer = [];

  constructor({ rng } = {}) {
    this.rng = rng ?? null;
  }

  /**
   * Spawnt die Kisten fuer einen Rundenstart an deterministischen Positionen.
   *
   * @param {object} world
   * @param {object} options
   * @param {object} options.rng
   * @param {number} options.width
   * @param {number} options.height
   * @param {function(number):number} options.surfaceYFor
 * @param {boolean} [options.weit] - Geländefassung 10 auf breiter Karte (ab 2800 px): Zahl und Obergrenze wachsen mit der Breite
 *   (Faktor Breite/2560, höchstens 2,5), die Kisten liegen auf Land über der Wasserlinie (bis zu sechs Ziehungen je Kiste)
   * @returns {number[]} Entity-IDs der Kisten
   */
  spawnRoundCrates(world, { rng, width, height, surfaceYFor, kisten = KISTEN_STANDARD, weit = false, planetPunkt = null }) {
    const activeRng = rng ?? this.rng;
    if (!activeRng) throw new Error('LootSystem benoetigt einen RNG');

    const count = rollCrateCount(activeRng, kisten);
    let amount = count === 'none' ? 0 : count === 'one' ? 1 : count === 'two' ? 2 : 3;
    // Breite Karte: auf 4704 px käme sonst eine Kiste auf rund 2900 px Karte (mittlere Karte: 1600 px).
    const faktor = weit ? Math.max(1, Math.min(2.5, width / 2560)) : 1;
    amount = Math.round(amount * faktor);
    if (kisten !== KISTEN_ALT) {
      // Fassung 2: nie mehr als `maxCratesOnMap` unaufgehobene Kisten gleichzeitig.
      let liegen = 0;
      for (const id of world.getEntitiesBySignature(COMPONENT_SIGNATURES.CRATE | COMPONENT_SIGNATURES.POSITION)) {
        if (world.isActive(id) && world.getComponent(id, 'Crate', 'picked') !== 1) liegen += 1;
      }
      amount = Math.max(0, Math.min(amount, Math.round(LOOT_DROP_RULES.maxCratesOnMap * faktor) - liegen));
    }
    const spawned = [];

    for (let i = 0; i < amount; i++) {
      let x = Math.round(activeRng.nextFloat(width * 0.08, width * 0.92));
      // Breite Karte: nicht in eine Wasserlinien-Senke (Grund unter 0,86·Höhe), die nächste Ziehung nehmen.
      for (let versuch = 0; weit && versuch < 6 && !(surfaceYFor(x) > 0 && surfaceYFor(x) < height * 0.86); versuch += 1) {
        x = Math.round(activeRng.nextFloat(width * 0.08, width * 0.92));
      }
      // Biomregel 15: auf dem Planeten rund um die Oberfläche (dieselbe Ziehung, umgedeutet als Lage am Kartenrand).
      const rund = planetPunkt ? planetPunkt((x - width * 0.08) / (width * 0.84)) : null;
      const groundY = rund ? 0 : surfaceYFor(x);
      const y = rund ? rund.y : (groundY > 0 ? groundY : height * 0.5) - KISTE_KANTE;

      const entityId = legeKiste(world, activeRng, rund ? rund.x : x, y, kisten);
      spawned.push(entityId);
    }

    world.services?.events?.emit('round_crates', { count, spawned });
    return spawned;
  }

  update(world, entities, _dt) {
    const services = world.services ?? {};
    const events = services.events ?? null;
    const inventory = services.inventory ?? null;
    const damageSystem = world.getSystem('damage');
    /*
     * ENG-6: Die Figurenliste stand vorher INNERHALB der Kistenschleife —
     * gleiche Signaturabfrage je Kiste und Tick. Einmal gezogen ist sie
     * wertgleich: Das Aufsammeln entfernt die Kiste, nie eine Figur.
     */
    const players = world.getEntitiesBySignature(
      COMPONENT_SIGNATURES.POSITION | COMPONENT_SIGNATURES.HEALTH,
      this.#spielerPuffer,
    );

    for (const crateId of entities) {
      if (!world.isActive(crateId)) continue;
      if (world.getComponent(crateId, 'Crate', 'picked') === 1) continue;
      // Eine fliegende Kiste lässt sich nicht aufheben — sie ist noch in der
      // Luft. Sonst könnte man sie im Vorbeifliegen aufschnappen.
      if (world.getComponent(crateId, 'Crate', 'inFlight') === 1) continue;

      let crateX = world.getComponent(crateId, 'Position', 'x') || 0;
      const crateY = world.getComponent(crateId, 'Position', 'y') || 0;
      // Biomregel Treiben (Fassung 6): eine liegende Kiste im Wasser wandert mit der Strömung (0 sonst).
      const treibweg = services.match?.wasserTreiben ? treibwegFuer(services, crateX, crateY, TREIBEN.treibenKiste) : 0;
      if (treibweg !== 0) { crateX += treibweg; world.setComponent(crateId, 'Position', 'x', crateX); }
      const crateType = world.getComponent(crateId, 'Crate', 'crateType');
      const weaponIndex = world.getComponent(crateId, 'Crate', 'weaponId');

      for (const playerId of players) {
        if (!world.isActive(playerId)) continue;
        const px = world.getComponent(playerId, 'Position', 'x') || 0;
        const py = world.getComponent(playerId, 'Position', 'y') || 0;
        if (Math.hypot(px - crateX, py - crateY) > PICKUP_RADIUS) continue;

        // Ist der Vorrat voll und enthält die Kiste eine Waffe, wird sie NICHT
        // aufgenommen. Stattdessen meldet ein Ereignis den Grund — der Spieler
        // muss erst abwerfen. Automatisches Überschreiben wäre ein Datenverlust
        // ohne Rückfrage.
        if (crateType === CRATE_TYPES.weapon
          && inventory?.isFull?.(playerId)
          && !inventory.has(playerId, weaponIdFromIndex(weaponIndex))) {
          events?.emit('crate_pickup_blocked', {
            crateId, playerId,
            weaponId: weaponIdFromIndex(weaponIndex),
            reason: 'voll',
          });
          // Nicht als aufgenommen markieren: die Kiste bleibt liegen.
          break;
        }

        // Munitionskiste: bleibt liegen, solange der Spieler keine Waffe hat, die sich füllen lässt.
        if (crateType === CRATE_TYPES.ammo && !inventory?.fuellbareWaffen?.(playerId)?.length) continue;

        world.setComponent(crateId, 'Crate', 'picked', 1);
        const reward = this.#applyPickup(world, playerId, crateType, weaponIndex, damageSystem, inventory, crateId);
        events?.emit('crate_pickup', { crateId, playerId, crateType, reward });
        world.removeEntity(crateId);
        break;
      }
    }
  }

  #applyPickup(world, playerId, crateType, weaponIndex, damageSystem, inventory, crateId) {
    switch (crateType) {
      case CRATE_TYPES.weapon: {
        const weaponId = weaponIdFromIndex(weaponIndex);
        // Munition aus der Kiste übernehmen, falls gesetzt (abgeworfene Waffe).
        // Eine Kiste aus dem Rundenablauf hat hier 0 und vergibt ein volles Magazin.
        const kistenMunition = world.getComponent(crateId, 'Crate', 'ammo') || 0;
        if (weaponId && inventory) {
          const uebergeben = kistenMunition !== 0 ? { ammo: kistenMunition } : {};
          inventory.grantWeapon(playerId, weaponId, uebergeben);
        }
        return { kind: 'weapon', weaponId, ammo: kistenMunition };
      }
      case CRATE_TYPES.ammo: {
        const menge = world.getComponent(crateId, 'Crate', 'ammo') || 0;
        const wahl = world.getComponent(crateId, 'Crate', 'weaponId') || 0;
        const gefuellt = inventory?.fuelleMunitionskiste?.(playerId, wahl, menge) ?? null;
        return { kind: 'ammo', weaponId: gefuellt?.weaponId ?? null, amount: gefuellt?.amount ?? 0 };
      }
      case CRATE_TYPES.sustain: {
        const amount = 25;
        damageSystem?.heal(world, playerId, amount);
        return { kind: 'heal', amount };
      }
      case CRATE_TYPES.trap: {
        const damage = 18;
        damageSystem?.applyDamage(world, playerId, damage, null);
        return { kind: 'trap', damage };
      }
      default:
        return { kind: 'empty' };
    }
  }

  get signature() {
    return COMPONENT_SIGNATURES.CRATE | COMPONENT_SIGNATURES.POSITION;
  }
}

export default LootSystem;
