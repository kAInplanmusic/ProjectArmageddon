/**
 * Profilfenster der Webseite (docs/zugang-www.md, EndSSOT 6.2 KONTO-2/3): Foto, Biografie, angepinnte Einheit und die
 * Kennzahlen aus der Nutzerdatenbank. Das eigene Profil ist bearbeitbar, fremde sind nur lesbar. Alle Zahlen kommen vom
 * Server; fremder Text landet ausschließlich per `textContent` in der Seite.
 *
 * Das Foto berechnet der Browser neu (quadratisch, 256 px, JPEG). Damit verlassen Aufnahmeort und andere Bilddaten das Gerät nicht.
 */
import { factionsWithSprites, spriteUrl } from './roster.js';
import { getCharacter } from '../shared/config/factions.js';
import { getWeapon } from '../shared/config/weapons.js';
import { API, fehlerText, ruf } from './webApi.js';
import { fenster, sperreHintergrund } from './webAnmeldung.js';

export const BIO_MAX = 280;
const FOTO_PX = 256;

const zahl = w => new Intl.NumberFormat('de-DE').format(Math.round(Number(w) || 0));
const anteil = (a, b) => (b > 0 ? `${Math.round((a / b) * 100)} %` : '—');

/** Kennzahlen als Paare [Beschriftung, Text] in Anzeigereihenfolge. */
export function kennzahlen(stat = {}) {
  const s = k => Number(stat[k]) || 0;
  return [
    ['Partien', zahl(s('partien'))],
    ['Siege', `${zahl(s('siege'))} (${anteil(s('siege'), s('partien'))})`],
    ['Niederlagen', zahl(s('niederlagen'))],
    ['Unentschieden', zahl(s('unentschieden'))],
    ['Schaden', zahl(s('schaden'))],
    ['Kills', zahl(s('kills'))],
    ['Tode', zahl(s('tode'))],
    ['Schüsse', zahl(s('schuesse'))],
    ['Trefferquote', anteil(s('treffer'), s('schuesse'))],
    ['Selbsttreffer', zahl(s('selbsttreffer'))],
    ['Sprünge', zahl(s('spruenge'))],
  ];
}

/** Die `n` Einträge mit dem meisten Schaden: `[[id, werte], …]`. */
export function bestenNachSchaden(werte, n = 5) {
  return Object.entries(werte ?? {}).filter(([, w]) => (w?.schaden ?? 0) > 0)
    .sort((a, b) => b[1].schaden - a[1].schaden || a[0].localeCompare(b[0])).slice(0, n);
}

/** Mittiger quadratischer Ausschnitt eines Bildes. */
export function ausschnitt(breite, hoehe) {
  const kante = Math.min(breite, hoehe);
  return { x: Math.floor((breite - kante) / 2), y: Math.floor((hoehe - kante) / 2), kante };
}

/** Rechnet eine gewählte Bilddatei in ein kleines JPEG um (`data:`-Adresse). Wirft bei unlesbaren Dateien. */
async function verkleinereFoto(datei, doc) {
  const url = URL.createObjectURL(datei);
  try {
    const bild = new Image();
    bild.src = url;
    await bild.decode();
    const a = ausschnitt(bild.naturalWidth, bild.naturalHeight);
    const flaeche = doc.createElement('canvas');
    flaeche.width = FOTO_PX; flaeche.height = FOTO_PX;
    const ctx = flaeche.getContext('2d');
    ctx.fillStyle = '#14181c'; ctx.fillRect(0, 0, FOTO_PX, FOTO_PX); // durchsichtige Bilder: dunkler Grund statt Schwarz
    ctx.drawImage(bild, a.x, a.y, a.kante, a.kante, 0, 0, FOTO_PX, FOTO_PX);
    for (const guete of [0.85, 0.7, 0.5]) {
      const daten = flaeche.toDataURL('image/jpeg', guete);
      if (daten.length < 75_000) return daten;
    }
    throw new Error('Das Bild ist zu groß.');
  } finally { URL.revokeObjectURL(url); }
}

