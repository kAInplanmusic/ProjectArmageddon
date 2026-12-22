/**
 * Besucher und Kamera (TODO 2.13): Ereignisse kommen zu Rundenbeginn, mitten in die Schusswiederholung. Gemessen am
 * 2026-12-22: Vom Auftritt (2,4 s) blieben danach nur rund 0,9 s, und zum Dealer fuhr die Kamera nie.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { TierBuehne } from '../src/client/tierBuehne.js';
import { KameraRegie } from '../src/client/kameraRegie.js';
import { Camera } from '../src/client/camera.js';

const schritte = (b, sekunden, besetzt) => { b.kameraBesetzt = besetzt; for (let i = 0; i < Math.round(sekunden * 60); i++) b.schritt({}, 1 / 60); };
const mitKamera = () => { const b = new TierBuehne(); b.kameraBesetzt = false; return b; };
const melde = (b, n) => b.ereignis('ereignis', { x: 700, y: 300, ...n });
const sprecher = b => b.blasen.map(q => q.wer);

test('Jeder Besucher holt die Kamera, auch der Dealer', () => {
  for (const n of [{ art: 'besucher_kommt', besucher: 'heiler', leben: 40 }, { art: 'blondine', ausgang: 'kuss' }, { art: 'heiler' }, { art: 'strickoma' },
    { art: 'yeti' }, { art: 'pilzschamanin' }, { art: 'schrotthaendler' }, { art: 'dealer', phase: 'angebot' }]) {
    const b = mitKamera();
    melde(b, n);
    schritte(b, 0.4, false);
    assert.equal(b.kameraAuftritt()?.x, 700, n.art);
  }
});

test('Ohne Kamera erscheint der Besucher sofort (Tests, Vorschau)', () => {
  const b = new TierBuehne();
  melde(b, { art: 'heiler' });
  assert.ok(b.kameraAuftritt());
});

test('Zeigt die Kamera noch den Schuss, wartet alles: Kamera, Sprechblase und Herzchen; danach läuft es ganz ab', () => {
  const b = mitKamera();
  melde(b, { art: 'heiler' });
  schritte(b, 3, true);
  assert.deepEqual([b.kameraAuftritt(), b.blasen.length, b.teilchen.length], [null, 0, 0]);
  schritte(b, 0.05, false);
  assert.ok(b.teilchen.some(t => t.art === 'herz' && t.leben > 0.9), 'frische Herzchen, wenn die Kamera losfährt');
  assert.deepEqual(sprecher(b), ['heiler']);
  schritte(b, 2.2, false);
  assert.ok(b.kameraAuftritt(), 'volle Zeit im Bild');
  schritte(b, 0.3, false);
  assert.equal(b.kameraAuftritt(), null);
});

test('Die Wiederholung beginnt erst nach dem Ereignis: Der Besucher ist nicht schon vorher losgelaufen', () => {
  const b = mitKamera();
  melde(b, { art: 'strickoma' });
  schritte(b, 0.1, false);
  schritte(b, 1.5, true);
  assert.equal(b.kameraAuftritt(), null);
});

test('Nach 5 s hält kein Schuss den Besucher mehr auf', () => {
  const b = mitKamera();
  melde(b, { art: 'strickoma' });
  schritte(b, 5.1, true);
  assert.ok(b.kameraAuftritt());
});

test('Wirkung des alten und Ankunft des neuen Besuchers: nacheinander, beide mit voller Zeit', () => {
  const b = mitKamera();
  melde(b, { art: 'strickoma', x: 300 });
  melde(b, { art: 'besucher_kommt', besucher: 'heiler', x: 1500, leben: 40 });
  schritte(b, 1, false);
  assert.equal(b.kameraAuftritt().x, 300);
  assert.deepEqual(sprecher(b), ['strickoma']);
  schritte(b, 2, false);
  assert.equal(b.kameraAuftritt().x, 1500);
  assert.ok(sprecher(b).includes('heiler'));
  schritte(b, 2.6, false);
  assert.equal(b.kameraAuftritt(), null);
});

test('Was in der Wartezeit passiert, gilt: Treffer kürzt das Leben, Tod und Abgang des Dealers streichen den Auftritt', () => {
  const balken = [];
  const ctx = new Proxy({}, { get: (_, n) => (n === 'measureText' ? () => ({ width: 40 }) : n === 'fillRect' ? (x, y, w) => balken.push(w) : () => {}), set: () => true });
  const kommt = { art: 'besucher_kommt', besucher: 'heiler', leben: 40 };
  const b = mitKamera();
  melde(b, kommt);
  melde(b, { art: 'besucher_treffer', besucher: 'heiler', leben: 10 });
  schritte(b, 0.4, false);
  b.zeichne(ctx);
  assert.equal(balken[1], 34 * 0.25);
  const tot = mitKamera();
  melde(tot, kommt);
  melde(tot, { art: 'besucher_tot', besucher: 'heiler' });
  const dealer = mitKamera();
  melde(dealer, { art: 'dealer', phase: 'angebot' });
  melde(dealer, { art: 'dealer', phase: 'weg' });
  for (const q of [tot, dealer]) { schritte(q, 1, false); assert.equal(q.kameraAuftritt(), null); }
});

test('Kameraregie: besetzt im Flug, frei in der Übersicht und wenn der Spieler die Kamera führt', () => {
  const r = new KameraRegie();
  const e = { karte: { b: 2000, h: 1000 }, schirm: { b: 1280, h: 720 }, rand: { l: 0, r: 0, o: 0, u: 0 }, pad: { halb: 10, oben: 20, unten: 10 },
    zoomMax: 4, aktivId: 1, aktiv: { x: 300, y: 500, winkel: 0 }, gegner: [], geschosse: [], ansicht: { x: 300, y: 500, zoom: 1 } };
  r.schritt(1 / 60, e);
  assert.equal(r.besetzt, false);
  r.schritt(1 / 60, { ...e, geschosse: [{ x: 400, y: 400 }] });
  assert.equal(r.besetzt, true);
  r.uebersteuere();
  assert.equal(r.besetzt, false);
});

test('Besucher auf hohem Gipfel: Die Kamera ragt so weit in den Himmel, dass Figur und Blase unter der Kopfleiste liegen', () => {
  const schirm = { b: 1280, h: 720 }, rand = { links: 0, rechts: 0, oben: 80, unten: 100 };
  const lauf = (y, oben, karte = { b: 4000, h: 1500 }) => {
    const r = new KameraRegie();
    const k = new Camera({ mapBreite: karte.b, mapHoehe: karte.h, schirmBreite: schirm.b, schirmHoehe: schirm.h, zoom: 1 });
    k.setzeRand(rand);
    k.setzeAnsicht(1000, 700, 1);
    for (let i = 0; i < 240; i++) {
      const aus = r.schritt(1 / 60, { karte, schirm, rand, pad: { halb: 10, oben: 20, unten: 10 }, zoomMax: 4, aktivId: 1, aktiv: { x: 1000, y: 700, winkel: 0 },
        gegner: [], geschosse: [], ansicht: k.ansicht(), tier: { x: 1000, y, zoom: 1, oben }, himmel: k.himmel });
      k.setzeHimmelZiel(aus.himmel);
      k.setzeAnsicht(aus.x, aus.y, aus.zoom);
      k.schritt();
    }
    const t = k.transformation();
    return { kopf: (y - oben) * t.skalierung + t.versatzY, rand: t.versatzY };
  };
  const hoch = lauf(100, 185);
  assert.ok(hoch.kopf >= rand.oben - 2, `Oberkante der Blase bei ${hoch.kopf}`);
  assert.ok(hoch.rand <= schirm.h * 0.35 + 1, 'gedeckelt');
  assert.ok(lauf(100, 0).rand <= 0.5, 'andere Auftritte enden wie bisher an der Kartenoberkante');
  assert.ok(lauf(100, 185, { b: 1200, h: 700 }).kopf >= rand.oben - 2, 'kleine Karte, die ganz ins Bild passt');
  assert.ok(lauf(900, 185).rand <= 0.5, 'tief auf der Karte kein Überstehen');
});
