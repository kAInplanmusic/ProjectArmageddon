/**
 * Web-Zugang: Anmelde- und Registrierfenster sowie Passwortwechsel (docs/zugang-www.md).
 *
 * Barrierefreiheit: echte `<form>`/`<label>`, `role="dialog"` mit `aria-modal`, Fehler in `role="alert"`,
 * Fokus im Fenster, der Rest der Seite ist `inert`, solange es offen ist. Die Klicks hier gelten für die
 * Musik als Nutzergeste (Autoplay-Regel, `musik.js`): Das Titellied startet mit dem ersten Klick.
 */
import { fehlerText, pruefeRegistrierung, ruf } from './webApi.js';

const CSS = `
.pa-web-deck{position:fixed;inset:0;z-index:99999;display:flex;background:radial-gradient(ellipse at 30% 20%,rgba(124,252,0,.08),transparent 55%),radial-gradient(ellipse at 80% 90%,rgba(255,77,0,.09),transparent 55%),rgba(10,12,15,.96);color:var(--ink);font:16px var(--font);padding:1rem;overflow:auto}
.pa-web-karte{margin:auto;width:100%;max-width:26rem;box-sizing:border-box;background:radial-gradient(ellipse at 50% -15%,rgba(124,252,0,.14),transparent 65%),linear-gradient(180deg,#1e241d,#12161a 70%);border:1px solid var(--lime-dim);border-radius:var(--radius-l);padding:1.2rem 1.4rem 1rem;box-shadow:0 0 50px rgba(124,252,0,.12),var(--schatten-l)}
.pa-web-logo{width:110px;aspect-ratio:660/860;margin:0 auto .4rem;background:url('/logo.webp') center/contain no-repeat}
.pa-web-karte h2{margin:0 0 .6rem;font:400 2rem/1 var(--font-display);letter-spacing:.08em;color:var(--lime);text-align:center}
.pa-web-karte label{display:block;margin:.6rem 0 .2rem;font-size:.95rem}
.pa-web-karte input{display:block;width:100%;box-sizing:border-box;font:inherit;padding:.7rem;min-height:44px;border-radius:var(--radius-s);border:1px solid var(--panel-hi);background:#14181c;color:var(--ink-strong)}
.pa-web-karte button{font:inherit;min-height:44px;border-radius:var(--radius-m);border:1px solid var(--panel-edge);background:var(--verlauf-sekundaer);color:var(--ink);cursor:pointer;padding:.5rem .9rem}
.pa-web-karte button.pa-web-haupt{width:100%;margin-top:1rem;background:var(--verlauf-primaer);border-color:var(--lime-dim);color:var(--ink-on-accent);font:400 1.5rem/1.2 var(--font-display);letter-spacing:.06em}
.pa-web-karte button.pa-web-haupt:hover{background:var(--verlauf-primaer-hover)}
.pa-web-karte button.pa-web-gefahr,.pa-web-karte button.pa-web-gefahr:hover{background:#a3262b;border-color:#e5484d;color:#fff}
.pa-web-karte button.pa-web-link{background:none;border:0;text-decoration:underline;width:100%;margin-top:.4rem}
.pa-web-deck :focus-visible,.pa-web-leiste :focus-visible{outline:3px solid var(--gelb);outline-offset:2px}
.pa-web-fehler{min-height:1.4em;margin:.6rem 0 0;color:#ff9a9a;font-size:.95rem}
.pa-web-leiste{display:grid;gap:.6rem;font-size:15px}
.pa-web-leiste button{font:inherit;min-height:44px;border-radius:var(--radius-m);border:1px solid var(--panel-edge);background:var(--verlauf-sekundaer);color:var(--ink);cursor:pointer;padding:.3rem .9rem}
.pa-web-leiste button.pa-web-start{background:var(--verlauf-primaer);border-color:var(--lime-dim);color:var(--ink-on-accent);font:400 1.25rem/1.2 var(--font-display);letter-spacing:.06em}
.pa-web-leiste button[hidden]{display:none}
.pa-web-leiste input{font:inherit;width:11rem;max-width:100%;box-sizing:border-box;padding:.35rem .6rem;min-height:44px;border-radius:var(--radius-s);border:1px solid var(--panel-hi);background:#14181c;color:var(--ink-strong);-webkit-text-security:disc}
.pa-web-status{font-size:17px;color:var(--ink-strong)}
.pa-web-zeile{display:flex;flex-wrap:wrap;gap:.5rem;align-items:center}
.pa-web-profil{max-width:32rem}
.pa-web-profil h3{margin:1rem 0 .4rem;font:400 1.3rem/1.1 var(--font-display);letter-spacing:.04em;color:var(--lime)}
.pa-web-profil p{margin:.2rem 0}
.pa-web-profil h2,.pa-web-bio{overflow-wrap:anywhere}
.pa-web-bio{white-space:pre-line}
.pa-web-foto{width:96px;height:96px;flex:none;box-sizing:border-box;border:2px solid var(--lime-dim);border-radius:var(--radius-m);background:#14181c;object-fit:cover;display:grid;place-items:center;font:400 3rem/1 var(--font-display);color:var(--lime)}
.pa-web-rang{font-size:1.15rem;color:var(--ink-strong)}
.pa-web-zahlen{display:grid;grid-template-columns:repeat(auto-fill,minmax(8.5rem,1fr));gap:.4rem;margin:0}
.pa-web-zahlen>div{border:1px solid var(--panel-edge);border-radius:var(--radius-s);padding:.35rem .6rem}
.pa-web-zahlen dt{font-size:.85rem;color:var(--muted)}
.pa-web-zahlen dd{margin:0;color:var(--ink-strong);font-variant-numeric:tabular-nums}
.pa-web-besten{margin:0;padding-left:1.4rem}
.pa-web-profil details{margin-top:1rem}
.pa-web-profil summary{min-height:44px;display:flex;align-items:center;cursor:pointer;color:var(--lime)}
.pa-web-profil textarea,.pa-web-profil select{display:block;width:100%;box-sizing:border-box;font:inherit;padding:.6rem;min-height:44px;border-radius:var(--radius-s);border:1px solid var(--panel-hi);background:#14181c;color:var(--ink-strong)}
.rangliste-profil{font:inherit;color:inherit;background:none;border:0;padding:0;min-height:44px;text-align:left;text-decoration:underline;cursor:pointer}
.rangliste-zeile[data-eigen]{outline:2px solid var(--gelb);outline-offset:1px}
@media (max-height:520px){.pa-web-logo{display:none}}
`;

