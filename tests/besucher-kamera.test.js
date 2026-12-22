/**
 * Besucher und Kamera (TODO 2.13): Ereignisse kommen zu Rundenbeginn, mitten in die Schusswiederholung. Gemessen am
 * 2026-12-22: Vom Auftritt (2,4 s) blieben danach nur rund 0,9 s, und zum Dealer fuhr die Kamera nie.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { TierBuehne } from '../src/client/tierBuehne.js';
import { KameraRegie } from '../src/client/kameraRegie.js';

const schritte = (b, sekunden, besetzt) => { b.kameraBesetzt = besetzt; for (let i = 0; i < Math.round(sekunden * 60); i++) b.schritt({}, 1 / 60); };

test('Jeder Besucher holt die Kamera, auch der Dealer', () => {
  for (const n of [{ art: 'besucher_kommt', besucher: 'heiler', leben: 40 }, { art: 'blondine', ausgang: 'kuss' }, { art: 'heiler' }, { art: 'strickoma' },
    { art: 'yeti' }, { art: 'pilzschamanin' }, { art: 'schrotthaendler' }, { art: 'dealer', phase: 'angebot' }]) {
    const b = new TierBuehne();
    b.ereignis('ereignis', { ...n, x: 700, y: 300 });
    assert.equal(b.kameraAuftritt()?.x, 700, n.art);
  }
  const weg = new TierBuehne();
  weg.ereignis('ereignis', { art: 'dealer', phase: 'weg' });
  assert.equal(weg.kameraAuftritt(), null, 'der Abgang des Dealers holt sie nicht');
});

test('Zeigt die Kamera noch den Schuss, wartet der Auftritt samt Sprechblase und läuft danach ganz ab', () => {
  const b = new TierBuehne();
  b.ereignis('ereignis', { art: 'heiler', x: 700, y: 300 });
  const voll = b.kameraAuftritt().dauer, blase = b.blasen[0].rest;
  schritte(b, 3, true);
  assert.equal(b.kameraAuftritt().rest, voll);
  assert.equal(b.blasen[0].rest, blase);
  schritte(b, voll - 0.1, false);
  assert.ok(b.kameraAuftritt(), 'volle Zeit im Bild');
  schritte(b, 0.2, false);
  assert.equal(b.kameraAuftritt(), null);
});

test('Das Warten hat Grenzen: höchstens 5 s, und ein schon gezeigter Besucher wartet nicht auf den nächsten Schuss', () => {
  const b = new TierBuehne();
  b.ereignis('ereignis', { art: 'strickoma', x: 700, y: 300 });
  schritte(b, 5 + 2.4 + 0.2, true);
  assert.equal(b.kameraAuftritt(), null);
  const c = new TierBuehne();
  c.ereignis('ereignis', { art: 'strickoma', x: 700, y: 300 });
  schritte(c, 0.6, false);
  schritte(c, 2, true);
  assert.equal(c.kameraAuftritt(), null);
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
