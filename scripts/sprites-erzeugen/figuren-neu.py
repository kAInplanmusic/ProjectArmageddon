#!/usr/bin/env python3
"""Aktions- und Gehblätter neu erzeugen (openai/gpt-image-2 über Replicate oder Together) — mit fester Kostensperre.

Aufruf:  python3 scripts/sprites-erzeugen/figuren-neu.py --ziel ROH --limit 5 xeno/00_sgt-acid-xeno:aktion,walk ...

Der Schlüssel kommt nur aus der Umgebung (`REPLICATE_API_TOKEN` bzw. `TOGETHERAI_TOKEN`). Jeder Auftrag wird VOR dem Absenden in `ROH/kosten.json`
gebucht; würde die Summe das Limit übersteigen, endet der Lauf. Es gibt keine stillen Wiederholungen: Ein
Fehlschlag bleibt gebucht, weil der Anbieter ihn berechnet haben kann. Vorhandene Rohbilder werden nie neu gekauft.
Schneiden und Freigabe sind eigene Schritte (`schneide.py`, Sichtprüfung im Manifest).
"""
import argparse, base64, io, json, os, sys, threading, time, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
from prompts import AKTION, EMOTION, WALK, ZUSTAND  # noqa: E402

WURZEL = Path(__file__).resolve().parents[2]
MODELL = 'openai/gpt-image-2'
PREIS = {'low': 0.012, 'medium': 0.047, 'high': 0.128}  # Dollar je Bild, Replicate-Modellseite 2026-12-27
VIERBEINER = (' The character is a FOUR-LEGGED animal: it stays on all fours in every cell (never upright) and keeps its species;'
              ' in the walk the diagonal leg pairs swing together.')
OHNE_BEINE = ' The character has NO walking legs: never add legs or feet; keep its lower body exactly as in the reference.'
BAUPLAN = {
    'biped': '', 'quadruped': VIERBEINER, 'hover': OHNE_BEINE + ' It hovers instead of standing.', 'serpentine': OHNE_BEINE,
    'tracked': OHNE_BEINE + ' It is a VEHICLE without a face or arms: show the poses by tilting, compressing the suspension,'
               ' lifting off, damage and, when defeated, a broken wreck with the turret hanging down.',
    'avian': ' The character is a BIRD: wings instead of arms, never a human body.',
    'arachnid': ' The character is a SPIDER with all its legs: never a human body; defeated means lying on its back, legs curled.',
    'swarm': ' The character is a SWARM of the same flying creatures: draw only the swarm, never a human; defeated means all'
             ' of them lying on the ground.',
}
TREUE = (' Keep the head, face, mask or helmet of the reference in EVERY cell, also when hurt or defeated: never reveal or add a'
         ' human face. Same colors in every cell. No water, no ground, no dust, no splashes, no effects. Each pose stays'
         ' completely inside its own cell with a wide margin.')
ENTWURF = ('Original character design for a 2D cartoon video game, bold clean dark outlines, detailed cel shading, crisp. EXACTLY TWO'
           ' full-body views of the SAME character side by side with a wide gap: LEFT a three-quarter front view facing right,'
           ' RIGHT a strict side view profile facing right. Same size, feet on the same baseline, unarmed, nothing held, no text,'
           ' no ground, no shadow, no effects, solid pure bright green (#00FF00) background. Avoid green on the character. ')
