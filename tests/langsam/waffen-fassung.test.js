/**
 * Tests: Katalogfassung der Waffenwerte (`config.waffen`), Balance-Korrektur
 * vom 2026-10-14, Start-Kit Fassung 4 und die Balance-Werkzeuge.
 *
 * Die zentrale Zusage: Eine Aufzeichnung OHNE `waffen` im Kopf spielt Bit für Bit
 * wie vor der Korrektur. Belegt auf drei Wegen:
 *  1. Katalog + `WAFFEN_ALT_WERTE` = der Katalog von vorher (Prüfsumme, gemessen am
 *     Stand 573a2c6),
 *  2. ein Schuss jeder geänderten Waffe: Zustandshash und Schaden mit `waffen: 1`
 *     gleich den Goldwerten von 573a2c6, mit der Standardfassung anders,
 *  3. Replay-Kopf: Altdatei ohne Feld = Fassung 1, neue Aufzeichnung = Fassung 2.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';

import { MatchController, BASE_HEALTH } from '../../src/engine/match.js';
import { ReplayRecorder, playReplay } from '../../src/engine/replay.js';
import { WEAPONS, WEAPONS_BY_ID } from '../../src/shared/config/weapons.js';
import {
  WAFFEN_ALT, WAFFEN_BALANCE, WAFFEN_KORREKTUR, WAFFEN_FEIN, WAFFEN_FAIR, WAFFEN_ZUENDER, WAFFEN_ZUENDERPLUS, WAFFEN_FEINTUNING, WAFFEN_VORSTRAHL, WAFFEN_SPREIZUNG, WAFFEN_WIND, WAFFEN_TEMPO, WAFFEN_TREFFER, WAFFEN_KLASSE, WAFFEN_NACHSCHUB, WAFFEN_STREU, WAFFEN_FEUERWESEN, WAFFEN_ENTSCHEIDUNG, WAFFEN_F7_WERTE, WAFFEN_F8_WERTE, WAFFEN_STANDARD, WAFFEN_ALT_WERTE, WAFFEN_F2_WERTE, WAFFEN_F3_WERTE, normalisiereWaffen, getWaffe,
} from '../../src/shared/config/waffen-fassung.js';
import {
  KIT_FLAECHE, KIT_SCHARF, KIT_STANDARD, KIT_AUSRUESTUNG, getStartWaffen, normalisiereKit, getStartMunition,
} from '../../src/shared/config/loadouts.js';
import { KISTEN_ALT } from '../../src/shared/config/kisten.js';
import { WIND_ALT } from '../../src/shared/config/wind.js';
import { BALANCE_KORREKTUREN, BALANCE_KORREKTUREN_3, BALANCE_KORREKTUREN_4, FLUGPROFILE_4, FESTE_ABLEITUNGEN_3, tierForScore } from '../../scripts/build-weapon-catalog.mjs';
import { buildEffect, SELF_TARGET_KINDS } from '../../src/engine/specials.js';
import { CLASS_IDS, combatProfile } from '../../src/shared/config/classes.js';
import { KLASSEN_STANDARD } from '../../src/shared/config/klassen-fassung.js';
import { EIN_TREFFER_GRENZE, WAFFEN_F15_WERTE } from '../../src/shared/config/waffen-f15.js';
import {
  messeWaffe, findeAusreisser, klassenGesundheit, ENTFERNUNGEN, STUFEN, ZU_SCHWACH, ZU_STARK,
} from '../../scripts/waffen-balance.mjs';
import { spiele } from '../../scripts/bot-partien.mjs';

// Kit 4 ausdrücklich: Die Goldwerte dieser Datei sind mit dem Start-Kit vor der Startausrüstung (Kit 5, TODO 2.17) gemessen.

/**
 * SHA-256 über den Katalog mit sortierten Schlüsseln (gemessen an 573a2c6).
 *
 * ANZEIGETEXTE GEHÖREN NICHT DAZU (2026-10-28, Namens- und Beschreibungsdurchsicht): `displayName`
 * und `description` stehen nicht in der Summe. Die Summe beweist, dass die SPIELWERTE alter
 * Fassungen bitgleich bleiben; ein Anzeigename ändert keinen Schuss. Die drei Summen sind neu
 * gemessen: Katalog und Fassungs-Tabelle des Stands vor der Umbenennung (6fd0a90), gleiche
 * Projektion; mit der alten Projektion (inklusive `displayName`) ergaben dieselben Daten wieder
 * die bisherigen Werte d80e28df…, 75ba797b… und 63914aee…. Es wurde kein Spielwert angepasst.
 */
const PRUEFSUMME_ALTER_KATALOG = 'ceb60ae649218406c71d9986417cc6f25c04bed8907fd8a1d20c1962836ac30a';

/** SHA-256 des Katalogs in Fassung 2 (gemessen am Stand d2d65aa, vor Fassung 3). */
const PRUEFSUMME_F2 = 'd8b3632fc9c9a9057b6b063c4f8a26afff05e58bd3f5bc440aed357c60725411';

// `gadget` (2026-10-29) ist ebenfalls reine Anzeige (Gruppe im Waffenmenü); kein Motor, keine Beute und kein Kit liest es.
const ANZEIGETEXTE = new Set(['displayName', 'description', 'gadget']);

