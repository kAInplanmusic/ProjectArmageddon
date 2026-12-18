#!/usr/bin/env node
/**
 * Generiert src/shared/config/weapons.js aus project_armageddon_weapons_v1.json.
 *
 * Grund: JSON-Importe funktionieren in Node-ESM nur mit Import-Attributen,
 * Vite erwartet sie ohne. Eine generierte JS-Datei ist in beiden Laufzeiten
 * identisch importierbar und bleibt die Single Source of Truth fuer Runtime.
 *
 * WICHTIG: Die Quelldatei fuehrt zwei parallele Feldfamilien. Die camelCase-
 * Felder (`blastRadius`, `terrainDamage`, ...) sind ueberwiegend 0-Platzhalter,
 * die snake_case-Felder (`blast_radius`, `terrain_damage`, ...) tragen die
 * echten Werte und sind nur bei manchen Eintraegen vorhanden. Deshalb wird pro
 * Feld der erste *positive* Kandidat gewaehlt statt blind der erste.
 *
 * Aufruf: node scripts/build-weapon-catalog.mjs
 *
 * NEBENEFFEKT BEIM IMPORT — BEHOBEN
 * ---------------------------------
 * Diese Datei enthaelt ZWEI Dinge: die Generator-Logik (die eine Ausgabedatei
 * schreibt) und die exportierten Ableitungsfunktionen (`deriveMaxRange`,
 * `deriveCooldown`, `simulateProjectileReach`, ...). Der Schreibvorgang stand
 * frueher auf der obersten Ebene und lief damit AUCH bei einem reinen `import`.
 *
 * Nachgemessen war das an der mtime von `src/shared/config/weapons.js`
 * sichtbar. Die Tests `tests/range-cooldown.test.js`,
 * `tests/weapon-identity.test.js` und `tests/assets.test.js` importieren aus
 * dieser Datei und loesten den Schreibvorgang mit aus — im Vite-Log als drei
 * `page reload`-Zeilen zu sehen.
 *
 * Unkritisch war es, weil der Generator DETERMINISTISCH ist (dieselben Bytes,
 * `git status` blieb sauber). Die Schwaechen: Ein `import` soll nichts
 * veraendern, und in einem schreibgeschuetzten Checkout brach er ab — mit einem
 * Fehler, der nach einem Testproblem aussah.
 *
 * Der Schreibvorgang haengt jetzt an `import.meta.main` (siehe unten, fail-safe
 * gebaut) und ist in `tests/weapon-builder-guard.test.js` in BEIDE Richtungen
 * abgesichert: Import schreibt nicht, Programmaufruf schreibt weiterhin.
 *
 * Die Laufzeit-Helfer (`getWeapon`, `orderInventoryBySubcategory`, `hasFuse`)
 * sind KEINE Exporte dieser Datei — sie stehen im ERZEUGTEN Katalog
 * (`src/shared/config/weapons.js`) und werden hier nur als Text erzeugt.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
/*
 * Referenzwerte der Simulation — IMPORTIERT, nicht abgeschrieben.
 *
 * FUND (belegt, 2026-09-27): Hier standen vier eigene Literale
 * (`SIM_POWER = 100`, `SIM_POWER_TO_SPEED = 0.14`, `SIM_GRAVITY = 0.32`,
 * `SIM_DRAG = 0.995`) mit dem Kommentar „dieselben Größen wie im Motor".
 * Wertgleich — aber genau diese Datei ERZEUGT den Waffenkatalog, aus dem
 * `maxRange` je Waffe stammt. Wer `POWER_TO_SPEED` im Motor getunt und hier
 * nachzuziehen vergessen haette, haette einen Katalog mit falschen
 * Reichweiten erzeugt, ohne dass irgendeine Prüfung angeschlagen wäre:
 * die Werte sind Literale, keine Referenzen.
 *
 * Quelle ist `src/shared/ballistics.js`.
 */
import {
  POWER_TO_SPEED as SIM_POWER_TO_SPEED,
  PROJECTILE_GRAVITY as SIM_GRAVITY,
  PROJECTILE_DRAG as SIM_DRAG,
  MAX_POWER as SIM_POWER,
} from '../src/shared/ballistics.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const sourcePath = resolve(root, 'project_armageddon_weapons_v1.json');
const targetPath = resolve(root, 'src/shared/config/weapons.js');

const raw = JSON.parse(readFileSync(sourcePath, 'utf8'));

function toNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Waehlt den aussagekraeftigsten Wert aus mehreren Feldnamen.
 * Bevorzugt den ersten positiven Wert; sonst 0.
 */
/**
 * Schadenswert für Waffen, die in der Quelldatei KEINEN Designwert haben.
 *
 * 52 der 150 Waffen tragen nur den camelCase-Platzhalter mit dem konstanten Wert
 * 25. Ein Einheitswert für ein Drittel aller Waffen ist kein Balancing: ein
 * „Morgenstern" und ein „Astraltrank" richteten denselben Schaden an.
 *
 * Deshalb wird der Wert hier aus der Kategorie abgeleitet. Die Kategorie ist die
 * belastbare Angabe der Quelldatei (acht Gruppen), und sie beschreibt die Rolle:
 * ein Nahkampfangriff wirkt anders als ein schweres Geschütz. Dazu kommt eine
 * deterministische Streuung aus dem Index, damit nicht alle Waffen einer Gruppe
 * denselben Wert tragen — ohne Zufall, also in Replays stabil.
 *
 * Die Werte liegen bewusst über dem bisherigen Platzhalter: 25 war die Untergrenze
 * eines Ersatzwerts, nicht ein Designziel.
 */
export const DAMAGE_BY_CATEGORY = Object.freeze({
  melee: 30,
  ranged: 26,
  heavy_ranged: 52,
  elemental: 36,
  magic: 34,
  tech: 30,
  utility: 16,
  ultimate: 68,
});

/** Abgeleiteter Schaden für eine Waffe ohne Designwert. */
export function derivePlaceholderDamage(weapon) {
  const basis = DAMAGE_BY_CATEGORY[weapon.category] ?? 30;
  const index = toNumber(weapon.index);
  // 11 Stufen zwischen 0.82 und 1.18 — deterministisch aus dem Index.
  const streuung = 0.82 + ((index * 7) % 11) * 0.036;
  return Math.max(1, Math.round(basis * streuung));
}

/**
 * Waehlt den ersten positiven Wert aus mehreren Feldnamen.
 *
 * REIHENFOLGE IST ENTSCHEIDEND: In der Quelldatei sind die camelCase-Felder
 * ueberwiegend Platzhalter — `blastRadius`, `terrainDamage`, `fuseTime` und alle
 * Elementarschaeden stehen dort konstant auf 0, `baseDamage` konstant auf 25 und
 * `projectileSpeed` konstant auf 70. Die echten, je Waffe verschiedenen Werte
 * liegen in den snake_case-Feldern. Deshalb wird IMMER zuerst der snake_case-Name
 * uebergeben und der camelCase-Name nur als Rueckfall verwendet.
 */
function pickPositive(stats, ...names) {
  for (const name of names) {
    const value = toNumber(stats[name]);
    if (value > 0) return value;
  }
  return 0;
}

function pickString(stats, ...names) {
  for (const name of names) {
    const value = stats[name];
    if (typeof value === 'string' && value.length > 0) return value;
  }
  return null;
}

/**
 * Ermittelt den Schaden und woher er stammt.
 *
 * Die Quelldatei enthält das Feld `base_damage` nur für 124 der 150 Waffen.
 * Fehlt es, bleibt nur der camelCase-Platzhalter `baseDamage` mit dem konstanten
 * Wert 25 — ein Design-Wert ist das nicht. Statt ihn stillschweigend zu
 * übernehmen, wird die Herkunft mitgeführt, damit erkennbar bleibt, welche
 * Waffen echte Designdaten haben und welche einen Ersatzwert tragen.
 *
 * @returns {{damage:number, damageSource:'source'|'placeholder'|'none'}}
 */
/**
 * Vier Waffenpaare, die faktisch dieselbe Waffe waren.
 *
 * Ausgangslage: `Raketenwerfer Mk I` und `Mk II` hatten beide 25 Schaden und
 * 70 Geschwindigkeit — der „höhere" Mk hatte nur WENIGER Munition. Bei
 * `Maschinenpistole` verhielt es sich genauso. `Raketenrucksack` und `Mk III`
 * waren beide reine Fluggeräte, wobei es gar kein Mk I/II gab. Und
 * `Dimensionssprung I`/`II` waren in ALLEN Werten identisch.
 *
 * Eine Kennung, die keinen Unterschied bezeichnet, ist irreführend. Diese acht
 * Waffen bekommen deshalb eine eigene Identität mit einem echten Zielkonflikt:
 * jede Paarung ist stark in einer Sache und schwach in der anderen. Es gibt
 * keinen „höheren" Mk mehr, weil beide Varianten ihre Berechtigung haben.
 *
 * IDs, Indizes und Icons bleiben unberührt — die Quelldatei erlaubt ausdrücklich,
 * Anzeigenamen zu ändern, ohne IDs oder Assets anzutasten.
 */
export const WEAPON_IDENTITIES = Object.freeze({
  // Paar 1: schwerer Einzeltreffer gegen schnelle Salve.
  pa_037: {
    displayName: 'Raketenwerfer',
    concept: 'Eine Ladung, große Wirkung',
    overrides: { damage: 62, blastRadius: 46, projectileSpeed: 62, maxAmmo: 3, knockback: 30, terrainDamage: 55 },
  },
  pa_041: {
    displayName: 'Minirakete', // bis 2026-11-10 „Salvengeber": versprach eine Salve, feuert eine Rakete (BAL-16)
    concept: 'Schnelles kleines Kaliber, viele Schüsse',
    overrides: { damage: 22, blastRadius: 16, projectileSpeed: 92, maxAmmo: 6, knockback: 8, terrainDamage: 18 },
  },

  // Paar 2: Dauerfeuer auf kurze Distanz gegen Einzelschuss auf weite.
  pa_040: {
    displayName: 'Maschinenpistole',
    concept: 'Dauerfeuer, kurz und schnell',
    overrides: { damage: 14, blastRadius: 0, projectileSpeed: 90, maxAmmo: 8, knockback: 0, terrainDamage: 4 },
  },
  pa_056: {
    displayName: 'Präzisionsgewehr',
    concept: 'Ein Schuss, weit und hart',
    overrides: { damage: 55, blastRadius: 0, projectileSpeed: 100, maxAmmo: 2, knockback: 12, terrainDamage: 20 },
  },

  // Paar 3: kurzer Satz gegen weiter Gleitflug.
  pa_032: {
    displayName: 'Raketenrucksack',
    concept: 'Kurzer, häufiger Satz',
    // Reines Fluggerät: kein Schaden. Ohne diese Angabe hätte die Waffe den
    // abgeleiteten Kategoriewert bekommen — ein Fluggerät, das Schaden anrichtet,
    // wäre ein Widerspruch zur eigenen Beschreibung.
    overrides: { damage: 0, effectMagnitude: 64, maxAmmo: 6, cooldownTurns: 0 },
  },
  pa_114: {
    displayName: 'Gleitschirm',
    concept: 'Weiter, aber mit Pause',
    /*
     * „Weiter" loest seit Waffenfassung 10 die Wirkdistanz ein (`WAFFEN_F10_WERTE`:
     * Gleitschirm 160 px gegen Raketenrucksack 100 px), nicht `effectMagnitude`.
     * Bis Fassung 9 springen beide 60 px (SPECIAL_DEFAULTS.moveDistance); das bleibt
     * so, damit alte Aufzeichnungen bitgleich laufen. `effectMagnitude` ist die
     * Design-Kennzahl der Identitaet, siehe `FELDER_OHNE_PRODUKTLESER_BEWUSST`.
     */
    overrides: { damage: 0, effectMagnitude: 150, maxAmmo: 3, cooldownTurns: 2 },
  },

  // Paar 4: billiger Blitz gegen teurer weiter Riss.
  pa_087: {
    displayName: 'Dimensionssprung',
    concept: 'Kurzer, häufiger Blitz',
    // Häufig nutzbar: viel Munition, keine Pause. Das ist die Gegenleistung für
    // die geringe Weite.
    overrides: { damage: 0, effectMagnitude: 72, maxAmmo: 5, cooldownTurns: 0 },
  },
  pa_088: {
    displayName: 'Dimensionsriss',
    concept: 'Weiter Riss mit Nachladezeit',
    // Dafür weit und teuer: wenig Munition, eine Pause.
    overrides: { damage: 0, effectMagnitude: 165, maxAmmo: 2, cooldownTurns: 2 },
  },
});

/**
 * BALANCE-KORREKTUREN (Katalogfassung 2, 2026-10-14) — Schadenswerte, die nach
 * Messung (`scripts/waffen-balance.mjs`, `npm run balance:waffen`) von den
 * Quelldaten abweichen. Sie werden NACH den Identitäten und VOR allen Ableitungen
 * (Reichweite, Abklingzeit, Zünder, Leistungswert, Stufe) angewandt.
 *
 * Alte Aufzeichnungen müssen unverändert laufen: Die Altwerte stehen in
 * `src/shared/config/waffen-fassung.js` (`WAFFEN_ALT_WERTE`), ausgewählt über
 * `config.waffen` im Replay-Kopf. Die Stufe (`powerTier`) bleibt bei jeder
 * Korrektur gleich (Test `tests/langsam/waffen-fassung.test.js`).
 *
 * Kontaktwaffen (wirken nur bis ca. 40 px): rund +20 bis +27 % Schaden. Nur Waffen
 * mit Schadenswert aus der Designdatei (`damageSource: 'source'`): bei abgeleiteten
 * Werten (`placeholder`) ersetzte die Ableitung die Korrektur wieder.
 */
