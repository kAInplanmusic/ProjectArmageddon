// Audit 2026-11-17: Sichtgeprüft defekte Sprite-Zellen müssen im Manifest gesperrt sein,
// damit der Renderer sie nie zeigt (Fallback: prozedurale Animation).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freigabeFuer } from '../src/client/figurSheets.js';

const manifest = JSON.parse(readFileSync(new URL('../src/client/assets/sprite-sheets/manifest.json', import.meta.url), 'utf8'));

const ERWARTET = {
  'datacult/02_chrome-code-shifter': 2,
  'datacult/20_buffer-flow-swarm': 2,
  'pirates/11_sniper-marie': 7,
};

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

test('pixel/00_nullpointer-exception: Tod-Rolle und Gehzyklus, sonst nichts', () => {
  const eintrag = manifest.figuren['pixel/00_nullpointer-exception'];
  assert.ok(eintrag, 'Manifesteintrag fehlt');
  const f = freigabeFuer(HEXFANG, eintrag);
  assert.equal(f.freigabe, 'geprueft', 'Freigabe über Sichtprüfung im Manifest');
  assert.deepEqual(f.rollen, { tod: 7 }, 'Außer Tod keine Rolle im Blatt');
  assert.deepEqual(f.gehen, [0, 1, 2, 3, 4, 5, 6, 7], 'Gehzyklus ist freigegeben');
});