/*
 * ENG-10: `sourceRarity` ist aus dem Katalog gestrichen; sie war bei allen 150 Waffen gleich `rarity`.
 * Die Prüfsummen wurden MIT diesem Feld gemessen. Für den Vergleich wird es deshalb aus `rarity`
 * zurückgewonnen: Stimmt die Prüfsumme weiter, ist belegt, dass die Streichung nichts anderes bewegt hat.
 */
const mitQuellRaritaet = x => (x && typeof x === 'object' && 'id' in x && 'rarity' in x && !('sourceRarity' in x)
  ? { ...x, sourceRarity: x.rarity } : x);

function stabil(wert) {
  return JSON.stringify(wert, (k, x) => {
    if (ANZEIGETEXTE.has(k)) return undefined;
    const y = mitQuellRaritaet(x);
    return y && typeof y === 'object' && !Array.isArray(y)
      ? Object.fromEntries(Object.entries(y).sort(([a], [b]) => a.localeCompare(b))) : y;
  });
}

/** Gold: ein Schuss jeder geänderten Waffe auf 30 px, gemessen mit dem Stand 573a2c6. */
const GOLD_ALT = {
  pa_001: { verloren: 19.6, hash: '3bcd080b' },
  pa_005: { verloren: 29.4, hash: '9ba26561' },
  pa_006: { verloren: 14, hash: '6eec6834' },
  pa_007: { verloren: 15.4, hash: '713bee6a' },
  pa_009: { verloren: 21, hash: 'ec094e55' },
  pa_039: { verloren: 89.9, hash: 'ba77de3c' },
  pa_040: { verloren: 6.0, hash: '5c0fa056' },
  pa_066: { verloren: 99.7, hash: 'dda4bef8' },
  pa_140: { verloren: 50.4, hash: 'c1d1f3bc' },
};

function schussAufNachbarn(id, extra = {}) {
  const match = new MatchController({
    seed: 31337, teams: 2, playersPerTeam: 1, preset: 'open', turnDurationMs: 1_000_000, kit: KIT_FLAECHE, kisten: KISTEN_ALT, schaden: 1, ...extra,
  });
  match.start();
  const aktiv = match.activePlayerId;
  const ziel = match.getState().entities.find(e => e.entityId !== aktiv);
  const boden = match.surfaceYAt(300);
  match.world.setComponent(aktiv, 'Position', 'x', 300);
  match.world.setComponent(aktiv, 'Position', 'y', boden - 12);
  match.world.setComponent(ziel.entityId, 'Position', 'x', 330);
  match.world.setComponent(ziel.entityId, 'Position', 'y', boden - 12);
  match.world.setComponent(ziel.entityId, 'Health', 'max', 1000);
  match.world.setComponent(ziel.entityId, 'Health', 'current', 1000);
  match.inventory.grantWeapon(aktiv, id);
  match.inventory.selectWeapon(aktiv, id);
  assert.ok(match.fire(aktiv, 0.05, 80, id).ok, id);
  let g = 0;
  while (match.activeProjectileCount > 0 && g < 900) { match.step(); g += 1; }
  for (let i = 0; i < 20; i += 1) match.step();
  match.consumeEvents();
  return {
    verloren: 1000 - match.world.getComponent(ziel.entityId, 'Health', 'current'),
    hash: match.stateHash(),
  };
}

test('Katalog + Altwerte ergibt genau den Katalog von vor der Korrektur (Prüfsumme)', () => {
  const alt = WEAPONS.map(w => getWaffe(w.id, WAFFEN_ALT));
  assert.equal(createHash('sha256').update(stabil(alt)).digest('hex'), PRUEFSUMME_ALTER_KATALOG);
  assert.notEqual(createHash('sha256').update(stabil(WEAPONS)).digest('hex'), PRUEFSUMME_ALTER_KATALOG,
    'der heutige Katalog unterscheidet sich vom alten');
});

test('Fassung 2 bleibt bitgleich: Katalog + Fassung-2-Werte = Katalog von d2d65aa (Prüfsumme)', () => {
  const f2 = WEAPONS.map(w => getWaffe(w.id, WAFFEN_BALANCE));
  assert.equal(createHash('sha256').update(stabil(f2)).digest('hex'), PRUEFSUMME_F2);
  assert.notEqual(createHash('sha256').update(stabil(WEAPONS)).digest('hex'), PRUEFSUMME_F2);
  assert.deepEqual(Object.keys(WAFFEN_F2_WERTE).sort(), Object.keys(BALANCE_KORREKTUREN_3).sort());
  assert.equal(getWaffe('pa_028', WAFFEN_BALANCE), WEAPONS_BY_ID.pa_028);
  assert.equal(getWaffe('pa_028', WAFFEN_KORREKTUR), WEAPONS_BY_ID.pa_028);
  assert.equal(getWaffe('pa_028', WAFFEN_FEIN), WEAPONS_BY_ID.pa_028);
});