export const BALANCE_KORREKTUREN = Object.freeze({
  pa_001: { damage: 35 }, // Baseballschläger (Kontakt)
  pa_005: { damage: 50 }, // Morgenstern (Kontakt)
  pa_006: { damage: 25 }, // Schaufel (Kontakt)
  pa_007: { damage: 28 }, // Tonfa (Kontakt)
  pa_009: { damage: 37 }, // Eispickel (Kontakt)
  pa_040: { damage: 18 }, // Maschinenpistole (Startwaffe, 8 Schuss)
  pa_039: { damage: 48 }, // Feldmörser (Luftschlag, gemessen 2x Stufenmedian)
  pa_066: { damage: 56 }, // Haubitze (Luftschlag, gemessen 2x Stufenmedian)
  pa_140: { damage: 60 }, // Quantenkanone (Uncommon mit Rare-Schaden)
});

/**
 * Balance-Korrekturen der Katalogfassung 3 (`config.waffen: 3`), ZUSÄTZLICH zu denen
 * der Fassung 2. Gemessen mit `npm run balance:waffen` (Stufenmedian common 17,5,
 * uncommon 24,3; zu schwach < 0,5x, zu stark > 2x):
 *  - Maschinenpistole: 7,8 lag unter 8,75 (0,5x common).
 *  - Energiefaust und Flammenklinge (Hitscan, Schaden = `damage`; die Flammenklinge
 *    bekommt durch ihren Brandeffekt etwa +15 darauf): knapp unter 2x uncommon (48,6).
 */
export const BALANCE_KORREKTUREN_3 = Object.freeze({
  pa_040: { damage: 21 }, // Maschinenpistole (Startwaffe, 8 Schuss)
  pa_120: { damage: 48 }, // Energiefaust (Hitscan)
  pa_137: { damage: 33 }, // Flammenklinge (Hitscan + Brand)
});

/**
 * Balance-Korrekturen der Katalogfassung 4 (`config.waffen: 4`), ZUSÄTZLICH zu denen
 * der Fassungen 2 und 3. Gemessen mit `npm run balance:waffen` (Stufenmedian common 17,5,
 * uncommon 24,3; zu schwach < 0,5x, zu stark > 2x):
 *  - zu stark gesenkt: Goldene Hand (50 gegen Median 24,3),
 *    Quantengewehr (68,5), dazu die beiden stärksten Strahlwaffen
 *    Höllenkanone (102) und Feuerwesen (72).
 *  - zu schwach angehoben: Plasma-Gewehr, Armbrust, Minigun, Raketenkanone, Rakete
 *    (Bestwert 8 bis 13,7 gegen Median 24,3 / 48).
 */
export const BALANCE_KORREKTUREN_4 = Object.freeze({
  pa_083: { damage: 46 }, // Goldene Hand
  pa_104: { damage: 56 }, // Quantengewehr
  pa_139: { damage: 68 }, // Höllenkanone
  pa_118: { damage: 46 }, // Feuerwesen
  pa_068: { damage: 54 }, // Plasmagewehr
  pa_059: { damage: 66 }, // Armbrust
  pa_060: { damage: 34 }, // Gatlingkanone
  pa_069: { damage: 56 }, // Raketenkanone
  pa_038: { damage: 58 }, // Rakete
});

/**
 * Flugprofile der Katalogfassung 4 (`config.waffen: 4`): 22 Wurf- und Schusswaffen der Art
 * `direct_hit` flogen in nur zwei Bahnen (10 Klingen: 40,8 / 1,15 / 1 Abpraller; 12 Schusswaffen:
 * 70 / 1 / 0), fühlten sich also gleich an. Jetzt hat jede eine eigene Bahn (Tempo, Schwerkraft,
 * Abpraller, Rückstoß); Schaden, Magazin und Stufe bleiben (`tests/langsam/waffen-fassung.test.js`).
 * Muster: schwere Klingen kurz und hart, Degen und Messer flach und schnell, Handtuch lasch,
 * Granate und Axt mit Abprallern.
 */
export const FLUGPROFILE_4 = Object.freeze({
  pa_011: { projectileSpeed: 46, gravityScale: 1.1, knockback: 24 }, // Zwillingskatanas
  pa_012: { projectileSpeed: 44, gravityScale: 1.05, bounces: 0, knockback: 20 }, // Katana
  pa_014: { projectileSpeed: 45, gravityScale: 1.0, knockback: 30 }, // Taschenmesser
  pa_015: { gravityScale: 1.0, knockback: 38 }, // Runenschwert
  pa_016: { projectileSpeed: 45, gravityScale: 1.0, bounces: 0, knockback: 10 }, // Rapier
  pa_019: { projectileSpeed: 34, gravityScale: 1.3, bounces: 2, knockback: 44 }, // Doppelaxt
  pa_020: { projectileSpeed: 38, gravityScale: 1.2, bounces: 0, knockback: 40 }, // Kriegssense
  pa_021: { projectileSpeed: 42, gravityScale: 0.9, bounces: 3, knockback: 22 }, // Krummsäbel
  pa_024: { projectileSpeed: 78, gravityScale: 0.9, knockback: 10 }, // Mittelfinger
  pa_025: { projectileSpeed: 58, gravityScale: 1.25, knockback: 20 }, // Handtuch
  pa_027: { projectileSpeed: 64, gravityScale: 1.1, bounces: 1, knockback: 14 }, // Fackel
  pa_033: { projectileSpeed: 66, gravityScale: 1.05, knockback: 40 }, // Zauberstab
  pa_034: { projectileSpeed: 80, gravityScale: 0.9, knockback: 8 }, // Zauberbolzen
  pa_036: { projectileSpeed: 62, gravityScale: 0.9, knockback: 45 }, // Raketenhandschuh
  pa_042: { projectileSpeed: 52, gravityScale: 0.9, knockback: 12 }, // Feuerwerksrakete (bis 2026-11-10 „Feuerwerkssalve", BAL-16)
  pa_043: { projectileSpeed: 84, gravityScale: 0.95, knockback: 36 }, // Kampfgeschütz
  pa_045: { projectileSpeed: 74, gravityScale: 0.9, knockback: 24 }, // Schwere Rakete (bis 2026-11-10 „Raketensalve", BAL-16)
  pa_047: { projectileSpeed: 56, gravityScale: 1.2, bounces: 2, knockback: 28 }, // Handgranate
  pa_050: { projectileSpeed: 54, gravityScale: 1.25, bounces: 1, knockback: 40 }, // Doppelkopfaxt
  pa_051: { projectileSpeed: 90, gravityScale: 0.95, knockback: 6 }, // Wurfklingen
});

/**
 * Abgeleitete Felder, die trotz geändertem Schaden bleiben (Fassung 3): Die Ableitung
 * würde sonst die Abklingzeit der Flammenklinge streichen und die Abschwächung
 * teilweise aufheben. Die Reichweite folgt dagegen dem Schaden (Ableitungstest).
 */
export const FESTE_ABLEITUNGEN_3 = Object.freeze({
  pa_137: { cooldown: 1 },
});

/**
 * Auslese-Angleichung (2026-10-28, `docs/balance-auslese/*.md`, Abschnitt "Umgesetzt (Auslese)" in
 * `docs/audit-waffen-2026-10-28.md`): Katalogwerte, die der Motor nicht liest, bzw. die vom Spielwert der
 * Fassung 5 abweichen, auf den gespielten Wert gebracht. Sie werden NACH allen Ableitungen (Reichweite,
 * Abklingzeit, Zünder, Aufruf-Art) und VOR `powerScore`/`powerTier` angewandt: Nur Leistungswert, Stufe
 * (Beutegewicht) und Anzeige ändern sich, nicht, was der Motor spielt. Die Fassungen 1 bis 4 sehen weiter
 * die alten Katalogwerte (`WAFFEN_F4_WERTE` in `src/shared/config/waffen-fassung.js`).
 *
 * (a) Spielwert der Fassung 5 (`WAFFEN_F5_WERTE` dort; Test `tests/waffen-auslese.test.js` hält beide gleich).
 * (b) Selbstwirkungen: der Schaden fließt nirgends ein (Munition, Rüstung, Verschiebung; Wächterstatue heilt
 *     über die Untergrenze 35). Nicht beim Wachgeschütz (der Katalogschaden speist das Geschütz) und nicht
 *     beim Blutritual (Heilung 60 = 1,2 x Schaden 50).
 * (c) Strahlwaffen (`delivery: hitscan`): `#resolveHitscan` wendet nur Schaden, Schadensart und Zielwirkung an;
 *     Radius, Fläche, Rückstoß und Geländeschaden bleiben unwirksam und zählen nicht mehr im Leistungswert.
 */
export const KATALOG_F5_SCHADEN = Object.freeze({
  pa_026: 36, pa_041: 48, pa_055: 42, pa_059: 41, pa_063: 32, pa_071: 55, pa_075: 45, pa_097: 30, pa_104: 45, pa_140: 47,
});
export const AUSLESE_KORREKTUREN = Object.freeze({
  // (b) Selbstwirkungen ohne Schaden
  pa_115: { damage: 0 }, // Wächterstatue
  pa_122: { damage: 0 }, // Endlosschleife
  pa_125: { damage: 0 }, // Nachschubkiste
  pa_126: { damage: 0, terrainDamage: 0 }, // Bunker
  pa_127: { damage: 0 }, // Teleportplattform
  pa_128: { damage: 0 }, // Hologrammportal
  pa_130: { damage: 0 }, // Tarnnetz
  pa_131: { damage: 0 }, // Schlauchboot
  pa_116: { blastRadius: 0, aoe: false, elemental: { poison: 0 } }, // Blutritual (Heilung bleibt)
  // (c) Strahlwaffen: Umkreisfelder, die der Strahl nicht liest
  pa_121: { blastRadius: 0, knockback: 0, aoe: false }, // Raketenfaust
  pa_123: { blastRadius: 0, knockback: 0, aoe: false }, // Magnetkanone
  pa_132: { blastRadius: 0, knockback: 0, aoe: false }, // Alte Dame
  pa_134: { blastRadius: 0, aoe: false }, // Luftangriff
  pa_135: { blastRadius: 0, aoe: false }, // Meteorregen
  pa_138: { blastRadius: 0, knockback: 0, aoe: false }, // Arkanhammer
  pa_129: { blastRadius: 0, aoe: false }, // Tesla-Turm
  pa_136: { blastRadius: 0, terrainDamage: 0, aoe: false }, // Bohrkopfrakete
  pa_113: { terrainDamage: 0 }, // Bohrkanone
  pa_139: { blastRadius: 0, aoe: false }, // Höllenkanone (Brand bleibt)
  pa_081: { blastRadius: 0, aoe: false }, // Zauberbuch der Leere
  pa_085: { blastRadius: 0, aoe: false }, // Chaosmagier
  pa_086: { blastRadius: 0, knockback: 0, aoe: false }, // Windkrieger
  pa_090: { blastRadius: 0, aoe: false }, // Giftpilz
  pa_091: { blastRadius: 0, aoe: false }, // Astralkugel
  pa_098: { blastRadius: 0, aoe: false }, // Lavaelixier
  pa_102: { blastRadius: 0, aoe: false }, // Gedankensturm
  pa_103: { blastRadius: 0, aoe: false }, // Verderbniskelch
  pa_106: { blastRadius: 0, aoe: false }, // Sonnenamulett
  pa_083: { knockback: 0 }, // Goldene Hand
  pa_108: { knockback: 0 }, // Zauberpeitsche
});

/** Identität einer Waffe (oder null). */
export function identityFor(weaponId) {
  return WEAPON_IDENTITIES[weaponId] ?? null;
}

/**
 * Anzeigename einer Waffe.
 *
 * Waffen mit eigener Identität tragen ihren neuen Namen; alle übrigen den
 * Namen aus der Quelldatei. Die Vereinheitlichung der Serienkennungen entfällt,
 * weil die betroffenen Paare jetzt eigenständige Namen haben.
 */
export function normalizeDisplayName(name, weaponId = null) {
  const identity = weaponId ? identityFor(weaponId) : null;
  return identity?.displayName ?? name;
}

/**
 * Zünder: Waffen, die nicht beim Aufprall, sondern nach einer Verzögerung
 * wirken.
 *
 * Die Quelldatei führt `fuse_time` nur bei EINER Waffe (Kaktusbombe, 1,8 s);
 * bei den übrigen 149 steht der Platzhalter 0. Damit sind Granaten faktisch
 * Aufprallwaffen — der Name verspricht aber etwas anderes.
 *
 * Erkannt werden sie an ihrem Wirkungsnamen und am Anzeigenamen. Die Dauer wird
 * NICHT gewürfelt, sondern aus der Wucht abgeleitet: eine stärkere Ladung hat
 * einen längeren Zünder, damit man ihr ausweichen kann. Das ist die einzige
 * sinnvolle Staffelung — ein kurzer Zünder an einer starken Bombe wäre kein
 * Spiel, sondern ein Zufallstreffer.
 */