FIGUREN_ENTWURF = {  # neue Gestalt, bewusst ohne das alte Bild als Vorlage (Auftrag 2026-12-27)
    'xeno/00_sgt-acid-xeno': 'A sinister, menacing alien trooper with skin like DARK glossy pearlescent car lacquer: near-black base with an'
        ' iridescent oil-slick mother-of-pearl shimmer in deep violet, magenta, petrol blue and dull gold. Heavy hunched muscular'
        ' upright body on two strong legs with broad three-toed feet, a short round smooth head with heavy angry brows, two narrow'
        ' slanted glowing amber eyes and a wide cruel grin with small sharp teeth, a row of round bumps along the back. INSTEAD OF'
        ' ARMS it has two thick flexible ribbed stalks at the shoulders, each ending in one LARGE round dark suction cup with a'
        ' deep magenta inside. No hands, no fingers, no claws, no blades. Grim, dark mood.',
    'beasts/00_pikamon': 'A sinister, dark, ferocious four-legged electric lynx-like beast standing on all fours, head lowered, snarling with bared'
        ' fangs, scarred burnt-orange fur with heavy jagged black stripes and black legs, broad cat muzzle, tufted black lynx ears laid'
        ' back, big claws, narrow glowing ice-blue eyes, glowing blue lightning veins in the fur, no cheek spots. Its trademark is'
        ' ONE SINGLE extremely long thick prehensile tail, several times longer than its body: it starts at the rump, sweeps up in one'
        ' open S-curve above the back and ends in a clearly visible free tip with a glowing blue tuft. The tail never closes into a'
        ' ring, never merges with itself, and there is only one tail in each view. Grim, dark mood.',
}
sperre = threading.Lock()
takt = threading.Lock()  # höchstens ein neuer Auftrag je 11 s (Replicate: 6 je Minute bei kleinem Guthaben)


def referenz(schluessel):
    """Seitenbild auf Schlüsselfarbe; grüne Figuren bekommen Magenta, alle anderen Grün."""
    im = Image.open(WURZEL / 'src/client/assets/characters-side' / f'{schluessel}.png').convert('RGBA')
    a = np.asarray(im).astype(int); f = a[a[..., 3] > 128]
    anteil = ((f[:, 1] > f[:, 0] * 1.15) & (f[:, 1] > f[:, 2] * 1.15) & (f[:, 1] > 60)).mean()
    magenta = bool(anteil > 0.08)
    bg = Image.new('RGBA', im.size, (255, 0, 255, 255) if magenta else (0, 255, 0, 255)); bg.alpha_composite(im)
    b = io.BytesIO(); bg.convert('RGB').resize((1024, 1024), Image.LANCZOS).save(b, 'PNG')
    return 'data:image/png;base64,' + base64.b64encode(b.getvalue()).decode(), magenta


def ruf(url, koerper=None):
    r = urllib.request.Request(url, json.dumps(koerper).encode() if koerper else None,
                               {'Authorization': 'Bearer ' + os.environ['REPLICATE_API_TOKEN'], 'Content-Type': 'application/json',
                                'User-Agent': 'figuren-neu/1.0'})
    return json.load(urllib.request.urlopen(r, timeout=90))


def together(text, bild, aus, entwurf, guete):
    """Dasselbe Modell über Together (Preis dort nicht veröffentlicht, gebucht wird der Replicate-Preis; Abschaltung 2027-01-04)."""
    koerper = {'model': MODELL, 'prompt': text, 'size': '1536x1024' if entwurf else '2048x1152', 'quality': guete, 'n': 1,
               **({'reference_images': [bild]} if bild else {})}
    r = urllib.request.Request('https://api.together.ai/v1/images/generations', json.dumps(koerper).encode(),
                               {'Authorization': 'Bearer ' + (os.environ.get('TOGETHER_API_KEY') or os.environ['TOGETHERAI_TOKEN']),
                                'Content-Type': 'application/json', 'User-Agent': 'figuren-neu/1.0'})
    d = json.load(urllib.request.urlopen(r, timeout=300))
    e = d['data'][0]
    aus.write_bytes(base64.b64decode(e['b64_json']) if e.get('b64_json') else urllib.request.urlopen(
        urllib.request.Request(e['url'], headers={'User-Agent': 'Mozilla/5.0'}), timeout=120).read())
    return f"{aus.name} ok (Together) {json.dumps({k: v for k, v in d.items() if k != 'data'})[:200]}"


def buche(ziel, limit, eintrag, preis):
    with sperre:
        buch = ziel / 'kosten.json'
        d = json.loads(buch.read_text()) if buch.exists() else {'summe': 0, 'posten': []}
        if d['summe'] + preis > limit:
            return False
        d['summe'] = round(d['summe'] + preis, 4); d['posten'].append({**eintrag, 'preis': preis})
        buch.write_text(json.dumps(d, indent=1, ensure_ascii=False)); return True