test('Korrekturtabelle und Altwerte decken dieselben Waffen; Stufe bleibt gleich', () => {
  assert.deepEqual(Object.keys(WAFFEN_ALT_WERTE).sort(), Object.keys(BALANCE_KORREKTUREN).sort());
  for (const [id, alt] of Object.entries(WAFFEN_ALT_WERTE)) {
    const neu = WEAPONS_BY_ID[id];
    assert.equal(getWaffe(id, WAFFEN_BALANCE).damage, BALANCE_KORREKTUREN[id].damage, id);
    assert.notEqual(neu.damage, alt.damage, `${id}: Wert hat sich geändert`);
    assert.equal(tierForScore(alt.powerScore), neu.powerTier, `${id}: Stufe darf sich nicht ändern (Loot-Gewichte)`);
    assert.equal(getWaffe(id, WAFFEN_ALT).damage, alt.damage);
    assert.equal(getWaffe(id, WAFFEN_BALANCE).damage, BALANCE_KORREKTUREN[id].damage);
  }
  assert.equal(getWaffe('pa_028', WAFFEN_ALT), WEAPONS_BY_ID.pa_028, 'ungeänderte Waffen sind dasselbe Objekt');
  assert.equal(getWaffe('gibt_es_nicht', WAFFEN_ALT), null);
});

test('Kontaktwaffen sind moderat stärker (+20 bis +30 %), Luftschläge/Quantenblaster moderat schwächer', () => {
  for (const id of ['pa_001', 'pa_005', 'pa_006', 'pa_007', 'pa_009']) {
    const faktor = WEAPONS_BY_ID[id].damage / WAFFEN_ALT_WERTE[id].damage;
    assert.ok(faktor >= 1.19 && faktor <= 1.30, `${id}: ${faktor.toFixed(2)}`);
  }
  for (const id of ['pa_039', 'pa_066', 'pa_140']) {
    const faktor = getWaffe(id, WAFFEN_FEIN).damage / WAFFEN_ALT_WERTE[id].damage;
    assert.ok(faktor >= 0.80 && faktor < 1, `${id}: ${faktor.toFixed(2)}`);
  }
});

test('normalisiereWaffen: bekannte Fassungen bleiben, alles andere fällt auf den Standard', () => {
  assert.equal(WAFFEN_STANDARD, 24); // seit TODO 2.12f Fassung 24 (Schlauchboot über Wasser); 23 Geschütze; 22 Wurfmine, 21 Entscheidungen 2026-11-11 // Waffenfassung 20 (Feuerwesen läuft und zerbirst); 19 (BAL-16 Streuung der Schrotflinte); 18 (BAL-05 Nachschub füllt sich nie selbst); 17 (BAL-02 Klassenfaktor im Strahl), 16 (W01-Trefferfenster), 15 (GP-4 Tempo), 14 (AERO-Windfaktor), 13 bis 10 bleiben gültig und bitgleich
  assert.equal(WAFFEN_SPREIZUNG, 10);
  assert.equal(WAFFEN_VORSTRAHL, 9);
  assert.equal(WAFFEN_FEINTUNING, 8);
  assert.equal(WAFFEN_ZUENDER, 6);
  assert.equal(WAFFEN_ZUENDERPLUS, 7);
  assert.equal(normalisiereWaffen(1), WAFFEN_ALT);
  assert.equal(normalisiereWaffen(2), WAFFEN_BALANCE);
  assert.equal(normalisiereWaffen(3), WAFFEN_KORREKTUR);
  assert.equal(normalisiereWaffen(4), WAFFEN_FEIN);
  assert.equal(normalisiereWaffen(5), WAFFEN_FAIR);
  assert.equal(normalisiereWaffen(6), WAFFEN_ZUENDER);
  assert.equal(normalisiereWaffen(undefined), WAFFEN_STANDARD);
  assert.equal(normalisiereWaffen(17), WAFFEN_KLASSE);
  assert.equal(normalisiereWaffen(18), WAFFEN_NACHSCHUB);
  assert.equal(normalisiereWaffen(19), WAFFEN_STREU);
  assert.equal(normalisiereWaffen(20), WAFFEN_FEUERWESEN);
  assert.equal(normalisiereWaffen(21), WAFFEN_ENTSCHEIDUNG);
  assert.equal(normalisiereWaffen(22), 22);
  assert.equal(normalisiereWaffen(23), 23);
  assert.equal(normalisiereWaffen(24), WAFFEN_STANDARD);
  assert.equal(normalisiereWaffen(7), WAFFEN_ZUENDERPLUS);
  assert.equal(normalisiereWaffen(8), WAFFEN_FEINTUNING);
  assert.equal(normalisiereWaffen(9), WAFFEN_VORSTRAHL);
  assert.equal(normalisiereWaffen(10), WAFFEN_SPREIZUNG);
  assert.equal(normalisiereWaffen(11), 11);
  assert.equal(normalisiereWaffen(12), 12);
  assert.equal(normalisiereWaffen(13), 13);
  assert.equal(normalisiereWaffen(14), WAFFEN_WIND);
  assert.equal(normalisiereWaffen(15), WAFFEN_TEMPO);
  assert.equal(normalisiereWaffen(16), WAFFEN_TREFFER);
  assert.equal(normalisiereWaffen(17), WAFFEN_KLASSE, 'Fassung 17 bleibt gültig (alte Replays)');
  assert.equal(normalisiereWaffen(23), 23);
  assert.equal(normalisiereWaffen(24), 24);
  assert.equal(normalisiereWaffen(99), WAFFEN_STANDARD, 'unbekannte künftige Fassung fällt auf den Standard');
});

/** SHA-256 des Katalogs in Fassung 3 (gemessen am Stand 09664fe, vor Fassung 4). */
const PRUEFSUMME_F3 = '0b587300cb451bdcd911acf05264572c252deb08e35d6423ada5802468b98d34';