/** Adresse des Profilbilds; die Zeitmarke macht ein geändertes Bild sofort sichtbar. */
export const fotoUrl = p => (p?.foto ? `${API}/foto?id=${encodeURIComponent(p.id)}&v=${encodeURIComponent(p.foto)}` : null);

/**
 * Öffnet ein Profil. Ohne `id` das eigene.
 * @returns {Promise<{abgemeldet: boolean}>} löst beim Schließen auf
 */
export function zeigeProfil(doc = document, { id = null, rufFn = ruf } = {}) {
  const el = (tag, eig = {}, ...kinder) => { const e = doc.createElement(tag); Object.assign(e, eig); e.append(...kinder); return e; };
  return new Promise(fertig => {
    const vorher = doc.activeElement;
    const f = fenster(doc, 'Profil');
    f.karte.classList.add('pa-web-profil');
    f.logo.remove();
    const frei = sperreHintergrund(doc, f.deck);
    const ende = abgemeldet => { frei(); f.deck.remove(); vorher?.focus?.(); fertig({ abgemeldet }); };
    f.deck.addEventListener('keydown', e => { if (e.key === 'Escape') ende(false); });
    const zu = el('button', { type: 'button', className: 'pa-web-link', textContent: 'Schließen' });
    zu.onclick = () => ende(false);
    const inhalt = el('div', { textContent: 'Lade …' });
    f.fehler.textContent = '';
    f.karte.append(inhalt, f.fehler, zu);
    zu.focus();

    const sende = async (pfad, koerper) => {
      let r; try { r = await rufFn(pfad, 'POST', koerper); } catch { r = { ok: false, daten: { fehler: 'Keine Verbindung.' } }; }
      if (r.status === 401) { ende(true); return false; }
      f.fehler.textContent = r.ok ? '' : fehlerText(r, 'Konnte nicht gespeichert werden.');
      return r.ok;
    };

    async function laden() {
      let r; try { r = await rufFn(id ? `profil?id=${encodeURIComponent(id)}` : 'profil'); } catch { r = { ok: false, daten: { fehler: 'Keine Verbindung.' } }; }
      if (r.status === 401) return ende(true);
      if (!r.ok) { inhalt.textContent = ''; f.fehler.textContent = fehlerText(r, 'Profil konnte nicht geladen werden.'); return undefined; }
      return zeichne(r.daten.profil);
    }

    function zeichne(p) {
      const einheit = getCharacter(p.einheit);
      const bildUrl = fotoUrl(p) ?? spriteUrl(einheit);
      f.h.textContent = p.name;
      const bild = bildUrl ? el('img', { src: bildUrl, alt: p.foto ? `Profilbild von ${p.name}` : '', width: 96, height: 96, className: 'pa-web-foto' })
        : el('div', { className: 'pa-web-foto', textContent: [...p.name][0]?.toUpperCase() ?? '?' });
      const rang = el('p', { className: 'pa-web-rang', textContent: p.platz ? `Platz ${p.platz} · ${zahl(p.elo)} Elo` : `Noch ohne Rang · ${zahl(p.elo)} Elo` });
      const seit = el('p', { className: 'muted', textContent: p.seit ? `Dabei seit ${new Date(p.seit).toLocaleDateString('de-DE')}` : '' });
      const teile = [el('div', { className: 'pa-web-zeile' }, bild, el('div', {}, rang, seit))];
      if (p.bio) teile.push(el('p', { className: 'pa-web-bio', textContent: p.bio }));

      const abschnitt = (titel, ...kinder) => teile.push(el('h3', { textContent: titel }), ...kinder);
      if (einheit) {
        const w = p.stat?.einheiten?.[einheit.id];
        const url = spriteUrl(einheit);
        abschnitt(p.angepinnteEinheit ? 'Angepinnte Einheit' : 'Stärkste Einheit', el('div', { className: 'pa-web-zeile' },
          ...(url ? [el('img', { src: url, alt: '', width: 64, height: 64 })] : []),
          el('div', {}, el('b', { textContent: einheit.name }), el('div', { className: 'muted', textContent: w ? `${zahl(w.schaden)} Schaden · ${zahl(w.kills)} Kills · ${zahl(w.einsaetze)} Einsätze` : 'Noch nicht eingesetzt' }))));
      }
      const dl = el('dl', { className: 'pa-web-zahlen' });
      for (const [k, w] of kennzahlen(p.stat)) dl.append(el('div', {}, el('dt', { textContent: k }), el('dd', { textContent: w })));
      abschnitt('Kennzahlen', dl);
      const liste = (werte, name) => {
        const ol = el('ol', { className: 'pa-web-besten' });
        for (const [kennung, w] of bestenNachSchaden(werte)) ol.append(el('li', {}, `${name(kennung) ?? kennung}: ${zahl(w.schaden)} Schaden`));
        return ol;
      };
      const waffen = liste(p.stat?.waffen, k => getWeapon(k)?.displayName); const einheiten = liste(p.stat?.einheiten, k => getCharacter(k)?.name);
      if (waffen.childElementCount) abschnitt('Beste Waffen', waffen);
      if (einheiten.childElementCount) abschnitt('Beste Einheiten', einheiten);
      if (p.eigen) teile.push(bearbeiten(p));
      inhalt.replaceChildren(...teile);
      if (!f.deck.contains(doc.activeElement)) zu.focus(); // nach dem Speichern: Fokus bleibt im Fenster (Escape, Tab)
    }

    function bearbeiten(p) {
      const bio = el('textarea', { id: 'pa-bio', rows: 3, maxLength: BIO_MAX, value: p.bio });
      const wahl = el('select', { id: 'pa-einheit' }, el('option', { value: '', textContent: 'Automatisch (Einheit mit dem meisten Schaden)' }));
      for (const fr of factionsWithSprites()) {
        wahl.append(el('optgroup', { label: fr.name ?? fr.label ?? fr.id }, ...fr.characters.map(c => el('option', { value: c.id, textContent: c.name }))));
      }
      wahl.value = p.angepinnteEinheit ?? '';
      const datei = el('input', { id: 'pa-foto', type: 'file', accept: 'image/*' });
      const weg = el('button', { type: 'button', textContent: 'Foto entfernen', hidden: !p.foto });
      const speichern = el('button', { type: 'submit', className: 'pa-web-haupt', textContent: 'Speichern' });
      const form = el('form', { noValidate: true },
        el('label', { htmlFor: 'pa-bio', textContent: `Über mich (höchstens ${BIO_MAX} Zeichen)` }), bio,
        el('label', { htmlFor: 'pa-einheit', textContent: 'Angepinnte Einheit' }), wahl,
        el('label', { htmlFor: 'pa-foto', textContent: 'Profilfoto' }), datei, weg, speichern,
        el('p', { className: 'muted', textContent: 'Name, Foto, Text und Kennzahlen sehen alle angemeldeten Spieler. Deine E-Mail-Adresse sieht niemand.' }));
      weg.onclick = async () => { weg.disabled = true; if (await sende('foto', { bild: null })) await laden(); else weg.disabled = false; };
      form.onsubmit = async ev => {
        ev.preventDefault();
        speichern.disabled = true;
        let ok = true;
        if (datei.files?.[0]) {
          let daten = null;
          try { daten = await verkleinereFoto(datei.files[0], doc); } catch { f.fehler.textContent = 'Dieses Bild lässt sich nicht lesen. Bitte ein anderes wählen.'; }
          ok = daten !== null && await sende('foto', { bild: daten });
        }
        if (ok) ok = await sende('profil', { bio: bio.value, angepinnteEinheit: wahl.value || null });
        if (ok) { details.open = false; await laden(); f.fehler.textContent = ''; } else speichern.disabled = false;
      };
      const details = el('details', {}, el('summary', { textContent: 'Profil bearbeiten' }), form);
      return details;
    }

    void laden();
  });
}