export const FUSE_SPECIALS = Object.freeze(new Set([
  'fragmentation', 'sticky', 'delayed_bot', 'banana_split', 'spike_blast',
  'energy_explosion', 'cosmic_banana', 'fire_pool', 'poison_cloud',
  'poison_zone', 'tentacle_zone', 'lava', 'meteor_impact', 'meteor_rain',
  'shell', 'hell_cannon',
]));

/**
 * Anflugarten nach Wirkungsnamen.
 * `sky`: von oben herab (Luftangriff, Mörser, Meteor).
 * `flank`: von der Seite in Zielrichtung (schwere Artillerie, Kanone).
 */
export const STRIKE_FROM_SKY = Object.freeze(new Set([
  'air_strike', 'mortar', 'meteor_impact', 'meteor_rain', 'artillery',
]));
export const STRIKE_FROM_FLANK = Object.freeze(new Set([
  'hell_cannon', 'railgun', 'sniper', 'drill_cannon',
]));

/** Anflugart einer Waffe ('self' | 'sky' | 'flank'). */
export function strikeStyleFor(weapon) {
  if (STRIKE_FROM_SKY.has(weapon.special)) return 'sky';
  if (STRIKE_FROM_FLANK.has(weapon.special)) return 'flank';
  return 'self';
}

/** Zündnamen, die im Anzeigenamen erkennbar sind (Rückfall). */
const FUSE_NAME_HINTS = ['granate', 'bombe', 'mine', 'spreng', 'eimer', 'molotow'];

/**
 * Hat diese Waffe einen Zünder?
 *
 * Die ANGABE AUS DER DESIGNDATEI schlägt jede Erschließung: `impact` heißt
 * „kein Zünder", `timed` heißt „Zünder". Nur wenn die Absicht fehlt (ältere
 * Designdatei), greifen Wirkungsname und Namenshinweis wie zuvor.
 */
export function hasFuse(weapon) {
  if (weapon.fuseIntent === 'impact') return false;
  if (weapon.fuseIntent === 'timed') return true;
  if (FUSE_SPECIALS.has(weapon.special)) return true;
  const name = (weapon.displayName ?? '').toLowerCase();
  return FUSE_NAME_HINTS.some(hinweis => name.includes(hinweis));
}

/**
 * Zünderdauer in Sekunden.
 * Stufen 1–5, abgeleitet aus dem Schaden: stärkere Ladung, längerer Zünder.
 *
 * @returns {number} 0 = kein Zünder (Aufprallwaffe)
 */
export function deriveFuseTime(weapon) {
  if (!hasFuse(weapon)) return 0;
  const dmg = weapon.damage ?? 0;
  if (dmg < 25) return 1;
  if (dmg < 40) return 2;
  if (dmg < 55) return 3;
  if (dmg < 75) return 4;
  return 5;
}

/**
 * Die vier Gruppen der Waffenauswahl.
 *
 * Acht Kategorien der Quelldatei werden auf vier Gruppen abgebildet. Das ist die
 * Gliederung, die der Spieler sieht: mehr als vier Gruppen sind am Rand des
 * Spielfelds nicht mehr erfassbar, und mehrere Kategorien teilen sich eine
 * Spielweise (Technik, Nutzen und Ultimatives sind alle Sonderwerkzeuge).
 */
export const WEAPON_SUBCATEGORIES = Object.freeze([
  { id: 'melee', label: 'Nahkampf', categories: ['melee'] },
  { id: 'guns', label: 'Schusswaffen', categories: ['ranged', 'heavy_ranged'] },
  { id: 'elemental', label: 'Elementar & Magie', categories: ['elemental', 'magic'] },
  { id: 'special', label: 'Technik & Nutzen', categories: ['tech', 'utility', 'ultimate'] },
]);

/** Gruppe einer Kategorie (oder null, wenn unbekannt). */
export function subcategoryFor(category) {
  const treffer = WEAPON_SUBCATEGORIES.find(gruppe => gruppe.categories.includes(category));
  return treffer?.id ?? null;
}

/**
 * Gadgets: Selbst- und Hilfsmittel, die keine Waffen sind (Fluggeräte, Haken, Plattformen, Kisten, Tarnung, Schutz).
 * Das Feld `gadget` ersetzt NICHT die Kategorie: Loadouts, Kits, Start-Kits, Beute und Tests lesen weiter `category`.
 * Es trägt nur die Anzeige (Waffenmenü, Liste, Hilfe: Gruppe "Gadgets") und die Ordnung der Zifferntasten.
 * Entscheidung je Eintrag (Kategorie `utility` mit zehn Einträgen plus die Hilfsmittel aus `ranged` und `tech`):
 *   Gadget: Raketenrucksack, Düsenrucksack, Gleitschirm (Fliegen), Enterhaken (Haken zum Versetzen), Wächterstatue (heilt),
 *   Munitionskiste, Nachschubkiste, Endlosschleife (Munition), Bunker, Tarnnetz (Rüstung), Teleportplattform,
 *   Hologrammportal, Schlauchboot (Versetzen). Alle sind Selbstwirkung ohne Schaden am Ziel.
 *   Waffe bleibt: Bohrkanone (gräbt, schadet), Blutritual (Schaden), Ananasbombe, Feuerwesen, Energiefaust (Schaden),
 *   Wachgeschütz (schießt selbst; ein Geschütz ist eine Waffe).
 */
export const GADGET_IDS = Object.freeze([
  'pa_032', 'pa_111', 'pa_112', 'pa_114', 'pa_115', 'pa_119', 'pa_122', 'pa_125', 'pa_126', 'pa_127', 'pa_128', 'pa_130', 'pa_131',
]);

export function resolveDamage(stats) {
  const fromSource = toNumber(stats.base_damage);
  if (fromSource > 0) return { damage: fromSource, damageSource: 'source' };

  const fromCamel = toNumber(stats.baseDamage);
  if (fromCamel > 0) {
    // Nur vorhanden, wenn `base_damage` fehlt: das ist der Platzhalter.
    return { damage: fromCamel, damageSource: 'placeholder' };
  }
  return { damage: 0, damageSource: 'none' };
}

/**
 * Namenshinweise für die Schadensart, wenn die Quelldatei keine angibt.
 *
 * FUND (belegt, gemessen 2026-09-24): 26 der 150 Waffen tragen KEIN
 * `damage_type` (alle melee sowie ein Teil der ranged/heavy_ranged). Der
 * Generator füllte dafür pauschal "physical" — ein Raketenwerfer und eine
 * Maschinenpistole hatten damit dieselbe Schadensart wie ein Baseballschläger.
 *
 * Die Hinweise sind deterministisch und aus dem ANZEIGENAMEN abgeleitet — die
 * Quelle wird nicht angetastet. Reihenfolge ist entscheidend: der erste
 * passende Hinweis gewinnt.
 */
const DAMAGE_TYPE_BY_NAME_HINT = Object.freeze([
  // 'rakete' seit 2026-11-10: pa_045 heißt „Schwere Rakete" statt „Raketensalve" und bleibt explosiv (BAL-16).
  ['explosive', ['raketen', 'rakete', 'granate', 'feuerwerk', 'geschütz', 'spreng', 'bombe', 'mine', 'salve']],
  ['fire', ['fackel', 'feuer', 'flamme', 'brand', 'lava', 'glut']],
  ['electric', ['blitz', 'strom', 'elektro', 'tesla', 'plasma']],
  ['arcane', ['magisch', 'zauber', 'rune', 'arkana']],
  ['ice', ['eis', 'frost', 'kälte']],
  ['poison', ['gift', 'säure', 'toxin']],
  ['energy', ['energie', 'quanten', 'strahl']],
]);

/**
 * Schadensart einer Waffe.
 *
 * Die Quelldatei führt `damage_type` nur für 124 der 150 Waffen. Fehlt es,
 * wird die Art aus dem Anzeigenamen abgeleitet; greift auch das nicht, gilt
 * "physical" (die belastbare Standardannahme für Schneiden/Schlagen).
 */
export function deriveDamageType(stats, displayName) {
  const explizit = pickString(stats, 'damage_type', 'damageType');
  if (explizit) return { damageType: explizit, damageTypeSource: 'source' };

  const name = String(displayName ?? '').toLowerCase();
  for (const [art, hinweise] of DAMAGE_TYPE_BY_NAME_HINT) {
    if (hinweise.some(hinweis => name.includes(hinweis))) {
      return { damageType: art, damageTypeSource: 'derived' };
    }
  }
  return { damageType: 'physical', damageTypeSource: 'derived' };
}

/**
 * Wirkungsnamen, die eine FREIE SICHTLINIE zum Ziel verlangen.
 *
 * FUND (belegt, gemessen 2026-09-24): `requiresLineOfSight` stand in der
 * Quelldatei für ALLE 150 Waffen auf false — ein Feld mit einer Zusage ohne
 * Wirkung. Der Motor las es nirgends (außer als 0,95-Multiplikator im
 * powerScore, wo false ebenfalls nichts bewirkte).
 *
 * Eine Sichtlinien-Waffe ist eine, die DIREKT zielt: Präzision, Strahl,
 * Plasma, Pfeil, Blitz. Ein Mörser oder eine Granate braucht bewusst KEINE
 * Sichtlinie — man schießt über Deckung hinweg. Deshalb wird das Merkmal aus
 * dem Wirkungsnamen abgeleitet statt pauschal gesetzt.
 */
export const LINE_OF_SIGHT_SPECIALS = Object.freeze(new Set([
  'precision', 'sniper', 'railgun', 'laser', 'beam', 'quantum_shot',
  'quantum_blast', 'plasma_bolt', 'plasma', 'arrow',
  'heavy_arrow', 'magic_bolt', 'chain_lightning', 'rifle', 'blaster',
  'revolver', 'pistole', 'magic_whip', 'energy_fist', 'magic_hammer',
]));
/*
 * NICHT in der Liste: `drill_cannon`. Die Bohrkanone kommt als `flank`-Anflug
 * (schwere Artillerie von der Seite) und schießt damit über Deckung hinweg —
 * eine Sichtlinie zu verlangen widerspräche ihrer Anflugart. Das hat
 * `npm run check:damage-types` beim ersten Lauf beanstandet (pa_113).
 */

/** Braucht diese Waffe freie Sicht zum Ziel? */
export function needsLineOfSight(weapon) {
  if (weapon.requiresLineOfSight) return true;
  return LINE_OF_SIGHT_SPECIALS.has(weapon.special);
}

/**
 * Referenzwert der `gravity`-Skala in den Quelldaten.
 *
 * Die Quelle nennt für 26 Waffen einen Wert zwischen 62 und 92, wovon 19 exakt
 * 65 haben — 65 ist damit der Bezugswert, 62/70/…/92 sind Abweichungen davon in
 * Prozent. Alle übrigen Waffen führen das Feld gar nicht.
 *
 * WICHTIG: Der Wert ist KEIN Multiplikator. Ihn direkt als `gravityScale` zu
 * verwenden setzte die Fallbeschleunigung auf das 65-fache (20,8 statt 0,32
 * px/Tick²); das Geschoss schlug im nächsten Tick auf dem Boden auf und die
 * Waffe war wirkungslos. Deshalb wird auf den Bezugswert normalisiert.
 */
export const GRAVITY_REFERENCE = 65;

/**
 * Wandelt den `gravity`-Wert der Quelle in einen Multiplikator um.
 *
 * Unbestimmt (fehlend oder 0) → 1.0, also die normale Fallbeschleunigung der
 * Engine. Angegeben → Verhältnis zum Bezugswert, hier 0.95 bis 1.42.
 *
 * @param {object} stats - Rohstatistik einer Waffe
 * @returns {number} Multiplikator für DEFAULT_PROJECTILE_GRAVITY
 */
export function gravityScaleFor(stats) {
  const raw = pickPositive(stats, 'gravity', 'gravity_scale');
  if (raw <= 0) return 1;
  const scale = raw / GRAVITY_REFERENCE;
  // Sicherheitsgrenzen: ein fehlerhafter Quelldatensatz darf die Simulation
  // nicht unspielbar machen.
  return Number(Math.min(3, Math.max(0.2, scale)).toFixed(4));
}

/**
 * Einstufung in fünf Stufen.
 *
 * Die Quelldaten kennen nur `common`, `uncommon` und `rare`. `epic` und
 * `legendary` werden deshalb NICHT erfunden, sondern deterministisch aus den
 * Waffenwerten abgeleitet: eine reine Funktion der Statistik, damit dieselbe
 * Waffe immer dieselbe Stufe bekommt.
 *
 * Die Gewichtung spiegelt den tatsächlichen Kampfwert wider: Schaden und
 * Flächenwirkung wiegen am schwersten, danach Terrain-Abbau, Rückstoß und
 * Elementareffekte. Munition und Abklingzeit wirken als Begrenzung — eine
 * stärkere Waffe mit sehr wenig Munition steigt dadurch nicht auf.
 */
export function computePowerScore(weapon) {
  const elemental = (weapon.elemental?.fire ?? 0)
    + (weapon.elemental?.ice ?? 0)
    + (weapon.elemental?.poison ?? 0);

  const rawScore =
    weapon.damage * 1.0
    + weapon.blastRadius * 0.85
    + weapon.terrainDamage * 0.6
    + weapon.knockback * 0.12
    + (weapon.aoe ? 12 : 0)
    + weapon.piercing * 6
    + weapon.homing * 0.5 // bis 2026-10-28: 5 (175 und 350 Punkte allein aus Zielsuche, Auslese melee-utility)
    + weapon.bounces * 3
    + elemental * 0.5;

  // Verfügbarkeitsfaktor: viel Munition und keine Abklingzeit machen eine Waffe
  // im Spiel wertvoller, sehr wenig Munition drückt den Wert.
  const ammoFactor = weapon.maxAmmo <= 0 ? 1 : 1 + Math.min(0.25, (weapon.maxAmmo - 3) * 0.05);
  const cooldownFactor = weapon.cooldown > 0 ? 0.9 : 1;
  const losFactor = weapon.requiresLineOfSight ? 0.95 : 1;

  return Number((rawScore * ammoFactor * cooldownFactor * losFactor).toFixed(2));
}

