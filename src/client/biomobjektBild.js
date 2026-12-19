import { biomobjektProfil, BIOMOBJEKTE_REGELN } from '../shared/config/bodenobjekte.js';

/* Bodenobjektfassung 9 (TODO 2.12d): Umrisse der übrigen Biomobjekte (Fuß bei y = 0, etwa 24 px hoch). */
const kristall = (ctx) => { for (const [x, h, b] of [[-6, 16, 5], [1, 24, 6], [8, 13, 4]]) { ctx.moveTo(x - b, 1); ctx.lineTo(x - b * 0.6, -h + 4); ctx.lineTo(x, -h); ctx.lineTo(x + b * 0.6, -h + 4); ctx.lineTo(x + b, 1); ctx.closePath(); } };
const riss = (ctx) => { ctx.moveTo(-4, 1); ctx.lineTo(-9, -12); ctx.lineTo(-2, -24); ctx.lineTo(6, -15); ctx.lineTo(3, 1); ctx.closePath(); };
const meteor = (ctx) => { ctx.moveTo(-12, 1); ctx.lineTo(-13, -8); ctx.lineTo(-6, -16); ctx.lineTo(5, -15); ctx.lineTo(12, -7); ctx.lineTo(11, 1); ctx.closePath(); };
const FORM = Object.freeze({
  duenen: (ctx) => { ctx.rect(-3, -22, 6, 23); ctx.rect(-11, -14, 4, 8); ctx.rect(-8, -8, 6, 3); ctx.rect(7, -17, 4, 9); ctx.rect(2, -10, 6, 3); },
  riff: (ctx) => { ctx.moveTo(9, -8); ctx.arc(0, -8, 9, 0, Math.PI * 2); for (let i = 0; i < 10; i += 1) { const w = (i / 10) * Math.PI * 2; ctx.moveTo(Math.cos(w) * 8, -8 + Math.sin(w) * 8); ctx.lineTo(Math.cos(w) * 14, -8 + Math.sin(w) * 14); } },
  tiefsee: (ctx) => { ctx.moveTo(10, -11); ctx.arc(0, -11, 10, 0, Math.PI * 2); for (let i = 0; i < 6; i += 1) { const w = (i / 6) * Math.PI * 2; ctx.rect(Math.cos(w) * 11 - 1.5, -11 + Math.sin(w) * 11 - 1.5, 3, 3); } },
  kosmos: (ctx) => { ctx.ellipse(0, -11, 7, 12, 0, 0, Math.PI * 2); ctx.rect(-9, -2, 18, 3); },
  schwebinseln: (ctx) => { ctx.rect(-5, -24, 10, 25); ctx.rect(-8, -26, 16, 4); ctx.rect(-8, -2, 16, 3); },
  burg: (ctx) => { ctx.ellipse(0, -9, 10, 10, 0, 0, Math.PI * 2); ctx.rect(-1, -24, 2, 6); },
  schlackeschmiede: (ctx) => { ctx.moveTo(-11, -16); ctx.lineTo(11, -16); ctx.lineTo(8, 1); ctx.lineTo(-8, 1); ctx.closePath(); ctx.rect(-13, -18, 26, 3); },
  kristallhoehle: kristall, kristallwald: kristall, kristallarchipel: kristall,
  surreal: riss, dimensionsriss: riss,
  planet_dschungel: meteor, planet_eis: meteor, planet_lava: meteor, planet_rost: meteor, planet_sand: meteor, planet_stein: meteor,
});
const kristallLicht = (ctx) => { ctx.moveTo(1, -20); ctx.lineTo(1, -6); };
const rissLicht = (ctx) => { ctx.moveTo(-3, -18); ctx.lineTo(1, -11); ctx.lineTo(-2, -5); };
const meteorLicht = (ctx) => { for (const [x, y] of [[-5, -9], [4, -10], [0, -4]]) { ctx.moveTo(x + 1.5, y); ctx.arc(x, y, 1.5, 0, Math.PI * 2); } };
const LICHT = Object.freeze({
  duenen: (ctx) => { ctx.moveTo(0, -25); ctx.arc(0, -25, 2, 0, Math.PI * 2); },
  riff: (ctx) => { ctx.moveTo(2.5, -8); ctx.arc(0, -8, 2.5, 0, Math.PI * 2); },
  tiefsee: (ctx) => { ctx.moveTo(3, -11); ctx.arc(0, -11, 3, 0, Math.PI * 2); },
  kosmos: (ctx) => { ctx.moveTo(0, -18); ctx.lineTo(0, -4); ctx.moveTo(-4, -11); ctx.lineTo(4, -11); },
  schwebinseln: (ctx) => { ctx.moveTo(-3, -18); ctx.quadraticCurveTo(0, -14, 3, -18); ctx.moveTo(-3, -10); ctx.quadraticCurveTo(0, -6, 3, -10); },
  burg: (ctx) => { ctx.moveTo(0, -24); ctx.lineTo(3, -28); },
  schlackeschmiede: (ctx) => { ctx.moveTo(-6, -17); ctx.quadraticCurveTo(0, -22, 6, -17); },
  kristallhoehle: kristallLicht, kristallwald: kristallLicht, kristallarchipel: kristallLicht,
  surreal: rissLicht, dimensionsriss: rissLicht,
  planet_dschungel: meteorLicht, planet_eis: meteorLicht, planet_lava: meteorLicht, planet_rost: meteorLicht, planet_sand: meteorLicht, planet_stein: meteorLicht,
});

