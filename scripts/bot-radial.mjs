#!/usr/bin/env node
/**
 * Bot-Messung radial (TODO 2.12a Schritt D): runder Planet, Fassung 20 gegen 21.
 *
 * Fragt, ob die fünf Radialposten der Biomregel 21 (Seil, Geschütze, geworfene
 * Minen, Ereignis-Kisten) die Partien verändern: Partiedauer, Schaden,
 * Siegverteilung, Geschosse am Kartenrand, Fallschaden, Seil. Der Bot selbst
 * bedient kein Seil — der Zähler steht als Beleg dabei.
 *
 * Aufruf (ein Modus je Lauf, zwei Läufe parallel):
 *   node scripts/bot-radial.mjs --modus=20 [--seeds=48] [--kit=4] [--ziel=artifacts/radial-20.json]
 *   node scripts/bot-radial.mjs --modus=21 [--seeds=48] [--kit=4] [--ziel=artifacts/radial-21.json]
 * Seit 2026-12-26 auch Fassung 23 gegen 24 (alles am Boden zur Mitte); `--ab=N` verschiebt die Seeds für parallele Teile.
 *
 * Die Seeds sind dieselben je Modus (7000 + i·131 wie `bot-partien.mjs`), damit
 * sich die Modi paarweise gegenüberstellen lassen.
 */
import { writeFileSync } from 'node:fs';
import { spiele } from './bot-partien.mjs';

const args = Object.fromEntries(process.argv.slice(2).filter(a => a.startsWith('--'))
  .map(a => { const [k, v] = a.slice(2).split('='); return [k, v ?? true]; }));
const MODUS = Number(args.modus ?? 21);
const SEEDS = Number(args.seeds ?? 48);
const KIT = Number(args.kit ?? 4);
const AB = Number(args.ab ?? 0);
const ZIEL = args.ziel ?? null;

if (![20, 21, 23, 24].includes(MODUS)) {
  console.error('--modus=20, 21, 23 oder 24');
  process.exit(1);
}

const zaehler = { kartenrand: 0, fall_damage: 0, fallSchaden: 0, seilAngeheftet: 0, seilGeloest: 0, seilKnick: 0 };
const spieleListe = [];
for (let i = 0; i < SEEDS; i += 1) {
  const seed = 7000 + (i + AB) * 131;
  const b = spiele(seed, KIT, {
    extra: { kartenart: 'rundPlanet', gelaende: 20, biomregeln: MODUS },
    ereignis: liste => {
      for (const e of liste) {
        if (e.type === 'projectile_expired' && e.payload?.grund === 'kartenrand') zaehler.kartenrand += 1;
        if (e.type === 'fall_damage') { zaehler.fall_damage += 1; zaehler.fallSchaden += e.payload?.damage ?? 0; }
        if (e.type === 'seil_angeheftet') zaehler.seilAngeheftet += 1;
        if (e.type === 'seil_geloest') zaehler.seilGeloest += 1;
        if (e.type === 'seil_knick') zaehler.seilKnick += 1;
      }
    },
  });
  spieleListe.push({ seed, minuten: b.minuten, runden: b.runden, ausgang: b.ausgang, sieger: b.siegerTeam, schaden: b.schaden, schuesse: b.schuesse, treffer: b.treffer, zuege: b.zuege, vorValhalla: b.vorValhalla });
  console.error(`[Fassung ${MODUS}] seed ${seed} fertig (${spieleListe.length}/${SEEDS})`);
}

const perzentil = (arr, p) => { const s = [...arr].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const min = spieleListe.map(p => p.minuten);
const schaden = spieleListe.reduce((s, p) => s + p.schaden, 0);
const treffer = spieleListe.reduce((s, p) => s + p.treffer, 0);
const schuesse = spieleListe.reduce((s, p) => s + p.schuesse, 0);
const siege = spieleListe.filter(p => p.ausgang === 'sieg');
const unentschieden = spieleListe.filter(p => p.ausgang === 'unentschieden').length;
const teams = {};
for (const p of siege) teams[p.sieger] = (teams[p.sieger] ?? 0) + 1;
const zusammenfassung = {
  modus: MODUS, seeds: spieleListe.length, kit: KIT,
  siege: siege.length, siegeJeTeam: teams, unentschieden, offen: spieleListe.filter(p => p.ausgang === 'offen').length,
  vorValhalla: spieleListe.filter(p => p.vorValhalla).length,
  medianMinuten: Number(perzentil(min, 0.5).toFixed(1)), p90Minuten: Number(perzentil(min, 0.9).toFixed(1)),
  maxMinuten: Number(Math.max(...min).toFixed(1)), medianRunden: perzentil(spieleListe.map(p => p.runden), 0.5),
  schadenGesamt: Number(schaden.toFixed(1)), schadenJePartie: Number((schaden / spieleListe.length).toFixed(1)),
  trefferquote: Number((treffer / Math.max(1, schuesse)).toFixed(2)),
  schuesseJePartie: Number((schuesse / spieleListe.length).toFixed(1)), ...zaehler,
};
console.log(JSON.stringify(zusammenfassung, null, 1));
if (ZIEL) writeFileSync(ZIEL, JSON.stringify({ zusammenfassung, spiele: spieleListe }, null, 1));