/** Schwellen der abgeleiteten Einstufung. Bewusst dokumentiert und testbar. */
export const POWER_TIERS = Object.freeze([
  Object.freeze({ tier: 'legendary', min: 190 }),
  Object.freeze({ tier: 'epic', min: 130 }),
  Object.freeze({ tier: 'rare', min: 80 }),
  Object.freeze({ tier: 'uncommon', min: 45 }),
  Object.freeze({ tier: 'common', min: 0 }),
]);

/** Ordnet einem Leistungswert die Stufe zu. */
export function tierForScore(score) {
  return (POWER_TIERS.find(entry => score >= entry.min) ?? POWER_TIERS[POWER_TIERS.length - 1]).tier;
}

/** Basis-URL für Waffen-Icons (Vite löst den Import-Pfad relativ zu diesem Modul auf). */
export const WEAPON_ICON_BASE = '../../client/assets/icons';

/** Icons liegen als `<Dateiname ohne Endung>_icon.png` vor. */
/**
 * Absoluter URL zum Waffen-Icon.
 *
 * Der gespeicherte `iconPath` ist relativ zu DIESER Datei
 * (src/shared/config/), nicht zu der Datei, die ihn benutzt. Wird er im Client
 * gegen das aufrufende Modul aufgeloest, zeigt er ins Leere — genau das war der
 * Fall: Der Client liegt eine Ebene tiefer, die Icons waren dadurch nie
 * geladen. Die Aufloesung gehoert deshalb hierher, wo der Pfad entsteht.
 */
export function iconUrlFor(weapon) {
  if (!weapon || !weapon.iconPath) return null;
  return new URL(weapon.iconPath, import.meta.url).href;
}

export function iconPathFor(iconFile) {
  if (!iconFile) return null;
  const stem = String(iconFile).replace(/\.[^.]+$/, '');
  return `${WEAPON_ICON_BASE}/${stem}_icon.png`;
}

/**
 * Hat diese Waffe eine Wirkung über Schaden und Fläche hinaus?
 *
 * Eigene Prüfung mit der Liste aus `src/engine/specials.js`: Der Generator darf
 * nicht von der Laufzeit abhängen (Build-Reihenfolge), braucht aber dieselbe
 * Aussage, um zu entscheiden, ob eine Waffe überhaupt erspielbar ist.
 */
/*
 * ═══════════════════════════════════════════════════════════════════════════
 * FELDER OHNE LESER — die Fehlerklasse dieses Projekts, hier festgehalten.
 *
 * GEMESSEN (2026-09-27, Sonde ueber `src/**` ausserhalb dieser Katalogdatei):
 * Von den 42 Feldnamen des Katalogs hat eine Reihe KEINEN Motor- oder
 * Clientleser. Ein Feld, das niemand liest, ist keine Eigenschaft, sondern eine
 * Behauptung — der Spieler liest „weiter Gleitflug" und die Figur springt 60 px.
 *
 * Diese beiden Listen sind die EINE Quelle fuer die Antwort auf die Frage
 * „warum steht das da?". `tests/weapon-field-wiring.test.js` verbindet sie mit
 * dem erzeugten Katalog: Jedes Feld ohne Leser MUSS hier stehen. Ein neues Feld
 * ohne Leser faellt damit im Test auf, statt still im Katalog zu liegen.
 *
 * Die Listen sind ABSICHTLICH hier und nicht in `src/`: Sie beschreiben die
 * Begruendung der Ausgabe, nicht das Spiel.
 * ═══════════════════════════════════════════════════════════════════════════
 */

/**
 * Katalogfelder ohne Produktleser — BEWUSST ohne Leser.
 *
 * Aufgenommen ist nur, was eine nachvollziehbare Aufgabe hat: Herkunftsnachweis
 * fuer Pruefwerkzeuge, Quellwert fuer eine Ableitung, oder Laufzeit-API, die von
 * einem anderen Modul derselben Datei benutzt wird. Wer hier etwas ergaenzt,
 * muss den Grund nennen koennen — „ist eben da" ist keiner.
 */
export const FELDER_OHNE_PRODUKTLESER_BEWUSST = Object.freeze({
  aoe: 'Abgeleiteter Alias von `blastRadius > 0` (eine Aussage, eine Quelle). '
    + 'Kein Motorleser, weil der Radius die Aussage schon traegt; '
    + '`npm run check:effects` haelt die Gleichheit beider Felder fest.',
  concept: 'Freiraum-Beschreibung der acht Waffen mit eigener Identitaet '
    + '(zwei Saetze zum Zielkonflikt). Adressat ist der Mensch an der Designdatei, '
    + 'nicht der Motor; `tests/weapon-identity.test.js` liest sie.',
  cooldownSource: 'Herkunftsnachweis: der `cooldown`-Wert der Designdatei. '
    + 'Er ist dort konstant 0, deshalb ist der Nachweis heute bei allen 150 Waffen '
    + '0. Er belegt, dass die Nachladezeit HERGELEITET ist und nicht abgeschrieben.',
  damageSource: 'Herkunftsnachweis des Schadenswerts: `source` (Designdaten), '
    + '`placeholder`/`derived` (Ersatzwert aus der Kategorie). '
    + '`npm run balance` und `tests/assets.test.js` lesen ihn.',
  damageTypeSource: 'Herkunftsnachweis der Schadensart: `source` (Designdatei, 124) '
    + 'oder `derived` (aus dem Anzeigenamen, 26). `tests/weapon-damage-types.test.js` liest ihn.',
  fuseIntent: 'Die ZUENDER-ABSICHT der Designdatei (`timed`/`impact`), nicht der Zuender '
    + 'selbst. Der Motor liest `fuseTime` — den aus der Absicht ABGELEITETEN Wert; die '
    + 'Absicht bleibt daneben stehen, weil ohne sie nicht pruefbar waere, ob die Ableitung '
    + 'stimmt (`npm run check:fuses` vergleicht beide und schlaegt bei Widerspruch fehl). '
    + 'In `src/engine/shooting.js` steht der Name nur in einem Kommentar.',
  iconPath: 'Wird von `iconUrlFor` IN DIESER DATEI gelesen (der Client ruft nur '
    + '`iconUrlFor(weapon)`), und `iconUrlFor` loest ihn gegen diese Datei auf. '
    + 'Ein Pfad ausserhalb dieser Datei aufzuloesen war der Fehler, der die Icons ins Leere '
    + 'zeigen liess — deshalb steht der Leser hier und nicht im Client.',
  internalName: 'Stabile Kennung der Designdatei (ASCII, ohne Umlaute) fuer '
    + 'Werkzeuge und Zuordnungen. Anzeigenamen duerfen sich aendern, diese Kennung nicht.',
  projectileSpeed: 'Quellwert (0/70/48…). Der Motor liest NICHT ihn, sondern den '
    + 'normalisierten `speedFactor` daraus — sonst gaebe es zwei Aussagen ueber dieselbe '
    + 'Geschwindigkeit. Skripte und Gates lesen den Rohwert weiter (check:reichweite).',
  requiresLineOfSightSource: 'Herkunftsnachweis der Sichtlinie (`none`/`derived`/`source`). '
    + '`npm run check:damage-types` prueft damit, dass ein Sichtlinien-Verlangen aus der '
    + 'Designdatei stammt und nicht erfunden wurde.',
  effectMagnitude: 'Design-Kennzahl der Weite bei den vier Flug-/Sprunggeraeten (64/72/150/165), '
    + 'Adressat ist die Identitaetspruefung (`tests/weapon-identity.test.js`: Abwaegung je Paar). '
    + 'Der Motor liest sie bewusst NICHT: Die gespielte Weite steht seit Waffenfassung 10 in '
    + '`wirkung.distance` (`WAFFEN_F10_WERTE`, Raketenrucksack 100, Gleitschirm 160, '
    + 'Dimensionssprung 80, Dimensionsriss 165); ein Leser im Katalogpfad haette die Fassungen '
    + '1 bis 9 veraendert (dort springen alle vier 60 px). ENG-8, entschieden 2026-11-02.',
});

/**
 * Katalogfelder, deren Leser FEHLT — offene Luecke, gemeldet.
 *
 * Der Unterschied zur Liste darueber: Diese Felder sind NICHT bewusst ohne Leser.
 * Sie tragen Daten, die ein Versprechen ausdruecken, und der Code, der es
 * einloesen muesste, ist nicht da. Nachgetragen wird er in `src/` — nicht hier.
 */
export const FELDER_OHNE_PRODUKTLESER_OFFEN = Object.freeze({
  // Leer seit 2026-11-02: `effectMagnitude` ist begruendet (siehe BEWUSST), die Weite kommt aus Fassung 10.
});

const SPECIAL_WITHOUT_DAMAGE = new Set([
  'flight', 'mobility', 'water_mobility', 'grapple', 'teleport', 'portal',
  'portal_field', 'hologram_portal', 'teleport_platform', 'dimension_orb',
  'dimensionssprung', 'hook_pull', 'ammo_drop', 'supply_drop', 'loop',
  'target_scan', 'random_effect', 'random_spell', 'scroll_spell', 'mutation',
  'heal', 'instant_heal', 'guardian', 'blood_ritual', 'shield_heal',
  'shield_freeze', 'guardian_ultimate', 'bunker', 'buff', 'area_buff',
  'relic_buff', 'random_buff', 'time_control', 'camouflage',
]);

/**
 * Bezugsgeschwindigkeit der Quelldaten.
 *
 * `projectile_speed` liegt zwischen 48 und 100, der Modalwert ist 70. Die 70 ist
 * damit die normale Geschwindigkeit; alles andere skaliert darum herum. Wichtig:
 * Das Feld war bis hierher TOT — der Motor hat es nie gelesen und jedes Geschoss
 * flog gleich schnell. Eine `Minigun` und ein `Mörser` waren dadurch technisch
 * identisch im Flug.
 */
export const REFERENCE_PROJECTILE_SPEED = 70;

/**
 * Nahkampfwaffen flugfähig machen — als WURF.
 *
 * ## Der Befund
 *
 * Gemessen mit `npm run balance`: **21 der 150 Waffen haben Schadenswerte
 * (20–52), aber keine Wirkung.** Alle sind `category: 'melee'`. Der Grund steht
 * in den Daten:
 *
 *   projectileSpeed = 0   -> es fliegt nichts
 *   blastRadius     = 0   -> es explodiert nichts
 *
 * Der Motor kennt `melee` nicht — es gibt keine Nahkampfmechanik. Die Waffe ist
 * ausrüstbar und abfeuerbar, aber es geschieht nichts. Der Balance-Bericht
 * nannte das „Datenmangel"; das ist ungenau: Die Schadenswerte SIND vorhanden,
 * es fehlt die Mechanik.
 *
 * ## Warum Wurf und nicht Nahkampf-Zone
 *
 * Drei Wege waren denkbar (Wurf, aufgestellte Zone, Einträge streichen). Gewählt
 * ist der WURF, weil er den bestehenden Spielrahmen nicht umbaut:
 *
 *  - Der Motor hat bereits einen Projektilpfad; hier werden nur dessen
 *    Eingangswerte gesetzt. Keine neue Systemart, kein neuer Zustand.
 *  - Das Spielgefühl bleibt Artillerie: zielen, Kraft dosieren, Flugbahn lesen.
 *  - Eine „aufgestellte Zone" hätte neben dem Geschütz eine ZWEITE stationäre
 *    Mechanik geschaffen — zwei Dinge, die dasselbe tun, sind eine schlechtere
 *    Antwort als eines, das beides kann.
 *
 * ## Was der Wurf NICHT ist
 *
 * Kein Fernkampf: Die Reichweite bleibt bewusst kurz. Ein Katana, das über die
 * halbe Karte fliegt, wäre keine Nahkampfwaffe mehr, sondern ein besserer
 * Speer — und die Waffe hieße weiter Klinge. Die Physik sagt „geworfen", der
 * Name sagt „geschlagen"; die Reichweite hält den Widerspruch klein.
 *
 * ## Verhältnis zur tatsächlichen Wurfweite im Match
 *
 * `simulateProjectileReach` rechnet mit NEUTRALEM Klassenprofil (Faktor 1,0) und
 * einer Bahn, die auf Zielhöhe endet. Im Match gilt beides nicht:
 *
 *   - `launchSpeedMultiplier` der Klasse dämpft die Startgeschwindigkeit
 *     (scout/brawler: 0,642),
 *   - der Abschuss beginnt auf Kopfhöhe und fällt damit ~10 px tiefer.
 *
 * Gemessen (Karte `open`, volle Kraft, bester Winkel):
 *
 *   Plasma-Blaster (Fernkampf)  maxRange 850  ->  tatsächlich 317 px (Faktor 0,37)
 *   Baseballschläger (Wurf)     maxRange 110  ->  tatsächlich  30 px (Faktor 0,28)
 *
 * Der Faktor ~0,37 gilt für ALLE Waffen, nicht nur für Würfe — er ist eine
 * Eigenschaft der Simulation, nicht der Wurf-Ableitung. `maxRange` beschreibt
 * damit die Reichweite bei neutralem Profil (die Obergrenze), nicht die im
 * Spiel erreichbare. Das ist als **Bekannte Grenze** in MASTERDOTO.md
 * festgehalten; die Zahl hier stillschweigend zu korrigieren wäre eine
 * Balance-Änderung an allen 150 Waffen.
 *
 * @param {object} weapon - Roheintrag mit `category`, `knockback`, `damage`
 * @returns {{projectileSpeed: number, gravityScale: number, bounces: number}}
 *   Werte, die den Wurf beschreiben. `bounces: 1` — eine geworfene Klinge
 *   springt einmal ab, öfter wäre sie ein Ball.
 */