/** Gold: ein Schuss der neun Waffen von Fassung 4 — Fassung 3 gemessen am Stand 09664fe, Fassung 4 neu. */
const GOLD_F3_NEUN = {
  pa_038: { verloren: 27.2, hash: '40b65b40' }, pa_059: { verloren: 38.5, hash: '872e1393' },
  pa_060: { verloren: 12.2, hash: '21906ab' }, pa_068: { verloren: 35, hash: '99bc52b4' },
  pa_069: { verloren: 24.9, hash: 'bad32a31' }, pa_083: { verloren: 50, hash: '1875a801' },
  pa_104: { verloren: 43.4, hash: '81ceb516' }, pa_118: { verloren: 72, hash: 'e768ce7c' },
  pa_139: { verloren: 102, hash: 'd21677dd' },
};
const GOLD_F4 = {
  pa_038: { verloren: 31.6, hash: '5156ffba' }, pa_059: { verloren: 46.2, hash: '8a668ffc' },
  pa_060: { verloren: 14.8, hash: '8fc899b6' }, pa_068: { verloren: 37.8, hash: 'c1745163' },
  pa_069: { verloren: 30.4, hash: '9b12dcb7' }, pa_083: { verloren: 46, hash: 'af7b64d' },
  pa_104: { verloren: 39.2, hash: 'b86c7751' }, pa_118: { verloren: 66, hash: 'f7a51851' },
  pa_139: { verloren: 92, hash: 'adb4b90b' },
};

test('Fassung 3 bleibt bitgleich: Katalog + Fassung-3-Werte = Katalog von 09664fe, Schüsse wie vorher', () => {
  const f3 = WEAPONS.map(w => getWaffe(w.id, WAFFEN_KORREKTUR));
  assert.equal(createHash('sha256').update(stabil(f3)).digest('hex'), PRUEFSUMME_F3);
  assert.notEqual(createHash('sha256').update(stabil(WEAPONS)).digest('hex'), PRUEFSUMME_F3);
  assert.deepEqual(Object.keys(WAFFEN_F3_WERTE).sort(), [...new Set([...Object.keys(BALANCE_KORREKTUREN_4), ...Object.keys(FLUGPROFILE_4)])].sort());
  for (const [id, gold] of Object.entries(GOLD_F3_NEUN)) {
    const r = schussAufNachbarn(id, { waffen: WAFFEN_KORREKTUR });
    assert.equal(r.hash, gold.hash, `${id}: Zustandshash Fassung 3`);
    assert.ok(Math.abs(r.verloren - gold.verloren) < 0.1, `${id}: ${r.verloren}`);
  }
});

test('Fassung 4: die neun Waffen wirken wie gemessen, Stufe und Abklingzeit bleiben, Richtung stimmt', () => {
  for (const [id, gold] of Object.entries(GOLD_F4)) {
    const r = schussAufNachbarn(id, { waffen: WAFFEN_FEIN });
    assert.equal(r.hash, gold.hash, `${id}: Zustandshash Fassung 4`);
    assert.ok(Math.abs(r.verloren - gold.verloren) < 0.1, `${id}: ${r.verloren}`);
    // Fassung 4 liest die Katalogwerte vor der Auslese (2026-10-28), nicht den angeglichenen Katalog.
    const neu = getWaffe(id, WAFFEN_FEIN);
    const f3 = getWaffe(id, WAFFEN_KORREKTUR);
    assert.equal(neu.damage, BALANCE_KORREKTUREN_4[id].damage);
    assert.equal(neu.powerTier, f3.powerTier, `${id}: Stufe bleibt`);
    assert.equal(neu.cooldown, f3.cooldown, `${id}: Abklingzeit bleibt`);
    assert.equal(neu.maxAmmo, f3.maxAmmo, `${id}: Magazin bleibt`);
  }
  // Gesenkt: die drei Strahlwaffen über dem Stufenmedian; angehoben: die fünf Schwachen.
  for (const id of ['pa_083', 'pa_104', 'pa_118', 'pa_139']) assert.ok(getWaffe(id, WAFFEN_FEIN).damage < getWaffe(id, WAFFEN_KORREKTUR).damage, id);
  for (const id of ['pa_038', 'pa_059', 'pa_060', 'pa_068', 'pa_069']) assert.ok(getWaffe(id, WAFFEN_FEIN).damage > getWaffe(id, WAFFEN_KORREKTUR).damage, id);
});

test('Altfassung (waffen: 1): jede geänderte Waffe wirkt Bit für Bit wie auf 573a2c6', () => {
  for (const [id, gold] of Object.entries(GOLD_ALT)) {
    const r = schussAufNachbarn(id, { waffen: WAFFEN_ALT });
    assert.equal(r.hash, gold.hash, `${id}: Zustandshash`);
    assert.ok(Math.abs(r.verloren - gold.verloren) < 0.1, `${id}: Schaden ${r.verloren} statt ${gold.verloren}`);
  }
});

test('Standardfassung: dieselben Schüsse wirken anders und im Sinne der Korrektur', () => {
  for (const [id, gold] of Object.entries(GOLD_ALT)) {
    const r = schussAufNachbarn(id);
    assert.notEqual(r.hash, gold.hash, `${id}: Hash muss sich ändern`);
    const stärker = BALANCE_KORREKTUREN[id].damage > WAFFEN_ALT_WERTE[id].damage;
    assert.equal(r.verloren > gold.verloren, stärker, `${id}: ${r.verloren} gegen ${gold.verloren}`);
  }
});