export function stilEinfuegen(doc = document) {
  if (doc.getElementById('pa-web-stil')) return;
  const s = doc.createElement('style'); s.id = 'pa-web-stil'; s.textContent = CSS; doc.head.appendChild(s);
}

const feld = (doc, id, beschriftung, art, auto, extra = {}) => {
  const w = doc.createDocumentFragment();
  const l = doc.createElement('label'); l.htmlFor = id; l.textContent = beschriftung;
  const i = doc.createElement('input'); i.id = id; i.name = id; i.type = art; i.autocomplete = auto; i.required = true;
  Object.assign(i, extra);
  w.append(l, i);
  return { w, i };
};

/** Setzt `inert` auf alle anderen Kinder von body (Hintergrund unbedienbar), gibt die Rücknahme zurück. */
export function sperreHintergrund(doc, ausser) {
  const liste = [...doc.body.children].filter(e => e !== ausser && !e.inert && e.tagName !== 'SCRIPT');
  for (const e of liste) e.inert = true;
  return () => { for (const e of liste) e.inert = false; };
}

/** Fenster über der Seite (Rahmen, Titel, Fehlerzeile); auch für das Profil (`webProfil.js`). */
export function fenster(doc, titel) {
  stilEinfuegen(doc);
  const deck = doc.createElement('div'); deck.className = 'pa-web-deck';
  const karte = doc.createElement('div'); karte.className = 'pa-web-karte';
  karte.setAttribute('role', 'dialog'); karte.setAttribute('aria-modal', 'true'); karte.setAttribute('aria-labelledby', 'pa-web-titel');
  const h = doc.createElement('h2'); h.id = 'pa-web-titel'; h.textContent = titel;
  const fehler = doc.createElement('p'); fehler.className = 'pa-web-fehler'; fehler.setAttribute('role', 'alert');
  const logo = doc.createElement('div'); logo.className = 'pa-web-logo'; logo.setAttribute('aria-hidden', 'true');
  karte.append(logo, h);
  deck.append(karte);
  doc.body.appendChild(deck);
  return { deck, karte, logo, h, fehler };
}

