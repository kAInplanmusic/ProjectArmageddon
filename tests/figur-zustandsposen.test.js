/**
 * Posen aus dem Zustand-Sheet (Ertrinken, Jubeln, Winken, Posieren) und Emotionen über dem Seitenbild.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ZUSTAND_ROLLEN, blattBauen, emotionBauen, waehleEmotion, waehleZustand, zustandRollen } from '../src/client/figurSheets.js';
import { FigurPosen } from '../src/client/figurAnimation.js';

const lies = p => JSON.parse(fs.readFileSync(new URL(`../src/client/assets/${p}`, import.meta.url), 'utf8'));
const manifest = lies('sprite-sheets/manifest.json');
const seiten = lies('characters-side/manifest.json');

const leinwand = (b, h) => ({ width: b, height: h, getContext: () => ({ drawImage() {} }) });
const BILD = { width: 1024, height: 512 };
const FREI = { zustandRollen: { geprueft: true, zellen: { ertrinken: 4, jubeln: 5, winken: 6, posieren: 7 } } };
const leer = () => blattBauen(null, null, null, leinwand);

test('Zustand-Zellen gelten nur sichtgeprüft, nur bekannte Rollen und nur im Raster', () => {
  assert.equal(zustandRollen(null), null);
  assert.equal(zustandRollen({ zustandRollen: { geprueft: false, zellen: { jubeln: 5 } } }), null);
  assert.equal(zustandRollen({ zustandRollen: { geprueft: true, zellen: { schwimmenA: 2, jubeln: 9 } } }), null);
  assert.deepEqual(zustandRollen(FREI), { ertrinken: 4, jubeln: 5, winken: 6, posieren: 7 });
  assert.equal(blattBauen({}, null, null, leinwand, BILD).zustand, undefined, 'ohne Freigabe kein Frame');
  assert.deepEqual(Object.keys(blattBauen(FREI, null, null, leinwand, BILD).zustand), [...ZUSTAND_ROLLEN]);
});

test('Manifest: freigegebene Zellen passen zur Rolle, Wasser-Zellen (1 bis 3) sind nie dabei', () => {
  const soll = { ertrinken: 4, jubeln: 5, winken: 6, posieren: 7 };
  let figuren = 0;
  for (const [k, e] of Object.entries(manifest.figuren)) {
    if (!e.zustandRollen) continue;
    figuren += 1;
    for (const [rolle, zelle] of Object.entries(e.zustandRollen.zellen)) assert.equal(zelle, soll[rolle], `${k}: ${rolle}`);
  }
  assert.equal(figuren, 81);
  // Seit 2026-12-28 hat jede Figur alle vier Posen.
  for (const [k, e] of Object.entries(manifest.figuren)) assert.deepEqual(Object.keys(e.zustandRollen.zellen).sort(), Object.keys(soll).sort(), k);
});

test('Sieger wechselt zwischen Jubeln, Winken und Posieren; untergetaucht ruft nur, wer nicht am Zug ist', () => {
  const b = blattBauen(FREI, null, null, leinwand, BILD);
  const namen = new Set();
  for (let t = 0; t < 6; t += 0.5) namen.add(waehleZustand(b, { ergebnis: 1, aktiv: false, zeit: t, id: 1 }).name);
  assert.deepEqual([...namen].sort(), ['jubel', 'posieren', 'winken']);
  const wasser = { ergebnis: 0, nass: 0.8, zeit: 1, id: 1 };
  assert.equal(waehleZustand(b, { ...wasser, aktiv: false }).frame, b.zustand.ertrinken);
  assert.equal(waehleZustand(b, { ...wasser, aktiv: true }), null);
  assert.equal(waehleZustand(b, { ...wasser, nass: 0.3, aktiv: false }), null);
  assert.equal(waehleZustand(b, { ...wasser, ergebnis: -1, aktiv: false }), null, 'Verlierer zittern');
  assert.equal(waehleZustand(leer(), { ...wasser, aktiv: false }), null);
});

test('Waffenwechsel und Schulterzucken werden ausgelöst; am Zug zuckt niemand mit den Schultern', () => {
  const z = { ergebnis: 0, hp: 1, aktiv: true, winkelSin: 0, zeit: 0.5, id: 0 };
  assert.equal(waehleEmotion({ ...z, wechselT: 0.1 }), 'waffenwechsel');
  assert.equal(waehleEmotion({ ...z, wechselT: 1 }), null);
  const wartend = new Set(); const amZug = new Set();
  for (let t = 0; t < 60; t += 0.05) {
    wartend.add(waehleEmotion({ ...z, aktiv: false, zeit: t })); amZug.add(waehleEmotion({ ...z, zeit: t }));
  }
  assert.ok(wartend.has('schulterzucken'));
  assert.ok(!amZug.has('schulterzucken'));
});

test('Emotionen laufen auch über dem Seitenbild, Leerlaufgesten dort aber nicht', () => {
  const blatt = leer();
  blatt.emotion = emotionBauen(BILD, leinwand);
  const lauf = (opt) => {
    const p = new FigurPosen(); const namen = new Set(); let waffe = 'a';
    for (let t = 0; t < 30; t += 0.05) {
      if (t > 10) waffe = 'b';
      p.pose({ entityId: 1, x: 100, y: 100 }, t, { typ: 'humanoid', blatt, waffe, ...opt });
      const z = p.zustand(1); namen.add(z.emotion);
      if (z.emotion) assert.equal(z.frame, blatt.emotion[z.emotion]);
    }
    return namen;
  };
  assert.deepEqual([...lauf({ hp: 0.1 })], ['zittern']);
  assert.deepEqual([...lauf({ hp: 1, aktiv: true })], [null, 'waffenwechsel']);
  assert.deepEqual([...lauf({ hp: 1 })], [null], 'kein Blinzeln: Das Seitenbild trägt die Waffe');
});

test('Die fünf gedrehten Seitenbilder tragen den Vermerk, damit niemand sie zurückdreht', () => {
  const k = Object.entries(seiten.figures).filter(([, e]) => e.gespiegelt).map(([n]) => n).sort();
  assert.deepEqual(k, ['machina/22_overlord-kernel-panic.png', 'shinobi/21_talisman-sorcerer-jun.png', 'shinobi/22_vixen-kitsune.png',
    'undead/00_bone-racker-karl.png', 'xeno/12_plasma-maw-zorg.png']);
});