export function meleeThrowFor(weapon) {
  /*
   * Die Wurfgeschwindigkeit kommt aus dem KNOCKBACK, nicht aus einem neuen
   * erfundenen Wert: `knockback` ist der einzige vorhandene Ausdruck dafür, wie
   * viel WUCHT in der Waffe steckt (30 bis 82 in den Daten). Eine schwere Waffe
   * wird langsamer geworfen — deshalb ist der Wurf DECKEND, nicht steigernd.
   *
   * 56 ist die Mitte des tatsächlichen Knockback-Bereichs (30..82), sie
   * bildet also den Normalfall ab, ohne einen Wert zu erfinden: Der Faktor ist 1
   * für eine durchschnittliche Waffe.
   */
  const KB_MITTE = 56;
  const KB_SPANNE = 26; // halbe Breite des Bereichs (56-30 = 26, 82-56 = 26)
  const wucht = Number.isFinite(weapon?.knockback) ? weapon.knockback : KB_MITTE;
  const faktor = 1 - ((wucht - KB_MITTE) / KB_SPANNE) * 0.2;

  return {
    // 34 von 70: deutlich langsamer als ein Geschoss — es ist eine Wurfwaffe.
    projectileSpeed: Number((34 * Math.min(1.2, Math.max(0.8, faktor))).toFixed(4)),
    // Etwas stärkere Krümmung: Handwaffen werden flacher geworfen als ein
    // Mörser, aber sie sollen sichtbar fallen — sonst wirkt es wie ein Schuss.
    gravityScale: 1.15,
    bounces: 1,
  };
}

/**
 * Ist dieser Eintrag eine Nahkampfwaffe ohne Wirkung?
 *
 * Die Bedingung ist bewusst ENG: `category: 'melee'` UND kein Projektil UND
 * keine Explosion. Ein melee-Eintrag, der später einen eigenen
 * `projectileSpeed` bekommt, wird NICHT überschrieben — die Daten haben dann
 * Vorrang vor der Ableitung.
 */
export function brauchtWurf(weapon) {
  return weapon?.category === 'melee'
    && !(Number.isFinite(weapon.projectileSpeed) && weapon.projectileSpeed > 0)
    && !(Number.isFinite(weapon.blastRadius) && weapon.blastRadius > 0);
}

/**
 * Windfaktor je Waffe (AERO, Waffenfassung 14).
 *
 * Der Wind wirkt als Beschleunigung; der Faktor bestimmt, wie stark eine Waffe
 * ihm folgt. Richtwerte aus `MASTERDOTO.md` Block 2:
 *
 *   Raketen/Artillerie 1,6–2,2 · Brand-/Flüssigkeitswaffen 1,3–1,8 ·
 *   Standardgeschosse 1,0 · Granaten/Bomben 0,5–0,8 · schwere Würfe 0,3–0,6 ·
 *   Klingen/Äxte 0,2–0,5 · Hitscan/Strahlen 0
 *
 * Eine AUSDRÜCKLICHE 0 heißt „windfrei" (Konvention seit `config.wind` 2:
 * `undefined` = 1, `0` = kein Wind, siehe `integrateStep`). Sie steht bei allen
 * Hitscan-/Strahlwaffen und beim Wasserwerfer im Katalog. Die Fassungen 1 bis 13
 * lesen das Feld nicht (`getWaffe` blendet es dort aus).
 *
 * Reine Daten, kein Zufall, keine Uhr.
 */
export const WINDFAKTOR_JE_WAFFE = Object.freeze({
  pa_063: 0, // Wasserwerfer: Wasser ist windstill (AERO)
  pa_075: 2.5, // Tornado: die Windwaffe
  pa_086: 2.5, // Windkrieger
});

/** Windfaktor einer Waffe: fester Wert je Kennung, sonst aus Kategorie/Art abgeleitet. */
export function windFactorFor(weapon) {
  const fest = WINDFAKTOR_JE_WAFFE[weapon.id];
  const wert = fest !== undefined ? fest : (() => {
    if (weapon.delivery !== 'projectile') return 0; // Strahlen/Hitscan: windfrei
    if (weapon.category === 'melee') return 0.4; // Klingen und Äxte
    if (weapon.fuseTime > 0) return 0.6; // Granaten und Bomben
    if (weapon.damageType === 'fire' || weapon.damageType === 'nature') return 1.6; // Brand/Flüssigkeit
    if (weapon.damageType === 'explosive') return 1.8; // Raketen/Artillerie (Granaten sind oben schon 0,6)
    if (['energy', 'ice', 'electric', 'astral', 'void', 'dragon', 'holy'].includes(weapon.damageType)) return 1.2;
    return 1;
  })();
  return Number(Math.max(0, Math.min(2.5, wert)).toFixed(2));
}

/** Geschwindigkeitsfaktor aus den Quelldaten (1 = Normaltempo). */
export function speedFactorFor(weapon) {
  const roh = weapon.projectileSpeed;
  if (!Number.isFinite(roh) || roh <= 0) return 1;
  /*
   * Die Untergrenze hängt von der ART der Waffe ab.
   *
   * Für Geschosse gilt 0,6: Ein Ausreißer in den Quelldaten darf die Bahn nicht
   * unspielbar machen, und ein langsameres Geschoss als 0,6 wäre kaum noch
   * steuerbar.
   *
   * Für WÜRFE gilt 0,3: Eine geworfene Waffe ist absichtlich deutlich langsamer
   * (Wurfgeschwindigkeit 27–41 gegen 70 bei Geschossen). Mit der 0,6-Grenze
   * wurden ALLE Würfe auf denselben Faktor geklemmt — gemessen ergaben der
   * Baseballschläger (27,2) und die Schaufel (40,8) identische Werte, und die
   * Differenzierung über `knockback` ging verloren.
   *
   * Die Grenze wird NICHT global gesenkt: Das würde die Bahnkurven aller
   * Geschosse verändern — eine Balance-Änderung an 129 Waffen, um 21 zu retten.
   * Belegt mit `tests/melee-throw.test.js`.
   */
  const untergrenze = weapon.category === 'melee' ? 0.3 : 0.6;
  return Number(Math.min(1.6, Math.max(untergrenze, roh / REFERENCE_PROJECTILE_SPEED)).toFixed(4));
}

/*
 * Die vier Referenzwerte kommen aus dem Import oben
 * (`SIM_POWER`, `SIM_POWER_TO_SPEED`, `SIM_GRAVITY`, `SIM_DRAG`).
 * Hier standen sie als eigene Literale — siehe die Begruendung am Import.
 */

/**
 * Reichweite eines Projektils durch Simulation der Flugbahn.
 *
 * Warum simulieren statt formeln: Mit Luftwiderstand (0.995 je Tick) gibt es
 * keine geschlossene Lösung, und die tatsächliche Bahn hängt von Geschwindigkeit,
 * Gravitation und Widerstand zusammen ab. Die Simulation ist deterministisch und
 * liefert genau die Strecke, die der Motor später auch fliegt.
 *
 * Gemessen wird der weiteste Abschuss (45°) auf ebener Fläche, Rückkehrhöhe =
 * Starthöhe.
 *
 * @returns {number} Reichweite in Pixeln
 */
export function simulateProjectileReach(weapon) {
  const v0 = SIM_POWER * SIM_POWER_TO_SPEED * speedFactorFor(weapon);
  const gravity = SIM_GRAVITY * (weapon.gravityScale || 1);
  const winkel = Math.PI / 4;

  let x = 0;
  let y = 0;
  let vx = Math.cos(winkel) * v0;
  let vy = -Math.sin(winkel) * v0;

  let weiteste = 0;
  // 1500 Schritte = 25 s Flugzeit: deutlich mehr als jede reale Bahn.
  for (let schritt = 0; schritt < 1500; schritt++) {
    vy += gravity;
    vx *= SIM_DRAG;
    vy *= SIM_DRAG;
    x += vx;
    y += vy;
    if (y >= 0 && vy > 0) {
      // Zurück auf Starthöhe: die horizontale Strecke ist die Reichweite.
      weiteste = Math.max(weiteste, x);
      break;
    }
    weiteste = Math.max(weiteste, x);
  }
  return weiteste;
}

/**
 * Basisreichweite von Soforttreffern je Kategorie.
 *
 * Ein Hitscan hat keine Flugzeit — seine Reichweite ist eine
 * Designentscheidung, keine Physik. Die Werte spiegeln die Rolle: ein
 * Nahkampfangriff reicht eine Figur weit, ein schweres Geschütz über die halbe
 * Karte.
 */
export const HITSCAN_RANGE_BY_CATEGORY = Object.freeze({
  melee: 130,
  ranged: 520,
  heavy_ranged: 820,
  elemental: 560,
  magic: 520,
  tech: 600,
  utility: 420,
  ultimate: 900,
});

/**
 * Untere Grenze der Reichweite.
 *
 * Sie ist keine Physik, sondern eine Spielbarkeitsgrenze: Ein Wurf, der
 * rechnerisch 82 px weit fliegt, bekäme 110 — darunter träfe man nie etwas.
 * Deshalb exportiert, damit Tests den Fall von einer echten Abweichung
 * unterscheiden können (siehe `tests/range-cooldown.test.js`).
 */
export const MIN_RANGE = 110;
const MAX_RANGE = 1400;

/**
 * Reichweite einer Waffe.
 *
 * Projektile: aus der simulierten Flugbahn, mit 12 % Sicherheitszuschlag, damit
 * ein Geschoss nicht mitten im Flug verschwindet (die Lebensdauer leitet sich
 * daraus ab).
 * Hitscan: Kategoriebasis, skaliert mit dem Schaden — eine 110-Schaden-Waffe
 * reicht weiter als eine mit 20.
 */
export function deriveMaxRange(weapon) {
  let reichweite;

  if (weapon.delivery === 'projectile') {
    reichweite = simulateProjectileReach(weapon) * 1.12;
  } else {
    const basis = HITSCAN_RANGE_BY_CATEGORY[weapon.category] ?? 520;
    // Schaden als Maß für die Rolle (0.6 bis 2.0).
    const kraft = Math.min(2, Math.max(0.6, weapon.damage / 45));
    reichweite = basis * kraft;
  }

  return Math.round(Math.min(MAX_RANGE, Math.max(MIN_RANGE, reichweite)));
}

/**
 * Nachladezeit in ZÜGEN (nicht Millisekunden — damit ist sie deterministisch und
 * unabhängig von der Zugzeit, wie die Wirkungsdauern).
 *
 * Bemessungsgrundlage ist die "Last" der Waffe: Schaden, Flächenwirkung und ein
 * knapper Munitionsvorrat. Ein schweres Geschütz braucht eine Pause, eine
 * Maschinenpistole nicht.
 *
 * Warum in Zügen und nicht in Sekunden: Der Zug ist die Zeiteinheit des Spiels.
 * Eine Pause von 1,4 Sekunden hinge an der konfigurierten Zugdauer; "eine Runde
 * aussetzen" ist für den Spieler nachvollziehbar und in Replays stabil.
 */
export function deriveCooldown(weapon) {
  const last = weapon.damage * (1 + weapon.blastRadius / 60)
    + (weapon.maxAmmo <= 3 ? 20 : 0);

  if (last < 40) return 0;
  if (last < 75) return 1;
  if (last < 120) return 2;
  return 3;
}

const windFaktorMerker = {};