/**
 * Zeigt Login (mit Wechsel zu „Registrieren"). Löst mit dem Nutzer auf, sobald angemeldet.
 * @returns {Promise<object>} `nutzer` aus der Antwort
 */
export function zeigeAnmeldung(doc = document, rufFn = ruf) {
  return new Promise(fertig => {
    const f = fenster(doc, 'Anmelden');
    const frei = sperreHintergrund(doc, f.deck);
    let registrieren = false;

    const baue = () => {
      f.karte.replaceChildren(f.logo, f.h);
      const form = doc.createElement('form'); form.noValidate = true;
      let felder;
      if (!registrieren) {
        f.h.textContent = 'Anmelden';
        felder = { kennung: feld(doc, 'pa-kennung', 'Benutzername oder E-Mail', 'text', 'username', { autocapitalize: 'none', spellcheck: false }),
          passwort: feld(doc, 'pa-passwort', 'Passwort', 'password', 'current-password') };
      } else {
        f.h.textContent = 'Registrieren';
        felder = { email: feld(doc, 'pa-email', 'E-Mail', 'email', 'email', { autocapitalize: 'none' }),
          name: feld(doc, 'pa-name', 'Benutzername (frei wählbar)', 'text', 'username', { autocapitalize: 'none', spellcheck: false, maxLength: 20 }),
          passwort: feld(doc, 'pa-passwort', 'Passwort (mindestens 8 Zeichen)', 'password', 'new-password'),
          anmeldepasswort: feld(doc, 'pa-anmeldepasswort', 'Anmeldepasswort für die Registrierung', 'password', 'off') };
      }
      for (const x of Object.values(felder)) form.append(x.w);
      const haupt = doc.createElement('button'); haupt.type = 'submit'; haupt.className = 'pa-web-haupt'; haupt.textContent = registrieren ? 'Registrieren' : 'Anmelden';
      const wechsel = doc.createElement('button'); wechsel.type = 'button'; wechsel.className = 'pa-web-link';
      wechsel.textContent = registrieren ? 'Schon ein Konto? Anmelden' : 'Noch kein Konto? Registrieren';
      wechsel.onclick = () => { registrieren = !registrieren; baue(); };
      f.fehler.textContent = '';
      form.append(haupt, f.fehler, wechsel);
      form.onsubmit = async ev => {
        ev.preventDefault();
        const w = Object.fromEntries(Object.entries(felder).map(([k, x]) => [k, x.i.value]));
        if (registrieren) { const m = pruefeRegistrierung(w); if (m) { f.fehler.textContent = m; return; } }
        else if (!w.kennung.trim() || !w.passwort) { f.fehler.textContent = 'Bitte Benutzername oder E-Mail und Passwort eingeben.'; return; }
        haupt.disabled = true; f.fehler.textContent = '';
        let r;
        try { r = await rufFn(registrieren ? 'registrieren' : 'login', 'POST', w); } catch { r = { ok: false, daten: { fehler: 'Keine Verbindung. Bitte erneut versuchen.' } }; }
        haupt.disabled = false;
        if (!r.ok) { f.fehler.textContent = fehlerText(r, 'Anmeldung fehlgeschlagen.'); return; }
        frei(); f.deck.remove(); fertig(r.daten.nutzer);
      };
      f.karte.append(form);
      Object.values(felder)[0].i.focus();
    };
    baue();
  });
}