/** Gold: ein Schuss der drei Waffen von Fassung 3, gemessen mit Fassung 2 (Stand d2d65aa) und Fassung 3. */
const GOLD_F2 = {
  pa_040: { verloren: 7.7, hash: '88a31078' },
  pa_120: { verloren: 55, hash: '497a7ad1' },
  pa_137: { verloren: 70, hash: 'fe7df532' },
};
const GOLD_F3 = {
  pa_040: { verloren: 9, hash: 'c338a8c3' },
  pa_120: { verloren: 48, hash: '9cde18cd' },
  pa_137: { verloren: 48, hash: '4634e8f6' },
};

test('Fassung 2 und 3: die drei geänderten Waffen wirken wie gemessen, Fassung 2 wie vor der Änderung', () => {
  for (const [id, gold] of Object.entries(GOLD_F2)) {
    const r = schussAufNachbarn(id, { waffen: WAFFEN_BALANCE });
    assert.equal(r.hash, gold.hash, `${id}: Zustandshash Fassung 2`);
    assert.ok(Math.abs(r.verloren - gold.verloren) < 0.1, `${id}: ${r.verloren}`);
  }
  for (const [id, gold] of Object.entries(GOLD_F3)) {
    const r = schussAufNachbarn(id, { waffen: WAFFEN_KORREKTUR });
    assert.equal(r.hash, gold.hash, `${id}: Zustandshash Fassung 3`);
    assert.ok(Math.abs(r.verloren - gold.verloren) < 0.1, `${id}: ${r.verloren}`);
  }
});

test('Fassung 3: Maschinenpistole über 0,5x Stufenmedian, Energiefaust/Flammenklinge unter 2x, Stufe/Reichweite/Abklingzeit gleich', () => {
  const m = messeWaffe(WEAPONS_BY_ID.pa_040, 40, WAFFEN_KORREKTUR);
  assert.ok(m.schadenBest >= 0.5 * 17.5, `MP ${m.schadenBest}`);
  for (const id of ['pa_120', 'pa_137']) {
    const e = messeWaffe(WEAPONS_BY_ID[id], 40, WAFFEN_KORREKTUR);
    assert.ok(e.schadenBest <= 2 * 24.3 && e.schadenBest > 1.8 * 24.3, `${id} ${e.schadenBest}`);
  }
  for (const [id, f2] of Object.entries(WAFFEN_F2_WERTE)) {
    const neu = WEAPONS_BY_ID[id];
    assert.notEqual(neu.damage, f2.damage);
    assert.equal(neu.damage, BALANCE_KORREKTUREN_3[id].damage);
    assert.equal(tierForScore(f2.powerScore), neu.powerTier, `${id}: Stufe bleibt`);
    const f2w = getWaffe(id, WAFFEN_BALANCE);
    for (const feld of ['cooldown', 'maxAmmo', 'powerTier', 'blastRadius']) assert.equal(f2w[feld], neu[feld], `${id}.${feld}`);
  }
  assert.ok(Object.keys(FESTE_ABLEITUNGEN_3).every(id => id in BALANCE_KORREKTUREN_3));
  assert.ok(WEAPONS_BY_ID.pa_040.damage > getWaffe('pa_040', WAFFEN_BALANCE).damage);
  assert.ok(WEAPONS_BY_ID.pa_120.damage < getWaffe('pa_120', WAFFEN_BALANCE).damage);
  assert.ok(WEAPONS_BY_ID.pa_137.damage < getWaffe('pa_137', WAFFEN_BALANCE).damage);
});

test('Replay-Kopf: Altdatei ohne `waffen` = Fassung 1, neue Aufzeichnung trägt Fassung 2, Rückspiel übernimmt sie', () => {
  const alt = {
    format: 1, createdAt: 0, seed: 4242,
    config: { teams: 2, playersPerTeam: 2, preset: 'hills', maxRounds: 5, turnDurationMs: 30000, kit: 3, zerstoerung: 3 },
    totalTicks: 600, entries: [], rounds: [],
  };
  const recorder = ReplayRecorder.fromJSON(alt);
  assert.equal(recorder.config.waffen, WAFFEN_ALT);
  const { match } = playReplay(recorder);
  assert.equal(match.waffen, WAFFEN_ALT);
  assert.equal(match.kit, 3, 'Altkopf behält auch das Start-Kit der Zeit');

  const neu = new ReplayRecorder({ seed: 4242, teams: 2, playersPerTeam: 2, preset: 'hills', maxRounds: 5 });
  assert.equal(neu.toJSON().config.waffen, WAFFEN_STANDARD);
  assert.equal(neu.toJSON().config.kit, KIT_STANDARD);
  neu.finalize(300);
  const zurueck = ReplayRecorder.fromJSON(neu.serialize());
  assert.equal(zurueck.config.waffen, WAFFEN_STANDARD);
  assert.equal(playReplay(zurueck).match.waffen, WAFFEN_STANDARD);
});

