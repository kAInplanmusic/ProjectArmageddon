// Audit 2026-11-17: Sichtgeprüft defekte Sprite-Zellen müssen im Manifest gesperrt sein,
// damit der Renderer sie nie zeigt (Fallback: prozedurale Animation).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freigabeFuer } from '../src/client/figurSheets.js';

const manifest = JSON.parse(readFileSync(new URL('../src/client/assets/sprite-sheets/manifest.json', import.meta.url), 'utf8'));

const DEFEKT = {
  'datacult/02_chrome-code-shifter': 2,
  'datacult/20_buffer-flow-swarm': 2,
  'pirates/11_sniper-marie': 7,
};

// Die drei Blätter wurden am 2026-12-27 neu erzeugt; die defekten Bilder gibt es nicht mehr. Ein Blatt darf die Sperre
// nur verlieren, wenn es nachweislich neu ist (`herkunft`) und eine Sichtprüfung trägt — sonst gilt sie weiter.
const ERWARTET = Object.fromEntries(Object.entries(DEFEKT).filter(([k]) => !manifest.figuren[k]?.herkunft));

for (const schluessel of Object.keys(DEFEKT)) {
  test(`${schluessel}: entweder gesperrt oder neu erzeugt und sichtgeprüft`, () => {
    const eintrag = manifest.figuren[schluessel];
    if (schluessel in ERWARTET) return;
    assert.match(eintrag.herkunft, /2026-12-27/);
    assert.equal(eintrag.identitaet.freigabe, 'geprueft');
    assert.equal(eintrag.identitaet.grundlage, 'sichtpruefung');
  });
}

test('Eine gesperrte Zelle wird in keiner Rolle und keinem Gehzyklus gezeigt', () => {
  for (const [schluessel, zelle] of Object.entries(DEFEKT)) {
    const eintrag = { ...manifest.figuren[schluessel], identitaet: { gesperrteZellen: [zelle] } };
    const f = freigabeFuer({}, eintrag);
    assert.ok(f.gesperrt.includes(zelle), schluessel);
    assert.equal(f.gehen?.includes(zelle) ?? false, false, schluessel);
    assert.equal(Object.values(f.rollen).flat().includes(zelle), false, schluessel);
  }
});

for (const [schluessel, zelle] of Object.entries(ERWARTET)) {
  test(`${schluessel}: defekte Zelle ${zelle} ist gesperrt und wird in keiner Rolle genutzt`, () => {
    const eintrag = manifest.figuren[schluessel];
    assert.ok(eintrag, 'Manifesteintrag fehlt');
    const f = freigabeFuer({}, eintrag);
    assert.ok(f.gesperrt.includes(zelle), 'Zelle nicht in gesperrt');
    assert.equal(f.gehen?.includes(zelle) ?? false, false, 'Gehzyklus enthält gesperrte Zelle');
    for (const wert of Object.values(f.rollen)) {
      const zellen = Array.isArray(wert) ? wert : [wert];
      assert.equal(zellen.includes(zelle), false, 'Rolle nutzt gesperrte Zelle');
    }
  });
}

// TODO 4.8: Die 8-Bit-Figur zeigt die Tod-Rolle und seit der Freigabe durch den
// Auftraggeber (2026-12-27) den Gehzyklus; alles andere fällt auf das Seitenbild
// mit prozeduraler Animation zurück. Bauplan und Gesicht wie in `CHARACTERS` (quadruped/tier).
const HEXFANG = Object.freeze({ morphologie: 'quadruped', identitaet: { gesicht: 'tier' } });

test('pixel/00_nullpointer-exception: Ruhe, Treffer, Sprung, Tod und Gehzyklus; die Hocke bleibt gesperrt', () => {
  const eintrag = manifest.figuren['pixel/00_nullpointer-exception'];
  assert.ok(eintrag, 'Manifesteintrag fehlt');
  const f = freigabeFuer(HEXFANG, eintrag);
  assert.equal(f.freigabe, 'geprueft', 'Freigabe über Sichtprüfung im Manifest');
  assert.deepEqual(f.rollen, { idle: [0, 1], luft: 3, treffer: 5, tod: 7 }, 'Hocke bleibt gesperrt');
  assert.match(eintrag.herkunftZellen, /idle: aus dem Seitenbild/, 'Ruhe nur aus dem Seitenbild');
  assert.match(eintrag.herkunftZellen, /^treffer, luft: .*2026-12-28/, 'Treffer und Sprung nur aus den neuen Bildern');
  assert.deepEqual(f.gehen, [0, 1, 2, 3, 4, 5, 6, 7], 'Gehzyklus ist freigegeben');
});