/**
 * Zeichnet ein Biomobjekt (Bodenobjektfassung 5 und 7, ab 14 jedes Objekt aus `BIOMOBJEKTE_4`) im lokalen Koordinatensystem
 * des Fasses (Fuß bei y = 0, etwa 24 px hoch). Umriss in der Objektfarbe, darüber ein Leuchtzeichen in `licht`. Die `variante`
 * (0–2, aus dem Seed) ändert Größe und Farbnuance; der Fuß bleibt am Boden. Liefert `false`, wenn das Objekt kein Profil hat.
 */
export function zeichneBiomobjekt(ctx, biom, variante) {
  const profil = biomobjektProfil(biom);
  if (!profil) return false;
  const formKey = profil.form ?? biom;
  ctx.save();
  if (Number.isInteger(variante)) {
    const stufe = ((variante % BIOMOBJEKTE_REGELN.skalierung.length) + BIOMOBJEKTE_REGELN.skalierung.length) % BIOMOBJEKTE_REGELN.skalierung.length;
    if (stufe !== 1) {
      ctx.scale(BIOMOBJEKTE_REGELN.skalierung[stufe], BIOMOBJEKTE_REGELN.skalierung[stufe]);
      ctx.filter = `hue-rotate(${stufe === 0 ? -18 : 16}deg)`;
    }
  }
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#182932';
  ctx.fillStyle = profil.farbe;
  ctx.beginPath();
  if (formKey === 'eiswueste') {
    ctx.moveTo(-12, 1); ctx.lineTo(-7, -12); ctx.lineTo(2, -22);
    ctx.lineTo(11, -7); ctx.lineTo(8, 1); ctx.closePath();
  } else if (formKey === 'vulkan') {
    ctx.rect(-11, -5, 22, 7); ctx.rect(-5, -16, 10, 12); ctx.rect(-8, -19, 16, 4);
  } else if (formKey === 'fabrik') {
    // Druckkessel: liegender Zylinder mit Füßen und Ventil.
    ctx.ellipse(0, -10, 13, 9, 0, 0, Math.PI * 2);
    ctx.rect(-10, -2, 4, 3); ctx.rect(6, -2, 4, 3); ctx.rect(-2, -22, 4, 4);
  } else if (formKey === 'dschungel') {
    // Giftblüte: Stiel und fünf Blätter.
    ctx.rect(-1.5, -10, 3, 11);
    for (let i = 0; i < 5; i += 1) {
      const w = (i / 5) * Math.PI * 2;
      ctx.moveTo(0, -14); ctx.ellipse(Math.cos(w) * 6, -14 + Math.sin(w) * 6, 5, 3, w, 0, Math.PI * 2);
    }
  } else if (formKey === 'pilzwald') {
    // Sporenbovist: runde Kugel auf kurzem Fuß.
    ctx.rect(-4, -4, 8, 5);
    ctx.moveTo(12, -12); ctx.arc(0, -12, 12, 0, Math.PI * 2);
  } else if (formKey === 'tempelstadt') {
    // Runenstein: Stele mit schrägem Kopf.
    ctx.moveTo(-8, 1); ctx.lineTo(-7, -18); ctx.lineTo(0, -24); ctx.lineTo(7, -18); ctx.lineTo(8, 1); ctx.closePath();
  } else if (FORM[formKey]) {
    FORM[formKey](ctx);
  } else {
    ctx.rect(-11, -16, 22, 18); ctx.rect(-8, -21, 4, 5); ctx.rect(4, -21, 4, 5);
  }
  ctx.fill(); ctx.stroke();
  ctx.strokeStyle = profil.licht;
  ctx.beginPath();
  if (formKey === 'vulkan') {
    ctx.moveTo(-4, -22); ctx.quadraticCurveTo(-8, -25, -3, -29);
    ctx.moveTo(3, -22); ctx.quadraticCurveTo(7, -26, 3, -31);
  } else if (formKey === 'fabrik') {
    ctx.moveTo(-8, -10); ctx.lineTo(8, -10); ctx.moveTo(0, -22); ctx.lineTo(0, -28);
  } else if (formKey === 'dschungel') {
    ctx.arc(0, -14, 2.5, 0, Math.PI * 2);
  } else if (formKey === 'pilzwald') {
    for (const [x, y] of [[-5, -15], [3, -18], [5, -9], [-3, -7]]) { ctx.moveTo(x + 1.2, y); ctx.arc(x, y, 1.2, 0, Math.PI * 2); }
  } else if (formKey === 'tempelstadt') {
    ctx.moveTo(-3, -16); ctx.lineTo(3, -12); ctx.lineTo(-3, -8); ctx.moveTo(0, -5); ctx.lineTo(0, -2);
  } else if (LICHT[formKey]) {
    LICHT[formKey](ctx);
  } else {
    ctx.moveTo(3, -16); ctx.lineTo(-3, -9); ctx.lineTo(2, -9); ctx.lineTo(-3, -2);
  }
  ctx.stroke();
  ctx.restore();
  return true;
}

/**
 * Bodenobjektfassung 14: ein brennendes Objekt (`brennt` > 0) trägt eine Flamme — Flackern aus der Kennung, ohne eigenen
 * Zustand; ruhige Objekte zeichnen nichts. Vor dem Fass aufrufen (Koordinaten wie `zeichneBiomobjekt`).
 */
export function zeichneBrand(ctx, fass) {
  if (!(fass.brennt > 0)) return;
  const wackeln = ((fass.id ?? 0) * 7 + Math.floor(Date.now() / 90)) % 3;
  ctx.fillStyle = 'rgba(255, 140, 30, 0.92)';
  ctx.strokeStyle = '#8a2f10';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-5, -1);
  ctx.quadraticCurveTo(-6 - wackeln, -12, 0, -21 - wackeln * 2);
  ctx.quadraticCurveTo(6 + wackeln, -12, 5, -1);
  ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#ffd24a';
  ctx.beginPath();
  ctx.ellipse(0, -5, 2.5, 4.5, 0, 0, Math.PI * 2);
  ctx.fill();
}