test('Altkopf-Aufzeichnung mit Schüssen: Wiedergabe gleicht der Live-Partie in Fassung 1 und in Fassung 2', () => {
  for (const waffen of [WAFFEN_ALT, WAFFEN_BALANCE, WAFFEN_KORREKTUR, WAFFEN_FEIN]) {
    const live = new MatchController({ seed: 4242, teams: 2, playersPerTeam: 2, preset: 'hills', maxRounds: 5, kit: KIT_FLAECHE, waffen, wind: WIND_ALT });
    const aufnahme = new ReplayRecorder({
      seed: 4242, teams: 2, playersPerTeam: 2, preset: 'hills', maxRounds: 5, kit: KIT_FLAECHE, waffen, wind: WIND_ALT,
    });
    live.start();
    let schuesse = 0;
    for (let tick = 0; tick < 1500; tick++) {
      if (live.activeProjectileCount === 0 && tick % 120 === 0) {
        const winkel = 0.5 + (schuesse % 9) * 0.15;
        const kraft = 40 + (schuesse * 13) % 50;
        aufnahme.recordInput({ playerId: live.activePlayerId, angle: winkel, power: kraft, weaponId: null, tick: live.world.tickCount, type: 'fire' });
        live.fire(live.activePlayerId, winkel, kraft, null);
        schuesse += 1;
      }
      live.step();
      live.consumeEvents();
    }
    aufnahme.finalize(live.world.tickCount);
    const json = JSON.parse(aufnahme.serialize());
    if (waffen === WAFFEN_ALT) delete json.config.waffen;
    const { match } = playReplay(ReplayRecorder.fromJSON(json));
    assert.equal(match.waffen, waffen);
    assert.equal(match.stateHash(), live.stateHash(), `Fassung ${waffen}`);
  }
});

test('Start-Kit Fassung 4: zwei verschiedene schadenmachende Würfe statt wirkungsloser Strahlwaffe', () => {
  assert.equal(KIT_STANDARD, KIT_AUSRUESTUNG, 'seit TODO 2.17 starten neue Partien mit der Startausrüstung');
  assert.equal(normalisiereKit(4), KIT_SCHARF);
  let strahlSelbstwirkung = 0;
  for (let seed = 1; seed <= 200; seed++) {
    for (let platz = 0; platz < 4; platz++) {
      const neu = getStartWaffen('scout', KIT_SCHARF, { seed, platz });
      const alt = getStartWaffen('scout', KIT_FLAECHE, { seed, platz });
      assert.equal(neu.length, 3, 'zwei Common + eine Flächenwaffe');
      assert.equal(neu[0], alt[0], 'der erste Wurf ist derselbe wie in Fassung 3');
      assert.equal(neu[2], alt[2], 'dieselbe Flächenwaffe');
      assert.notEqual(neu[0], neu[1]);
      for (const id of neu.slice(0, 2)) {
        const w = WEAPONS_BY_ID[id];
        assert.equal(w.powerTier, 'common');
        assert.equal(w.delivery, 'projectile');
        const effekt = buildEffect(w);
        assert.ok(!effekt || !SELF_TARGET_KINDS.has(effekt.kind), `${id} darf keine Selbstwirkung sein`);
        assert.ok(w.damage > 0 && w.cooldown === 0);
      }
      const effektAlt = buildEffect(WEAPONS_BY_ID[alt[1]]);
      if (effektAlt && SELF_TARGET_KINDS.has(effektAlt.kind)) strahlSelbstwirkung += 1;
      assert.deepEqual(getStartMunition(KIT_SCHARF, neu), getStartMunition(KIT_FLAECHE, neu), 'gleiche Munitionsgrenzen');
    }
  }
  assert.equal(strahlSelbstwirkung, 800, 'Beleg: der Strahlplatz der Fassung 3 war immer eine Selbstwirkung');
});

test('Start-Kit Fassung 3 bleibt unverändert (Altreplays)', () => {
  const kit = getStartWaffen('scout', KIT_FLAECHE, { seed: 4242, platz: 0 });
  assert.equal(kit.length, 3);
  assert.equal(WEAPONS_BY_ID[kit[1]].delivery, 'hitscan');
});

test('Balance-Werkzeug: Klassengesundheit wie im Motor, Messung deterministisch und Ausreißerregel', () => {
  assert.deepEqual(klassenGesundheit(), { nahkampf: 130, fernkampf: 100, okkultist: 70 });
  assert.ok(ENTFERNUNGEN.length >= 6 && ENTFERNUNGEN[0] <= 60 && ENTFERNUNGEN.at(-1) >= 1200);
  const a = messeWaffe(WEAPONS_BY_ID.pa_040, 40);
  const b = messeWaffe(WEAPONS_BY_ID.pa_040, 40);
  assert.deepEqual(a, b, 'gleiche Eingabe, gleiche Messung');
  assert.ok(a.schadenBest > 0 && a.reichweite > 0 && a.trefferquote > 0);
  assert.equal(a.stk.nahkampf >= a.stk.fernkampf && a.stk.fernkampf >= a.stk.okkultist, true, 'mehr Leben, mehr Schüsse');
  assert.equal(a.zuege.nahkampf, a.stk.nahkampf, 'ohne Abklingzeit sind Züge = Schüsse');

  const tafel = (stufe, schaden, extra = {}) => ({ id: `x${schaden}`, name: 'x', stufe, schadenBest: schaden, selbstwirkung: false, lunte: false, ...extra });
  const { stufen, liste } = findeAusreisser([
    tafel('common', 10), tafel('common', 12), tafel('common', 14), tafel('common', 3), tafel('common', 40),
    tafel('common', 99, { selbstwirkung: true }), tafel('common', 99, { lunte: true }),
  ]);
  assert.equal(stufen.common.medianSchaden, 12);
  assert.deepEqual(liste.map(e => [e.schadenBest, e.art]), [[3, 'zu schwach'], [40, 'zu stark']]);
  assert.ok(ZU_SCHWACH < 1 && ZU_STARK > 1);
  assert.deepEqual([...STUFEN], ['common', 'uncommon', 'rare', 'epic', 'legendary']);
});