/** Kleines Fenster „Passwort ändern" (altes Passwort nötig). */
export function zeigePasswortDialog(doc = document, rufFn = ruf) {
  return new Promise(fertig => {
    const f = fenster(doc, 'Passwort ändern');
    const frei = sperreHintergrund(doc, f.deck);
    const form = doc.createElement('form'); form.noValidate = true;
    const a = feld(doc, 'pa-altes', 'Altes Passwort', 'password', 'current-password');
    const n = feld(doc, 'pa-neues', 'Neues Passwort (mindestens 8 Zeichen)', 'password', 'new-password');
    const haupt = doc.createElement('button'); haupt.type = 'submit'; haupt.className = 'pa-web-haupt'; haupt.textContent = 'Passwort ändern';
    const zu = doc.createElement('button'); zu.type = 'button'; zu.className = 'pa-web-link'; zu.textContent = 'Abbrechen';
    const ende = ok => { frei(); f.deck.remove(); fertig(ok); };
    zu.onclick = () => ende(false);
    f.deck.addEventListener('keydown', e => { if (e.key === 'Escape') ende(false); });
    form.append(a.w, n.w, haupt, f.fehler, zu);
    form.onsubmit = async ev => {
      ev.preventDefault();
      if (!a.i.value || n.i.value.length < 8) { f.fehler.textContent = 'Bitte das alte Passwort und ein neues mit mindestens 8 Zeichen eingeben.'; return; }
      haupt.disabled = true;
      let r; try { r = await rufFn('passwort-aendern', 'POST', { altes: a.i.value, neues: n.i.value }); } catch { r = { ok: false, daten: { fehler: 'Keine Verbindung.' } }; }
      haupt.disabled = false;
      if (!r.ok) { f.fehler.textContent = fehlerText(r, 'Passwort konnte nicht geändert werden.'); return; }
      ende(true);
    };
    f.karte.append(form);
    a.i.focus();
  });
}

/** Fenster „Konto löschen" (Passwort nötig, endgültig). Löst mit `true` auf, wenn das Konto weg ist. */
export function zeigeKontoLoeschen(doc = document, rufFn = ruf) {
  return new Promise(fertig => {
    const f = fenster(doc, 'Konto löschen');
    const frei = sperreHintergrund(doc, f.deck);
    const form = doc.createElement('form'); form.noValidate = true;
    const text = doc.createElement('p'); text.id = 'pa-loesch-hinweis';
    text.textContent = 'Name, E-Mail-Adresse, Statistik und dein Platz in der Rangliste werden endgültig gelöscht. Das lässt sich nicht rückgängig machen.';
    f.karte.setAttribute('aria-describedby', text.id);
    const p = feld(doc, 'pa-loesch-passwort', 'Passwort zur Bestätigung', 'password', 'current-password');
    const haupt = doc.createElement('button'); haupt.type = 'submit'; haupt.className = 'pa-web-haupt pa-web-gefahr'; haupt.textContent = 'Endgültig löschen';
    const zu = doc.createElement('button'); zu.type = 'button'; zu.className = 'pa-web-link'; zu.textContent = 'Abbrechen';
    const ende = ok => { frei(); f.deck.remove(); fertig(ok); };
    zu.onclick = () => ende(false);
    f.deck.addEventListener('keydown', e => { if (e.key === 'Escape') ende(false); });
    form.append(text, p.w, haupt, f.fehler, zu);
    form.onsubmit = async ev => {
      ev.preventDefault();
      if (!p.i.value) { f.fehler.textContent = 'Bitte das Passwort eingeben.'; return; }
      haupt.disabled = true;
      let r; try { r = await rufFn('konto-loeschen', 'POST', { passwort: p.i.value }); } catch { r = { ok: false, daten: { fehler: 'Keine Verbindung.' } }; }
      haupt.disabled = false;
      if (!r.ok) { f.fehler.textContent = fehlerText(r, 'Konto konnte nicht gelöscht werden.'); return; }
      ende(true);
    };
    f.karte.append(form);
    p.i.focus();
  });
}
