/**
 * Laufvorhersage auf Eis (Biomregel 16): Der Client rechnet Anlauf und Ausrutschen mit derselben Formel wie der Motor vor.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { LaufVorhersage, reibungAus } from '../src/client/laufVorhersage.js';
import { gehSchritt, glaetteSchwung, klassenTempo } from '../src/engine/systems/bewegungSystem.js';
import { PLAYER_HALF_HEIGHT } from '../src/shared/config/player.js';
import { GLAETTE } from '../src/shared/config/biomregeln.js';
import { KLASSEN_STANDARD } from '../src/shared/config/klassen-fassung.js';

const BODEN = 100;
const isSolid = (x, y) => y >= BODEN;
const y = BODEN - PLAYER_HALF_HEIGHT;
const eis = () => 0.12;
const umgebung = (tick, ms, reibungAn) => ({ isSolid, breite: 2000, jetzt: 1000 + ms, snapshotAt: 1000, klassen: KLASSEN_STANDARD, tick, reibungAn });
const figur = x => ({ entityId: 1, x, y, classId: 0, archetypeId: 0, sidegradeId: null });

test('Loslassen auf Eis: die Anzeige rutscht wie der Motor weiter, auf festem Boden steht sie', () => {
  const v = new LaufVorhersage();
  v.anzeige(figur(500), umgebung(10, 0, eis));
  v.setzeRichtung(0);
  v.anzeige(figur(503), umgebung(13, 0, eis)); // 3 px in 3 Takten = Schwung 1
  let x = 503; let schwung = 1;
  for (let i = 0; i < 6; i += 1) { schwung = glaetteSchwung(schwung, null, 0.12); x = gehSchritt({ isSolid, width: 2000 }, x, y, 1, schwung).x; }
  const lang = new LaufVorhersage();
  lang.anzeige(figur(500), umgebung(10, 0, eis));
  lang.anzeige(figur(503), umgebung(13, 0, eis));
  const pos = lang.anzeige(figur(503), umgebung(13, 100 + 1, eis)); // 6 Takte, geglättet
  assert.ok(pos.x > 503 && pos.x <= x + 1e-9, `rutscht bis höchstens zur Motorstelle (${pos.x} / ${x})`);

  const fest = new LaufVorhersage();
  fest.anzeige(figur(500), umgebung(10, 0, () => 1));
  fest.anzeige(figur(503), umgebung(13, 0, () => 1));
  const vorher = fest.anzeige(figur(503), umgebung(13, 5000, () => 1)).x;
  assert.ok(Math.abs(vorher - 503) < 1e-6, 'auf festem Boden kein Rutschen');
});

test('Anlauf auf Eis ist langsamer als Gehen auf festem Boden', () => {
  const weg = reibung => {
    const v = new LaufVorhersage();
    v.setzeRichtung(1);
    v.anzeige(figur(500), umgebung(10, 0, reibung));
    return v.anzeige(figur(500), umgebung(10, 150, reibung)).x - 500;
  };
  const aufEis = weg(eis); const aufErde = weg(() => 1);
  assert.ok(aufEis > 0 && aufEis < aufErde * 0.6, `${aufEis} gegen ${aufErde}`);
});

test('Ein Teleport zwischen zwei Snapshots gilt nicht als Schwung', () => {
  const v = new LaufVorhersage();
  v.anzeige(figur(500), umgebung(10, 0, eis));
  v.anzeige(figur(900), umgebung(13, 0, eis));
  assert.equal(v.anzeige(figur(900), umgebung(13, 150, eis)).x, 900);
});

test('Ohne Stoffkarte gibt es keine Reibung; die Formel hält das Tempo und klingt ab', () => {
  assert.equal(reibungAus(null), null);
  const tempo = klassenTempo(0, 0, null, KLASSEN_STANDARD);
  assert.equal(glaetteSchwung(0, tempo, 0.1), tempo * GLAETTE.anlauf);
  assert.ok(glaetteSchwung(1, null, 0.1) < 1);
});