test('Bot-Partie: deterministisch, endet, und das Start-Kit richtet Schaden an', () => {
  const a = spiele(7000, KIT_SCHARF, { teams: 2, proTeam: 1 });
  const b = spiele(7000, KIT_SCHARF, { teams: 2, proTeam: 1 });
  assert.deepEqual(a, b);
  assert.notEqual(a.ausgang, 'offen', 'Partie endet');
  assert.ok(a.schuesse > 0 && a.schaden > 0);
});

test('Fassung 4: die 20 Flugprofile machen Wurf- und Schusswaffen verschieden, Stufe/Schaden/Magazin bleiben', () => {
  const bahnen = new Set();
  for (const id of Object.keys(FLUGPROFILE_4)) {
    const neu = WEAPONS_BY_ID[id];
    const f3 = getWaffe(id, WAFFEN_KORREKTUR);
    for (const feld of ['damage', 'maxAmmo', 'powerTier', 'cooldown', 'delivery', 'blastRadius']) assert.equal(neu[feld], f3[feld], `${id}.${feld}`);
    assert.notDeepEqual([neu.projectileSpeed, neu.gravityScale, neu.bounces, neu.knockback], [f3.projectileSpeed, f3.gravityScale, f3.bounces, f3.knockback], id);
    bahnen.add([neu.projectileSpeed, neu.gravityScale, neu.bounces, neu.knockback].join('|'));
  }
  assert.equal(bahnen.size, Object.keys(FLUGPROFILE_4).length, 'jede Bahn ist einmalig');
});

test('Fassung 7: vier Zündergranaten mit etwa 15 % mehr Schaden, Fassung 6 und älter unverändert', () => {
  for (const [id, f7] of Object.entries(WAFFEN_F7_WERTE)) {
    const f6 = getWaffe(id, WAFFEN_ZUENDER).damage;
    assert.equal(getWaffe(id, WAFFEN_ZUENDERPLUS).damage, f7.damage);
    assert.ok(f7.damage / f6 >= 1.12 && f7.damage / f6 <= 1.18, `${id}: ${f6} -> ${f7.damage}`);
    assert.equal(getWaffe(id, WAFFEN_FAIR).damage, f6);
  }
});

test('Fassung 8: sechs Waffen nach den Balance-Auslesen, Fassung 7 und älter unverändert', () => {
  for (const [id, f8] of Object.entries(WAFFEN_F8_WERTE)) {
    const neu = getWaffe(id, WAFFEN_FEINTUNING);
    const alt = getWaffe(id, WAFFEN_ZUENDERPLUS);
    for (const [feld, wert] of Object.entries(f8)) {
      assert.deepEqual(neu[feld], wert, `${id}.${feld}`);
      assert.notDeepEqual(alt[feld], wert, `${id}.${feld} in Fassung 7 unverändert`);
    }
  }
});

/**
 * GP-4: Waffenfassung 15 (`WAFFEN_TEMPO`) hebt den Schaden je Katalogkategorie,
 * damit eine Figur nach 3 bis 4 guten Treffern fällt (Messung:
 * `docs/balance-tempo-2026-11-05.md`).
 *
 * Die drei Zusagen dieser Fassung:
 *  1. Die Fassungen 1 bis 14 bleiben Bit für Bit gleich (Prüfsumme F14).
 *  2. Jede Kategorie (außer `ultimate`) hebt ihren Median; nur `damage` ändert sich.
 *  3. Kein neuer Ein-Treffer-Kill: Keine nicht-ultimative Waffe nimmt einer
 *     100-LP-Figur mit einem Schuss das Leben, auch nicht beim stärksten
 *     Klassenschützen.
 */

/** SHA-256 des Katalogs in Fassung 14 (gemessen am Stand 058ddcf, VOR Fassung 15). */
const PRUEFSUMME_F14 = 'aa032474f98c211e8f8ad4d4de19f7be926693dc5276fd4a08328dd283d42ac6';