def storniere(ziel, eintrag):
    """Nur für Aufträge, die der Anbieter VOR der Annahme abgewiesen hat (kein Bild, keine Kosten)."""
    with sperre:
        buch = ziel / 'kosten.json'; d = json.loads(buch.read_text())
        i = next(i for i, x in enumerate(d['posten']) if all(x.get(k) == v for k, v in eintrag.items()))
        d['summe'] = round(d['summe'] - d['posten'].pop(i)['preis'], 4); buch.write_text(json.dumps(d, indent=1, ensure_ascii=False))


def erzeuge(auftrag, o):
    schluessel, art = auftrag
    aus = o.ziel / f"{schluessel.replace('/', '-')}__{art}.png"
    if aus.exists():
        return f'{aus.name} vorhanden'
    entwurf = art.startswith('entwurf')
    bild, magenta = (None, False) if entwurf else referenz(schluessel)
    text = ENTWURF + FIGUREN_ENTWURF[schluessel] if entwurf else {'aktion': AKTION, 'walk': WALK, 'zustand': ZUSTAND, 'emotion': EMOTION}[art] + TREUE
    bauplan = o.bauplan.get(schluessel, 'biped')
    if not entwurf:
        text += BAUPLAN[bauplan] + o.zusatz.get(schluessel, '')
    if magenta:
        text = text.replace('solid pure bright green (#00FF00) background', 'solid pure magenta (#FF00FF) background')
    posten = {'figur': schluessel, 'art': art, 'magenta': magenta}
    if not buche(o.ziel, o.limit, posten, PREIS[o.guete]):
        return f'{aus.name} NICHT erzeugt: Limit erreicht'
    if o.anbieter == 'together':
        try:
            return together(text, bild, aus, entwurf, o.guete)
        except urllib.error.HTTPError as e:
            if e.code in (400, 401, 402, 403, 404, 422, 429):
                storniere(o.ziel, posten)
            return f'{aus.name} ABGEWIESEN HTTP {e.code} {e.read()[:300].decode("utf8", "replace")}'
    try:
        with takt:
            time.sleep(11)
            d = ruf(f'https://api.replicate.com/v1/models/{MODELL}/predictions', {'input': {
                'prompt': text, **({'input_images': [bild]} if bild else {}), 'aspect_ratio': '3:2' if entwurf else '16:9', 'quality': o.guete, 'output_format': 'png'}})
    except urllib.error.HTTPError as e:
        if e.code in (401, 402, 403, 422, 429):
            storniere(o.ziel, posten)
        return f'{aus.name} ABGEWIESEN HTTP {e.code} {e.read()[:300].decode("utf8", "replace")}'
    try:
        for _ in range(100):
            if d.get('status') in ('succeeded', 'failed', 'canceled'):
                break
            time.sleep(4); d = ruf(d['urls']['get'])
        if d.get('status') != 'succeeded':
            return f"{aus.name} FEHLER {str(d.get('error') or d.get('status'))[:200]}"
        u = d['output'] if isinstance(d['output'], str) else d['output'][0]
        aus.write_bytes(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=120).read())
        return f'{aus.name} ok{" (Magenta)" if magenta else ""}'
    except urllib.error.HTTPError as e:
        return f'{aus.name} FEHLER HTTP {e.code} {e.read()[:200].decode("utf8", "replace")}'


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--ziel', type=Path, required=True); p.add_argument('--limit', type=float, required=True)
    p.add_argument('--guete', choices=PREIS, default='medium'); p.add_argument('--bauplan', type=json.loads, default={})
    p.add_argument('--zusatz', type=json.loads, default={})
    p.add_argument('--anbieter', choices=('replicate', 'together'), default='replicate')
    p.add_argument('--gleichzeitig', type=int, default=4); p.add_argument('figuren', nargs='+')
    o = p.parse_args(); o.ziel.mkdir(parents=True, exist_ok=True)
    auftraege = [(f.split(':')[0], a) for f in o.figuren for a in f.split(':')[1].split(',')]
    with ThreadPoolExecutor(o.gleichzeitig) as ex:
        for zeile in ex.map(lambda a: erzeuge(a, o), auftraege):
            print(zeile, flush=True)
    print('gebucht', json.loads((o.ziel / 'kosten.json').read_text())['summe'], '$')