const weapons = raw.weapons.map(entry => {
  const stats = entry.stats ?? {};
  const balance = entry.balance ?? {};
  const category = entry.category ?? 'projectile';

  const projectileSpeed = pickPositive(stats, 'projectile_speed', 'projectileSpeed');
  const blastRadius = pickPositive(stats, 'blast_radius', 'blastRadius');
  const terrainDamage = pickPositive(stats, 'terrain_damage', 'terrainDamage');
  const { damage, damageSource } = resolveDamage(stats);

  // ENG-10: `rarity` ist die Raritaet der Designdatei (common/uncommon/rare); die frueher daneben
  // gefuehrte Kopie `sourceRarity` war bei allen 150 Waffen identisch und ist gestrichen.
  const rarity = balance.rarity ?? 'common';

  const weapon = {
    id: entry.id,
    index: toNumber(entry.index),
    displayName: normalizeDisplayName(entry.displayName ?? entry.internalName ?? entry.id, entry.id),
    /** Ein Satz ohne Zahlen: was die Waffe tut (Tooltip im Waffenmenü); abgeleitet aus den Daten, siehe docs/audit-waffen-2026-10-28.md. */
    description: String(entry.description ?? '').trim(),
    internalName: entry.internalName ?? entry.id,
    category,
    /** Gruppe der Waffenauswahl (vier Gruppen, siehe WEAPON_SUBCATEGORIES). */
    subcategory: subcategoryFor(category),
    /** Selbst-/Hilfsmittel statt Waffe (siehe GADGET_IDS): nur Anzeige und Ordnung, die Kategorie bleibt. */
    gadget: GADGET_IDS.includes(entry.id),
    icon: entry.icon?.file ?? null,
    /** Rarität aus den Quelldaten (nur common/uncommon/rare); die Stufe der Stärke ist `powerTier`. */
    rarity,
    maxAmmo: Math.max(0, toNumber(balance.maxAmmo) || 1),
    /**
     * Nachladezeit in Zügen, hergeleitet aus der Last der Waffe.
     * Die Quelldatei führt `cooldown`, aber konstant 0 — siehe deriveCooldown().
     * Das Feld bleibt als Herkunftsnachweis erhalten.
     */
    cooldownSource: toNumber(balance.cooldown),
    requiresLineOfSight: Boolean(balance.requiresLineOfSight),
    damage,
    /** Herkunft des Schadenswerts: echte Designdaten oder Ersatzwert. */
    damageSource,
    blastRadius,
    knockback: pickPositive(stats, 'knockback'),
    projectileSpeed,
    // Normalisiert aus der 0-100-Skala der Quelle, NICHT als Multiplikator.
    gravityScale: gravityScaleFor(stats),
    bounces: pickPositive(stats, 'bounces'),
    fuseTime: pickPositive(stats, 'fuse_time', 'fuseTime'),
    terrainDamage,
    homing: pickPositive(stats, 'homing'),
    piercing: pickPositive(stats, 'piercing'),
    // `aoe` ist in der Quelle konstant false — Flaechenwirkung ergibt sich aus dem Radius.
    aoe: toNumber(stats.aoe) > 0 || blastRadius > 0,
    // Schadensart: erst NACH der Identitätszuweisung bestimmt, weil sie aus dem
    // endgültigen Anzeigenamen abgeleitet wird (siehe deriveDamageType()).
    damageType: null,
    elemental: {
      fire: pickPositive(stats, 'fire_damage', 'fireDamage'),
      ice: pickPositive(stats, 'ice_damage', 'iceDamage'),
      poison: pickPositive(stats, 'poison_damage', 'poisonDamage'),
    },
    special: pickString(stats, 'special') ?? entry.mechanic?.specialEffect ?? null,
    /**
     * Anflugart. Bestimmt, von wo der Angriff kommt:
     *  - `self`  : vom Schützen (Normalfall)
     *  - `sky`   : von oben auf den Zielpunkt (Luftangriff, Mörser)
     *  - `flank` : von der Seite in Zielrichtung (schwere Artillerie)
     *
     * Nötig, weil ein „Luftangriff", der wie ein Gewehrschuss aus der Hand des
     * Schützen kommt, dem Namen widerspricht. Die Zielrichtung bleibt die
     * normale Zielung — die Anflugart bestimmt nur, woher das Geschoss kommt.
     */
    strikeStyle: 'self',
    targeting: entry.mechanic?.targeting ?? null,
    /*
     * Absicht des Zünders, aus der Designdatei — NICHT erschlossen:
     *   `timed`  : die Ladung bleibt liegen und zündet nach Ablauf (Granate).
     *   `impact` : die Ladung wirkt beim Aufprall (Zünder = 0).
     *   `null`   : ältere Designdatei ohne Angabe — es gilt die alte Ableitung.
     */
    fuseIntent: entry.mechanic?.fuseIntent ?? null,
    // Abgeleitete Feuerart: Hitscan ohne Flugzeit, Projektil mit Flugzeit.
    // Muss VOR maxRange stehen: die Reichweite hängt von der Feuerart ab.
    //
    // FUND (belegt): Hier stand `isMelee || projectileSpeed <= 0 ? 'hitscan'`.
    // Die Nahkampfwaffen wurden damit als HITSCAN eingestuft — sie hatten eine
    // `maxRange`, aber keinen Flug und keine Wirkung am Ziel. Zusammen mit
    // `projectileSpeed: 0` und `blastRadius: 0` machte das 21 Waffen komplett
    // wirkungslos (`npm run balance`: „Ohne jede Wirkung: 59").
    //
    // `isMelee` ist deshalb ENTFERNT: Eine Nahkampfwaffe ist eine Wurfwaffe und
    // fliegt (siehe `meleeThrowFor()` weiter unten, das `delivery` mitzieht).
    // Ein Hitscan bleibt, wer keinen Flugweg hat UND kein Nahkampf ist.
    delivery: projectileSpeed <= 0 ? 'hitscan' : 'projectile',
  };

  // Eigene Identität: Die acht Waffen der vier Dubletten-Paare bekommen
  // unterschiedliche Werte, damit sie sich wirklich unterscheiden. Das geschieht
  // VOR allen Ableitungen, weil Reichweite, Geschwindigkeit und Nachladezeit
  // daraus folgen.
  //
  // FUND (belegt, gemessen 2026-09-27): `overrides` wurde als GANZES auf die
  // Waffe kopiert. Damit landete `cooldownTurns` — ein STEUERFELD dieser
  // Overrides-Tabelle — als zweites Feld neben `cooldown` im Katalog, bei vier
  // Waffen, zwei davon mit dem Wert 2. Ein Leser dafuer existierte nicht: Ein
  // Schattenfeld mit demselben Inhalt wie `cooldown` ist die schlimmere
  // Doppelung als zwei Namen fuer eine Sache, weil beide auseinanderlaufen
  // koennen, ohne dass es auffaellt. Die Kopie schleust das Steuerfeld jetzt
  // nicht mehr mit; `cooldown` bleibt die eine Aussage.
  const identity = identityFor(entry.id);
  if (identity) {
    const overrides = { ...identity.overrides };
    delete overrides.cooldownTurns;
    Object.assign(weapon, overrides);
    weapon.concept = identity.concept;
    // Ein eigener Schadenswert ist kein Ersatzwert mehr.
    if (identity.overrides.damage !== undefined) {
      // 0 ist kein Schadenswert, sondern „richtet keinen Schaden an".
      weapon.damageSource = identity.overrides.damage > 0 ? 'source' : 'none';
    }
    weapon.displayName = identity.displayName;
  }

  // Balance-Korrekturen (Katalogfassung 2): überschreiben den Schaden VOR den Ableitungen.
  const korrektur = BALANCE_KORREKTUREN[entry.id];
  if (korrektur) Object.assign(weapon, korrektur);
  // Katalogfassung 3: weitere Korrekturen, ebenfalls VOR den Ableitungen.
  const korrektur3 = BALANCE_KORREKTUREN_3[entry.id];
  if (korrektur3) Object.assign(weapon, korrektur3);
  // Katalogfassung 4: weitere Korrekturen, ebenfalls VOR den Ableitungen.
  const korrektur4 = BALANCE_KORREKTUREN_4[entry.id];
  if (korrektur4) Object.assign(weapon, korrektur4);

  // Anflugart aus dem Wirkungsnamen ableiten.
  if (STRIKE_FROM_SKY.has(weapon.special)) weapon.strikeStyle = 'sky';
  else if (STRIKE_FROM_FLANK.has(weapon.special)) weapon.strikeStyle = 'flank';

  /*
   * SCHADENSART: aus der Designdatei oder aus dem Anzeigenamen abgeleitet.
   *
   * FUND (belegt, gemessen 2026-09-25): 26 der 150 Waffen tragen kein
   * `damage_type`. Der Generator füllte dafür pauschal "physical" — ein
   * Raketenwerfer hatte damit dieselbe Schadensart wie ein Baseballschläger.
   * Die Ableitung steht NACH der Identitätszuweisung, weil sie aus dem
   * endgültigen Anzeigenamen gebildet wird.
   */
  {
    const abgeleitet = deriveDamageType(stats, weapon.displayName);
    weapon.damageType = abgeleitet.damageType;
    weapon.damageTypeSource = abgeleitet.damageTypeSource;
  }

  /*
   * SICHTLINIE: Designdatei ODER direkte Feuerart.
   *
   * FUND (belegt, gemessen 2026-09-25): `requiresLineOfSight` stand in der
   * Quelldatei für ALLE 150 Waffen auf false — eine Zusage ohne Wirkung, die
   * der Motor nirgends las. Die Ableitung aus dem Wirkungsnamen setzt das
   * Merkmal dort, wo es mechanisch stimmt (Präzision, Strahl, Plasma, Pfeil,
   * Blitz), und lässt es bei Mörsern und Granaten bewusst aus, die über
   * Deckung hinweg schießen. Ein Wert aus der Designdatei bleibt gültig;
   * die Herkunft wird festgehalten.
   */
  if (!weapon.requiresLineOfSight) {
    weapon.requiresLineOfSight = needsLineOfSight(weapon);
  }
  weapon.requiresLineOfSightSource = weapon.requiresLineOfSight
    ? (balance.requiresLineOfSight ? 'source' : 'derived')
    : 'none';

  /*
   * Zünder: Die Designdatei hält die ABSICHT fest (`mechanic.fuseIntent`).
   *
   * FUND (belegt, gemessen 2026-09-19): Vorher wurde die Zündabsicht aus dem
   * Wirkungsnamen und dem Anzeigenamen ERschlossen (`hasFuse`). Das traf zwar
   * die Granaten, machte aber jede Einschlagwaffe zur Liegezeit-Waffe: Bei
   * ALLEN 18 Zünder-Waffen war der Zünder länger als die Flugzeit
   * (`npm run check:fuses`), „Meteoritenbrocken" etwa 6×. Der „Explosive
   * Energieball" war dadurch nach der Wurf-Behebung die EINZIGE Waffe, die
   * `npm run balance:sweep` noch als „ohne Wirkung" meldete.
   *
   * `impact` setzt den Zünder auf 0 — die Waffe wirkt beim Aufprall. `timed`
   * lässt die aus der Wucht abgeleitete Dauer stehen. Fehlt die Angabe (ältere
   * Designdatei), gilt die alte Ableitung unverändert.
   */
  if (weapon.fuseIntent === 'impact') {
    weapon.fuseTime = 0;
  } else if (!identity || identity.overrides.fuseTime === undefined) {
    weapon.fuseTime = deriveFuseTime(weapon);
  }

  // Wirkungsstärke für Verschiebungen (Sprung, Teleport). Ohne eigene Angabe
  // gilt der Standard aus dem Wirkungssystem.
  weapon.effectMagnitude = weapon.effectMagnitude ?? null;

  // Waffen ohne Designwert bekommen einen aus der Kategorie abgeleiteten
  // Schaden. Das geschieht VOR den Ableitungen, weil Reichweite und Nachladezeit
  // vom Schaden abhängen.
  if (weapon.damageSource === 'placeholder') {
    weapon.damage = derivePlaceholderDamage(weapon);
    weapon.damageSource = 'derived';
  }

  /*
   * Nahkampfwaffen ohne Wirkung werden flugfähig — als WURF.
   *
   * FUND (belegt, `npm run balance`): 21 Waffen der Kategorie `melee` haben
   * Schadenswerte (20–52), aber `projectileSpeed: 0` UND `blastRadius: 0`. Der
   * Motor kennt keine Nahkampfmechanik: Die Waffe ist ausrüstbar und abfeuerbar,
   * aber es geschieht nichts. Siehe `meleeThrowFor()`.
   *
   * Die Reihenfolge ist WESENTLICH: Der Wurf muss VOR `speedFactorFor` stehen,
   * weil der Faktor aus `projectileSpeed` gebildet wird. Stand er danach,
   * bekam die Waffe `speedFactor: 1` (Normaltempo, weil `projectileSpeed` noch
   * 0 war) und flog mit 70 statt mit 27 — gemessen: der Baseballschläger galt
   * als 850 px weit statt als 110. Ein Test hält das fest
   * (`tests/melee-throw.test.js`, „Wurf vor dem Geschwindigkeitsfaktor").
   *
   * Und VOR `deriveMaxRange`, damit die Reichweite den tatsächlichen Wurf
   * beschreibt und nicht eine Bahn, die es nicht gibt.
   */
  if (brauchtWurf(weapon)) {
    Object.assign(weapon, meleeThrowFor(weapon));
    /*
     * Der Zustellweg muss mitziehen: Ohne das bliebe die Waffe als `instant`
     * oder `support` eingestuft, obwohl sie jetzt fliegt — und der Motor würde
     * sie weiterhin nicht als Projektil behandeln.
     */
    weapon.delivery = 'projectile';
  }

  // Katalogfassung 4: eigene Flugbahn je Wurf-/Schusswaffe, NACH der Wurfableitung der Nahkämpfer.
  if (FLUGPROFILE_4[entry.id]) Object.assign(weapon, FLUGPROFILE_4[entry.id]);

  /*
   * ZIELSUCHE BRAUCHT FLUG (`homing` ⇒ Projektil).
   *
   * FUND (belegt, 2026-09-20): Das „Fliegende Superschaf" (pa_133) hat in der
   * Designdatei `homing: 70` — und `projectileSpeed: 0`. Daraus wurde
   * `delivery: 'hitscan'`, und ein Hitscan hat keinen Flugweg: Die Zielsuche
   * konnte nie wirken. Ein zielsuchendes Geschoss, das nicht fliegt, ist ein
   * Widerspruch in den Daten.
   *
   * Die Regel lautet deshalb: Wer zielt, fliegt. Fehlt die Geschwindigkeit, wird
   * sie gesetzt — 40 liegt im unteren Drittel der Geschossgeschwindigkeiten
   * (27–100) und lässt der Wendigkeit sichtbar Zeit, ohne die Waffe zu einem
   * Laser zu machen. Das geschieht VOR `speedFactor` und `maxRange`, damit
   * Reichweite und Bahn den Flug beschreiben, den es jetzt gibt.
   */
  if (weapon.homing > 0 && weapon.delivery !== 'projectile') {
    weapon.delivery = 'projectile';
    if (!(Number.isFinite(weapon.projectileSpeed) && weapon.projectileSpeed > 0)) {
      weapon.projectileSpeed = 40;
    }
  }

  /*
   * AERO/Waffenfassung 14: Windfaktor je Waffe. MUSS nach der Wurf-Ableitung
   * (`fuseTime`, `category`, `delivery`) und nach `damageType` stehen — die
   * Ableitung liest alle drei. Das Feld steht NICHT am Katalogeintrag, sondern
   * als Fassungsschicht in `WINDFAKTOR_JE_WAFFE` (unten erzeugt): Alte Fassungen
   * bleiben dadurch dieselben Objekte (Prüfsummen und Identität in
   * `tests/langsam/waffen-fassung.test.js`).
   */
  windFaktorMerker[entry.id] = windFactorFor(weapon);

  // Geschwindigkeit aus den Quelldaten wird jetzt tatsächlich wirksam. Steht
  // NACH der Wurf-Ableitung, damit auch der Wurf seinen Faktor bekommt.
  weapon.speedFactor = speedFactorFor(weapon);

  // Reichweite: physikalisch hergeleitet, nicht der Konstantwert 600 für alle.
  weapon.maxRange = deriveMaxRange(weapon);
  /*
   * `aoe` ist KEIN eigenes Feld, sondern die Aussage „wirkt flächig" — und die
   * trifft genau dann zu, wenn ein Radius da ist.
   *
   * FUND (belegt, 2026-09-20): `aoe` wurde dort gesetzt, wo das Literal gebaut
   * wird — VOR den Identitäts-Overrides. Die Overrides heben bei zwei Waffen
   * (pa_037 Raketenwerfer, pa_041 Minirakete) den Radius von 0 auf 46 bzw. 16;
   * `aoe` blieb dabei auf `false` stehen und widersprach dem eigenen Radius. Eine
   * zweite Quelle für dieselbe Aussage läuft immer auseinander — deshalb gibt es
   * sie nicht mehr. `npm run check:effects` hält die Gleichheit fest.
   */
  weapon.aoe = weapon.blastRadius > 0;

  // Nachladezeit in Zügen. Eine eigene Vorgabe hat Vorrang: manche Waffen
  // brauchen eine Pause, die sich nicht aus Schaden und Radius ergibt
  // (Gleitschirm, Dimensionsriss).
  weapon.cooldown = identity?.overrides.cooldownTurns ?? deriveCooldown(weapon);
  if (FESTE_ABLEITUNGEN_3[entry.id]) Object.assign(weapon, FESTE_ABLEITUNGEN_3[entry.id]);

  // Abgeleitete Einstufung: erweitert die Quelle um epic/legendary, ohne Werte
  // zu erfinden — reine Funktion der oben gemappten Statistiken.
  // Auslese-Angleichung (nach allen Ableitungen, vor dem Leistungswert): siehe `AUSLESE_KORREKTUREN`.
  if (KATALOG_F5_SCHADEN[entry.id] !== undefined) weapon.damage = KATALOG_F5_SCHADEN[entry.id];
  const auslese = AUSLESE_KORREKTUREN[entry.id];
  if (auslese) {
    const { elemental, ...felder } = auslese;
    Object.assign(weapon, felder);
    if (elemental) weapon.elemental = { ...weapon.elemental, ...elemental };
    if (felder.damage === 0) weapon.damageSource = 'none';
  }

  weapon.powerScore = computePowerScore(weapon);
  weapon.powerTier = tierForScore(weapon.powerScore);
  weapon.iconPath = iconPathFor(weapon.icon);
  return weapon;
});