function median(werte) {
  const s = [...werte].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

test('Fassung 14 bleibt bitgleich: Katalog in Fassung 14 = Stand vor Fassung 15 (Prüfsumme)', () => {
  const f14 = WEAPONS.map(w => getWaffe(w.id, WAFFEN_WIND));
  assert.equal(createHash('sha256').update(stabil(f14)).digest('hex'), PRUEFSUMME_F14);
  assert.notEqual(createHash('sha256').update(stabil(WEAPONS.map(w => getWaffe(w.id, WAFFEN_TEMPO)))).digest('hex'), PRUEFSUMME_F14,
    'Fassung 15 unterscheidet sich von Fassung 14');
});

test('Fassung 15 (WAFFEN_TEMPO) holt die langsamen Kategorien ins Zielband; Standard ist 21', () => {
  assert.equal(WAFFEN_STANDARD, WAFFEN_NACHSCHUB + 6); // seit TODO 2.12f Fassung 24
  assert.equal(WAFFEN_NACHSCHUB, WAFFEN_KLASSE + 1);
  assert.equal(WAFFEN_KLASSE, WAFFEN_TREFFER + 1);
  assert.equal(WAFFEN_TREFFER, WAFFEN_TEMPO + 1);
  assert.equal(WAFFEN_TEMPO, WAFFEN_WIND + 1);
  assert.equal(normalisiereWaffen(WAFFEN_TEMPO), WAFFEN_TEMPO);

  /*
   * Die Messung (`docs/balance-tempo-2026-11-05.md`) zeigte vorher: `ranged` 6,5 und
   * `melee` 5 Schüsse bis Sieg, `heavy_ranged` 4 — die übrigen Kategorien lagen mit
   * 2 bis 3 Schüssen schon im Band oder darunter. Angehoben werden deshalb genau die
   * drei langsamen Kategorien; die schnellen bleiben unverändert, weil eine Anhebung
   * sie in den Ein- bis Zwei-Treffer-Bereich geschoben hätte.
   */
  const angehoben = ['melee', 'ranged', 'heavy_ranged'];
  for (const kategorie of new Set(WEAPONS.map(w => w.category))) {
    const waffen = WEAPONS.filter(w => w.category === kategorie && w.damage > 0);
    const vorher = median(waffen.map(w => getWaffe(w.id, WAFFEN_WIND).damage));
    const nachher = median(waffen.map(w => getWaffe(w.id, WAFFEN_TEMPO).damage));
    if (angehoben.includes(kategorie)) {
      assert.ok(nachher > vorher, `${kategorie}: Median ${vorher} -> ${nachher}`);
    } else {
      assert.equal(nachher, vorher, `${kategorie}: lag schon im Zielband und bleibt unverändert (${vorher})`);
    }
  }

  // Die Schicht ändert ausschließlich den Schaden — Stufe, Reichweite, Abklingzeit,
  // Magazin, Radius und Windfaktor bleiben, wo sie in Fassung 14 standen.
  for (const w of WEAPONS) {
    const alt = getWaffe(w.id, WAFFEN_WIND);
    const neu = getWaffe(w.id, WAFFEN_TEMPO);
    for (const feld of Object.keys(neu)) {
      if (feld === 'damage') continue;
      assert.deepEqual(neu[feld], alt[feld], `${w.id}.${feld}: nur der Schaden darf sich ändern`);
    }
    assert.ok(neu.damage >= alt.damage, `${w.id}: Fassung 15 senkt keinen Schaden (${alt.damage} -> ${neu.damage})`);
  }
  assert.equal(Object.keys(WAFFEN_F15_WERTE).length, WEAPONS.filter(w => getWaffe(w.id, WAFFEN_TEMPO).damage !== getWaffe(w.id, WAFFEN_WIND).damage).length);
});

test('Fassung 15: kein neuer Ein-Treffer-Kill gegen die 100-LP-Fernkämpfer-Figur', () => {
  const staerksterFaktor = Math.max(...CLASS_IDS.map(k => combatProfile(k, null, null, KLASSEN_STANDARD).damageMultiplier));
  const fernkampfLeben = Math.round(BASE_HEALTH * combatProfile('fernkampf', null, null, KLASSEN_STANDARD).healthMultiplier);
  assert.equal(fernkampfLeben, 100, 'Fernkämpfer-Figur hat 100 Leben (Klassenfassung 3)');
  for (const w of WEAPONS) {
    if (w.category === 'ultimate') continue; // Ausnahme: treffen schon in Fassung 14 mit einem Schuss, unverändert
    const treffer = getWaffe(w.id, WAFFEN_TEMPO).damage * staerksterFaktor;
    assert.ok(treffer < fernkampfLeben, `${w.id}: ein Treffer nimmt ${treffer} von ${fernkampfLeben} Leben`);
  }
  assert.ok(EIN_TREFFER_GRENZE * staerksterFaktor < fernkampfLeben, 'Grenze hält auch beim stärksten Schützen');
});

test('Fassung 15: angehobene Kategorien treffen härter, unveränderte genauso hart wie in Fassung 14', () => {
  // Je Kategorie eine Waffe mit Schaden am Ziel (keine Selbstwirkung), gemessen wie die Goldwerte oben.
  for (const id of ['pa_001', 'pa_028', 'pa_047', 'pa_020', 'pa_045']) {
    const alt = schussAufNachbarn(id, { waffen: WAFFEN_WIND });
    const neu = schussAufNachbarn(id, { waffen: WAFFEN_TEMPO });
    assert.ok(neu.verloren > alt.verloren,
      `${id}: Fassung 15 ${neu.verloren} gegen Fassung 14 ${alt.verloren}`);
  }
  for (const id of ['pa_062', 'pa_086']) {
    const alt = schussAufNachbarn(id, { waffen: WAFFEN_WIND });
    const neu = schussAufNachbarn(id, { waffen: WAFFEN_TEMPO });
    assert.equal(neu.verloren, alt.verloren, `${id}: Kategorie lag im Zielband, Treffer bleibt gleich`);
  }
});
