/**
 * Intro beim ersten Besuch: die Ananas-Granate zündet (10 s), dann liegt das Menü frei.
 * Eigener Einstieg in `index.html` wie `bauinfo.js`. Es läuft stumm (Browser verbieten Ton ohne Klick),
 * lässt sich mit „Ton an“ hörbar machen und jederzeit überspringen (Knopf oder Escape).
 *
 * Es läuft nicht: nach dem ersten Mal, bei „reduzierte Bewegung“, ohne Speicher im Browser (sonst käme es
 * jedes Mal wieder) und in ferngesteuerten Browsern (`navigator.webdriver`), deren Abläufe es verdecken würde.
 */
export const INTRO_MERKER = 'pa-intro-gesehen';
/** Notausgang, falls das Video hängt (Laufzeit 10 s). */
const FRIST_MS = 15_000;

export function introFaellig(umgebung = globalThis) {
  try {
    if (umgebung.navigator?.webdriver) return false;
    if (umgebung.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
    return Boolean(umgebung.localStorage) && !umgebung.localStorage.getItem(INTRO_MERKER);
  } catch {
    return false;
  }
}

function knopf(doc, text, beimKlick) {
  const el = doc.createElement('button');
  el.type = 'button';
  el.textContent = text;
  el.style.cssText = 'font:600 1rem/1 system-ui,sans-serif;padding:12px 18px;min-height:44px;border-radius:6px;'
    + 'border:1px solid #666e78;background:#1b1f24;color:#f2f5f9;cursor:pointer';
  el.addEventListener('click', beimKlick);
  return el;
}

export function zeigeIntro(doc = globalThis.document) {
  if (!introFaellig()) return null;
  try { localStorage.setItem(INTRO_MERKER, '1'); } catch { return null; }

  const huelle = doc.createElement('div');
  huelle.id = 'pa-intro';
  huelle.setAttribute('role', 'dialog');
  huelle.setAttribute('aria-modal', 'true');
  huelle.setAttribute('aria-label', 'Intro');
  huelle.style.cssText = 'position:fixed;inset:0;z-index:10000;background:#000;display:flex;align-items:center;justify-content:center';

  const video = doc.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.style.cssText = 'width:100%;height:100%;object-fit:contain';
  video.src = new URL('./assets/design/intro-granate.mp4', import.meta.url).href;

  const leiste = doc.createElement('div');
  leiste.style.cssText = 'position:absolute;right:16px;bottom:16px;display:flex;gap:8px';

  let frist = 0;
  const ende = () => {
    clearTimeout(frist);
    doc.removeEventListener('keydown', taste, true);
    video.pause();
    huelle.remove();
  };
  // Während des Intros erreicht keine Taste das Menü dahinter.
  const taste = (ereignis) => {
    ereignis.stopPropagation();
    if (ereignis.key === 'Escape') ende();
  };
  const ton = knopf(doc, 'Ton an', () => { video.muted = false; ton.remove(); });
  const weiter = knopf(doc, 'Überspringen', ende);
  leiste.append(ton, weiter);
  huelle.append(video, leiste);
  doc.body.append(huelle);
  doc.addEventListener('keydown', taste, true);
  video.addEventListener('ended', ende);
  video.addEventListener('error', ende);
  frist = setTimeout(ende, FRIST_MS);
  video.play().catch(ende);
  weiter.focus();
  return huelle;
}

if (typeof document !== 'undefined') zeigeIntro(document);