// Konsistenzpruefung: Der Katalog darf nicht still leer sein.
const projectileCount = weapons.filter(weapon => weapon.delivery === 'projectile').length;
const damagingCount = weapons.filter(weapon => weapon.damage > 0).length;
const areaCount = weapons.filter(weapon => weapon.blastRadius > 0).length;
if (damagingCount === 0) {
  throw new Error('Waffenkatalog ohne Schaden — Quelldatei oder Feldmapping pruefen');
}
if (areaCount === 0) {
  throw new Error('Waffenkatalog ohne Flaechenwirkung — Feldmapping fuer blast_radius pruefen');
}

const body = JSON.stringify(weapons, null, 2);
const indented = body.split('\n').map((line, i) => (i === 0 ? line : `  ${line}`)).join('\n');

/** Windfaktor je Waffe (Waffenfassung 14, AERO) — eigene Fassungsschicht, s. o. */
const windFaktoren = Object.fromEntries(weapons.map(weapon => [weapon.id, windFaktorMerker[weapon.id]]));

/*
 * ═══════════════════════════════════════════════════════════════════════════
 * AB HIER BEGINNT EIN TEMPLATE-LITERAL — der Text des erzeugten Katalogs.
 *
 * FUND (belegt, beim Einbau der Raritaets-Gewichte): Alles bis zum schliessenden
 * Backtick bei Zeile ~1217 ist STRINGINHALT, kein Code. Wer hier editiert,
 * aendert die VORLAGE fuer `src/shared/config/weapons.js`.
 *
 * Die Falle: Ein Backtick im Text schliesst das Literal vorzeitig. Der Rest
 * wird dann als Code geparst, und der Parser meldet einen Fehler an einer
 * STELLE, DIE NICHT DIE URSACHE IST — die Fehlermeldung zeigt auf die Zeile,
 * an der er haengenbleibt, nicht auf den Backtick.
 *
 * Genau das ist passiert: Ein Backtick in einem neuen Kommentar machte die
 * Datei unparsbar, und die Suche kostete mehrere Anlaeufe, weil die
 * Fehlermeldung auf eine harmlose Zeile zeigte. Deshalb dieser Hinweis.
 * ═══════════════════════════════════════════════════════════════════════════
 */
const file = `/**
 * AUTO-GENERIERT von scripts/build-weapon-catalog.mjs — nicht manuell editieren.
 * Quelle: project_armageddon_weapons_v1.json (${raw.weapons.length} Waffen).
 *
 * @module weapons
 */

/**
 * Bezugsgeschwindigkeit der Quelldaten (Modalwert). 1.0 bedeutet Normaltempo.
 */
export const REFERENCE_PROJECTILE_SPEED = ${REFERENCE_PROJECTILE_SPEED};

/** Geschwindigkeitsfaktor einer Waffe aus den Quelldaten. */
export ${speedFactorFor.toString().trim()}

/**
 * Laenge des Strahls bzw. Lebensdauer-Basis fuer Projektile, in Pixeln.
 * Projektile: simulierte Flugbahn mit Sicherheitszuschlag.
 * Hitscan: Kategoriebasis, skaliert mit dem Schaden.
 */
export const HITSCAN_RANGE_BY_CATEGORY = Object.freeze(
  ${JSON.stringify(HITSCAN_RANGE_BY_CATEGORY)}
);

export const WEAPON_CATALOG_VERSION = ${JSON.stringify(raw.version ?? '1.0.0')};

/**
 * Windfaktor je Waffe (Waffenfassung 14, AERO): 0 bis 2,5. Eine ausdrückliche 0
 * heißt windfrei (Hitscan/Strahlen, Wasserwerfer). Eigene Fassungsschicht wie
 * WAFFEN_F5_WERTE: Die Einträge in WEAPONS bleiben unverändert, damit alte
 * Fassungen bitgleich und dieselben Objekte bleiben.
 */
export const WINDFAKTOR_JE_WAFFE = Object.freeze(${JSON.stringify(windFaktoren)});

export const WEAPONS = Object.freeze(
  ${indented}.map(Object.freeze)
);

/*
 * Ohne Prototyp (Audit 2026-10-29): Auf einem gewöhnlichen Objekt lieferte WEAPONS_BY_ID['constructor']
 * die Funktion Object — vom Client gesendete Kennungen wie "constructor" oder "toString" galten
 * als bekannte Waffen. So gibt es für Kennungen, die keine Waffen sind, ausnahmslos undefined.
 */
export const WEAPONS_BY_ID = Object.freeze(
  Object.assign(Object.create(null), Object.fromEntries(WEAPONS.map(weapon => [weapon.id, weapon])))
);

export const WEAPON_RARITIES = Object.freeze(['common', 'uncommon', 'rare', 'epic', 'legendary']);

/**
 * Die vier Gruppen der Waffenauswahl. Reihenfolge ist die Anzeigereihenfolge.
 * Jede Kategorie der Quelldatei gehört zu höchstens einer Gruppe.
 */
/**
 * Waffen mit eigener Identität: die vier früheren Dubletten-Paare.
 * Je Eintrag ein Anzeigename, das Konzept und der Grund für die Abgrenzung.
 */
export const WEAPON_IDENTITIES = Object.freeze(
  ${JSON.stringify(WEAPON_IDENTITIES, null, 2).split('\n').join('\n  ')}
);

/** Identität einer Waffe (oder null). */
export function identityFor(weaponId) {
  return WEAPON_IDENTITIES[weaponId] ?? null;
}

/** Anflugarten: von oben bzw. von der Seite. */
export const STRIKE_FROM_SKY = Object.freeze(${JSON.stringify([...STRIKE_FROM_SKY])});
export const STRIKE_FROM_FLANK = Object.freeze(${JSON.stringify([...STRIKE_FROM_FLANK])});

/**
 * Anflugart einer Waffe ('self' | 'sky' | 'flank').
 * Ein Luftangriff kommt von oben auf den Zielpunkt, schwere Artillerie von der
 * Seite — nicht aus der Hand des Schützen.
 */
export function strikeStyleFor(weapon) {
  if (STRIKE_FROM_SKY.includes(weapon.special)) return 'sky';
  if (STRIKE_FROM_FLANK.includes(weapon.special)) return 'flank';
  return 'self';
}

/** Schadenswert je Kategorie für Waffen ohne Designwert. */
export const DAMAGE_BY_CATEGORY = Object.freeze(${JSON.stringify(DAMAGE_BY_CATEGORY)});

/** Wirkungsnamen, die einen Zünder tragen. */
export const FUSE_SPECIALS = Object.freeze(${JSON.stringify([...FUSE_SPECIALS])});

/**
 * Hat diese Waffe einen Zünder?
 *
 * Die Absicht aus der Designdatei schlägt die Erschließung: 'impact' heißt
 * „kein Zünder" (die Waffe wirkt beim Aufprall), 'timed' heißt „Zünder". Nur
 * ohne Angabe greifen Wirkungsname und Namenshinweis.
 */
export function hasFuse(weapon) {
  if (weapon?.fuseIntent === 'impact') return false;
  if (weapon?.fuseIntent === 'timed') return true;
  if (FUSE_SPECIALS.includes(weapon.special)) return true;
  const name = String(weapon.displayName ?? '').toLowerCase();
  return ['granate', 'bombe', 'mine', 'spreng', 'eimer', 'molotow'].some(h => name.includes(h));
}

export const WEAPON_SUBCATEGORIES = Object.freeze(
  ${JSON.stringify(WEAPON_SUBCATEGORIES)}
);

/**
 * Wirkungen, die eine Waffe auch OHNE Schadenswert spielbar machen.
 * Muss mit dem Wirkungskatalog in src/engine/specials.js uebereinstimmen;
 * ein Test prueft die Deckung.
 */
export const SPECIAL_WITHOUT_DAMAGE = Object.freeze(
  ${JSON.stringify([...SPECIAL_WITHOUT_DAMAGE])}
);

/** Hat diese Waffe eine Wirkung ueber Schaden und Flaeche hinaus? */
export function hasSpecialEffect(weapon) {
  return weapon.damage > 0 || SPECIAL_WITHOUT_DAMAGE.includes(weapon.special);
}

/** Gruppe einer Kategorie (oder null). */
export function subcategoryFor(category) {
  const treffer = WEAPON_SUBCATEGORIES.find(gruppe => gruppe.categories.includes(category));
  return treffer?.id ?? null;
}

/** Beschriftung einer Gruppe. */
export function subcategoryLabel(subcategoryId) {
  return WEAPON_SUBCATEGORIES.find(gruppe => gruppe.id === subcategoryId)?.label ?? subcategoryId;
}

/** Waffen einer Gruppe in Katalogreihenfolge. */
export function getWeaponsBySubcategory(subcategoryId) {
  return WEAPONS.filter(weapon => weapon.subcategory === subcategoryId);
}

/**
 * Absoluter URL zum Waffen-Icon (aufgeloest gegen diese Datei).
 * Der gespeicherte Pfad ist relativ zu src/shared/config/, nicht zum Aufrufer.
 */
export function iconUrlFor(weapon) {
  if (!weapon || !weapon.iconPath) return null;
  return new URL(weapon.iconPath, import.meta.url).href;
}

/**
 * Inventar-Indizes in Anzeigereihenfolge.
 *
 * Die Waffenliste gliedert nach den vier Gruppen; die Zifferntasten müssen
 * dieselbe Reihenfolge treffen wie die angezeigten Nummern. Deshalb gibt es
 * genau EINE Ordnungsfunktion, die Liste und Tastatur gemeinsam nutzen — sonst
 * liefen Anzeige und Eingabe auseinander.
 *
 * Innerhalb einer Gruppe bleibt die Reihenfolge des Inventars erhalten.
 * Die Reservewaffe steht IMMER zuletzt (siehe unten).
 *
 * @param {string[]} weaponIds - Waffen des Inventars in Inventarreihenfolge
 * @returns {number[]} Inventar-Indizes, nach Gruppe sortiert
 */
export function orderInventoryBySubcategory(weaponIds) {
  const rang = weaponId => {
    const kategorie = getWeapon(weaponId)?.category;
    // Gadgets bilden hinter den vier Gruppen eine eigene Gruppe (vor den unbekannten Kategorien).
    if (getWeapon(weaponId)?.gadget) return WEAPON_SUBCATEGORIES.length;
    const stelle = WEAPON_SUBCATEGORIES.findIndex(gruppe => gruppe.categories.includes(kategorie));
    // Unbekannte Kategorien ans Ende, statt sie zu verlieren.
    return stelle < 0 ? WEAPON_SUBCATEGORIES.length + 1 : stelle;
  };

  return weaponIds
    .map((weaponId, index) => ({ weaponId, index }))
    /*
     * Die Reservewaffe steht immer zuletzt — vor jeder Gruppierung.
     *
     * Sie ist die einzige Waffe, die sich nicht abwerfen lässt (siehe
     * PlayerInventory.removeWeapon). Ihre Stellung ergab sich bisher allein aus
     * ihrer Kategorie, und die ist guns: Bei der Klasse heavy stand sie damit
     * auf Anzeigeposition 1 (scout 4, artillery 3). Folge: Der erste
     * Listeneintrag war nicht abwerfbar, und die Zifferntaste 1 wählte sie.
     *
     * PlayerInventory hält dieselbe Regel für die AKTIVE Waffe bereits ein
     * („Als aktive Waffe die erste ABWERFBARE wählen, nicht die Reserve"). Hier
     * gilt sie jetzt auch für die Reihenfolge der Anzeige.
     *
     * Achtung: Dieser Rumpf wird als Quelltext in den Katalog geschrieben und
     * liegt im Generator in einem Template-String. Backticks und Dollar-Klammern
     * sind hier deshalb verboten — sie beenden den String.
     */
    .sort((a, b) => {
      // Ueber das gemeinsame Praedikat, nicht ueber einen zweiten Vergleich:
      // Sortierung und Gruppierung muessen dieselbe Auffassung davon haben,
      // was die Reserve ist.
      const reserveA = isReserveWeapon(a.weaponId) ? 1 : 0;
      const reserveB = isReserveWeapon(b.weaponId) ? 1 : 0;
      return reserveA - reserveB
        || rang(a.weaponId) - rang(b.weaponId)
        || a.index - b.index;
    })
    .map(eintrag => eintrag.index);
}

/**
 * Gruppe einer Waffe in der ANZEIGE.
 *
 * Anders als subcategoryFor (das die acht Kategorien der Quelldatei auf vier
 * Spielweisen abbildet) beruecksichtigt diese Funktion die Sonderstellung der
 * Reservewaffe: Sie bekommt eine eigene Gruppe. Sie ist keine Spielweise, sondern
 * eine Ausnahme — unbegrenzte Munition, nicht abwerfbar —, und sie steht in der
 * Liste zuletzt. Ohne eigene Gruppe fiele sie unter ihre Unterkategorie
 * ("Schusswaffen") und die angezeigten Nummern liefen aus der Reihe: 1, 2, 3, 5,
 * 4, weil die Nummer aus der Sortierung kommt (Reserve zuletzt) und der Platz
 * aus der Gruppierung.
 *
 * Die vier Eintraege in WEAPON_SUBCATEGORIES bleiben unberuehrt: Sie
 * beschreiben weiterhin die Kategorien-Zuordnung des Katalogs, und ein Test
 * haelt fest, dass es genau vier sind. Diese Funktion ergaenzt die Anzeige um
 * eine fuenfte Gruppe, die keine Kategorie ist.
 *
 * Achtung: Dieser Rumpf liegt im Generator in einem Template-String. Backticks
 * und Dollar-Klammern sind hier verboten — sie beenden den String.
 *
 * @param {string} weaponId
 * @returns {string} Gruppen-Kennung fuer die Waffenliste
 */
export function displayGroupFor(weaponId) {
  if (isReserveWeapon(weaponId)) return 'reserve';
  if (getWeapon(weaponId)?.gadget) return 'gadgets';
  return getWeapon(weaponId)?.subcategory ?? 'special';
}

/** Beschriftung einer Anzeigegruppe (auch der Reserve- und der Gadget-Gruppe). */
export function displayGroupLabel(groupId) {
  if (groupId === 'reserve') return 'Reserve (unbegrenzt)';
  if (groupId === 'gadgets') return 'Gadgets';
  return subcategoryLabel(groupId);
}

export function getWeapon(id) {
  return Object.hasOwn(WEAPONS_BY_ID, id) ? WEAPONS_BY_ID[id] : null;
}

export function getWeaponsByCategory(category) {
  return WEAPONS.filter(weapon => weapon.category === category);
}

export function getWeaponsByRarity(rarity) {
  return WEAPONS.filter(weapon => weapon.rarity === rarity);
}

/** Waffe mit unbegrenzter Munition — verhindert Softlocks bei leerem Inventar. */
export const FALLBACK_WEAPON_ID = ${JSON.stringify(
  (weapons.find(w => w.delivery === 'projectile' && w.blastRadius > 0 && w.damage > 0)
    ?? weapons.find(w => w.delivery === 'projectile' && w.damage > 0)
    ?? weapons.find(w => w.damage > 0)
    ?? weapons[0]).id
)};

/**
 * Ist das die Reservewaffe (unbegrenzte Munition, nicht abwerfbar)?
 *
 * EINE Stelle für diese Frage. Sie wird an zwei Orten gebraucht, die
 * zusammengehoeren muessen:
 *  - in der Sortierung der Anzeige (sie steht immer zuletzt), und
 *  - in der Gruppierung der Waffenliste (sie bekommt eine eigene Gruppe).
 *
 * Fund (belegt): Die beiden Orte liefen auseinander. Die Sortierung schob die
 * Reserve ans Ende, die Gruppierung stufte sie weiter nach ihrer Unterkategorie
 * ein ("Schusswaffen") — dadurch standen die angezeigten Nummern nicht mehr in
 * aufsteigender Reihenfolge: 1, 2, 3, 5, 4. Ein Leser sieht die 5 ueber der 4.
 *
 * @param {string} weaponId
 * @returns {boolean}
 */
export function isReserveWeapon(weaponId) {
  return weaponId === FALLBACK_WEAPON_ID;
}

/**
 * Standardlastout: bewusst gemischt, damit ein Match von Beginn an
 * Flaechenwirkung, Direktschaden und eine Hitscan-Option bietet.
 */
export function getDefaultLoadout(count = 4) {
  const chosen = [];
  const push = weapon => {
    if (weapon && !chosen.some(entry => entry.id === weapon.id) && chosen.length < count) {
      chosen.push(weapon);
    }
  };

  const explosives = WEAPONS.filter(w => w.delivery === 'projectile' && w.blastRadius > 0 && w.damage > 0);
  const direct = WEAPONS.filter(w => w.delivery === 'projectile' && w.blastRadius === 0 && w.damage > 0);
  const hitscan = WEAPONS.filter(w => w.delivery === 'hitscan' && w.damage > 0);

  push(explosives[0]);
  push(direct[0]);
  push(hitscan[0]);
  push(explosives[1]);
  for (const weapon of [...explosives, ...direct, ...hitscan]) push(weapon);

  return chosen.map(weapon => weapon.id);
}

/**
 * Waehlt Waffen nach gewichteter Raritaetsstufe.
 *
 * FUND (belegt, Code-Audit): Hier stand ein Default-Parameter
 * "weights = { common: 55, uncommon: 25, rare: 12, epic: 6, legendary: 2 }" —
 * eine ZWEITE Kopie der Gewichte, die in engine/systems/lootSystem.js als
 * RARITY_WEIGHTS gefuehrt werden. Beide waren zum Zeitpunkt des Audits
 * identisch; ein Aufrufer, der den Parameter weglaesst, haette aber die alte
 * Zahl benutzt, waehrend die Konstante geaendert wurde — unbemerkt.
 *
 * Der Default ist deshalb ENTFERNT: Die Gewichte muessen uebergeben werden.
 * Damit gibt es nur eine Quelle, und ein Fehlen faellt sofort auf.
 *
 * ACHTUNG beim Editieren: Dieser Bereich liegt INNERHALB eines Template-
 * Literals (ab Zeile 891). Ein Backtick im Text wuerde es vorzeitig schliessen
 * und die Datei unparsbar machen — das ist beim Einbau dieses Kommentars
 * passiert und hat die Ursache zunaechst verschleiert.
 *
 * @param {object} rng - Zufallsquelle mit next()
 * @param {object} weights - Gewichte je Raritaetsstufe (PFLICHT)
 */
export function pickWeaponForRarity(rng, weights) {
  if (!rng || typeof rng.next !== 'function') {
    throw new TypeError('pickWeaponForRarity benoetigt einen RNG mit next()');
  }
  if (!weights || typeof weights !== 'object' || Object.keys(weights).length === 0) {
    throw new TypeError(
      'pickWeaponForRarity benoetigt Gewichte. Die eine Quelle ist '
      + 'RARITY_WEIGHTS in engine/systems/lootSystem.js — ein Default hier '
      + 'waere eine zweite, still auseinanderlaufende Kopie.',
    );
  }

  // Gewichtet wird nach der ABGELEITETEN Stufe (powerTier, fuenf Stufen), nicht
  // nach der Quell-Raritaet (rarity, drei Stufen). Grund: Die Stufe ist es, die
  // der Spieler als Farbe sieht, und nur sie kennt epic/legendary. Vorher
  // liefen 8 Prozent des Gewichts ins Leere, weil keine Waffe diese Raritaeten
  // trug.
  //
  // Utility-Waffen ohne Schaden sind ausdruecklich enthalten: Sie sind spielbar
  // und wirken (Sprung, Nachschub, Schild), waren aber vorher nie zu bekommen,
  // weil der Filter damage > 0 sie ausschloss.
  const spielbar = weapon => hasSpecialEffect(weapon);
  const gewicht = weapon => weights[weapon.powerTier] ?? weights[weapon.rarity] ?? 0;
  const pool = WEAPONS.filter(weapon => gewicht(weapon) > 0 && spielbar(weapon));
  const total = pool.reduce((sum, weapon) => sum + gewicht(weapon), 0);
  if (total <= 0) return WEAPONS[0];
  let threshold = rng.next() * total;
  for (const weapon of pool) {
    threshold -= gewicht(weapon);
    if (threshold <= 0) return weapon;
  }
  return pool[pool.length - 1];
}
`;

/*
 * Der Schreibvorgang laeuft NUR, wenn diese Datei als Programm aufgerufen wird.
 *
 * Vorher stand er auf der obersten Ebene und lief damit auch bei einem reinen
 * `import` — drei Tests importieren aus dieser Datei nur Helfer und haben den
 * Katalog jedes Mal neu geschrieben. Unkritisch (der Generator ist
 * deterministisch, `git status` blieb sauber), aber ein `import` soll nichts
 * veraendern: In einem schreibgeschuetzten Checkout brach er ab, und der Fehler
 * sah nach einem Testproblem aus.
 *
 * DIE PRUEFUNG IST FAIL-SAFE GEBAUT — und das ist der wichtige Teil:
 *
 *   `import.meta.main` gibt es erst ab Node 22.13. Auf aelteren Versionen waere
 *   es `undefined`. Ein Guard der Form `if (import.meta.main)` wuerde dort NIE
 *   schreiben — `npm run weapons:build` liefe ohne Fehler durch und der Katalog
 *   veraltete STILL. Genau dieses Risiko war der Grund, den Guard nicht
 *   nebenbei einzubauen.
 *
 *   Deshalb wird NUR bei einem ausdruecklichen `false` uebersprungen. Ist der
 *   Wert `undefined` (alte Node-Version), wird geschrieben wie bisher — der
 *   Generator verhaelt sich dann exakt wie vor der Aenderung. Ein vergessener
 *   Katalog ist der schlimmere Fehler, ein ueberfluessiger Schreibvorgang der
 *   harmlosere.
 *
 * Die Alternative ohne `import.meta.main` waere ein Vergleich von
 * `process.argv[1]` mit `fileURLToPath(import.meta.url)`. Sie ist hier NICHT
 * noetig, weil `import.meta.main` vorliegt; der Vergleich waere auf
 * Windows-Pfaden und bei Symlinks fehleranfaelliger.
 */
const alsProgrammAufgerufen = import.meta.main !== false;

if (alsProgrammAufgerufen) {
  mkdirSync(dirname(targetPath), { recursive: true });
  writeFileSync(targetPath, file, 'utf8');
  console.log(`Weapon-Katalog geschrieben: ${targetPath}`);
  console.log(`  Waffen: ${weapons.length} | Projektile: ${projectileCount} | mit Flaechenwirkung: ${areaCount} | mit Schaden: ${damagingCount}`);
} else {
  // Beim Import wird NICHTS geschrieben. Die Meldung bleibt trotzdem: Ein
  // stiller Import waere nicht von einem vergessenen Aufruf zu unterscheiden.
  console.log('Weapon-Katalog nicht geschrieben (Modul importiert, nicht als Programm aufgerufen)');
}
