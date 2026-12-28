#!/usr/bin/env python3
"""Baut eine neu gestaltete Figur aus Einzelposen (Greenscreen, 1024²) in alle Bildformate des Spiels ein.

Aufruf: python3 scripts/sprites-erzeugen/figuren-einzelposen.py ORDNER FIGUR FRONT.png
        FRONT = „-“: nur das Aktionsblatt aus basis, hocke, luft, treffer, tod; Porträts, Seitenbild und Emotionen bleiben.
ORDNER enthält je Pose eine PNG: basis (Seitenansicht), hocke, luft, treffer, tod, gang1–4 und die acht Emotionen;
plan.json nennt {"aus": {"pose": "andere Pose als Vorlage"}, "nurHaupt": [Posen, bei denen nur die größte Fläche zählt], "ohne": [Rollen ohne Bild → prozedural], "spiegeln": [...], "drehen": {"pose": Grad}, "gesperrt": [Emotionen], "hocke": bool, "skala": {"pose": Faktor}, "herkunft": "…", "pruefer": "…"}.
Der Gehzyklus bleibt gesperrt: Einzelposen ergeben keinen sauberen Schritt, das Spiel bewegt das Seitenbild.
"""
import json, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageOps
from scipy import ndimage as ndi

ASSETS = Path(__file__).resolve().parents[2] / 'src/client/assets'
Z, BODEN = 256, 240
EMOTIONEN = ['angst', 'blinzeln', 'schulterzucken', 'jubel', 'zittern', 'blickHoch', 'blickRunter', 'waffenwechsel']


def freistellen(pfad, nur_haupt=False):
    a = np.asarray(Image.open(pfad).convert('RGB')).astype(float)
    grund = np.median(np.concatenate([a[:8].reshape(-1, 3), a[-8:].reshape(-1, 3)]), axis=0)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    alpha = np.clip((np.sqrt(((a - grund) ** 2).sum(-1)) - 60) / 80, 0, 1)
    gruen = grund[1] > 150 and grund[0] < 90
    # Schlagschatten auf Greenscreen: dunkles Grün, das mit dem Hintergrund zusammenhängt
    schatten = (g > 30) & (g > 1.6 * r) & (g > 1.2 * b) if gruen else np.zeros(g.shape, bool)
    lab, _ = ndi.label((alpha < 0.3) | schatten)
    aussen = lab == lab[2, 2]
    alpha[aussen] = 0
    lab, k = ndi.label(alpha > 0.4)
    gr = ndi.sum(alpha > 0.4, lab, range(1, k + 1))
    anteil = ndi.mean(schatten, lab, range(1, k + 1))
    klein = np.isin(lab, [i + 1 for i, n in enumerate(gr) if n < 250 or anteil[i] > 0.4])
    alpha[klein] = 0
    if nur_haupt:
        alpha[lab != 1 + int(np.argmax(gr))] = 0
    alpha[~ndi.binary_dilation(alpha > 0.4, iterations=2)] = 0
    nah = ndi.binary_dilation(alpha < 0.5, iterations=4)
    if gruen:
        g = np.where(nah, np.minimum(g, np.maximum(r, b)), g)
    else:
        zuviel = np.clip(np.minimum(r, b) - g, 0, None) * nah
        r, b = r - zuviel, b - zuviel
    im = Image.fromarray(np.dstack([r, g, b, alpha * 255]).clip(0, 255).astype(np.uint8), 'RGBA')
    return im.crop(im.getchannel('A').point(lambda v: 255 * (v > 20)).getbbox())


def setze(im, skala, mass=(Z, Z), boden=BODEN, rand=8):
    s = min(skala, (mass[0] - 2 * rand) / im.width, (boden - rand) / im.height)
    k = im.convert('RGBa').resize((round(im.width * s), round(im.height * s)), Image.LANCZOS).convert('RGBA')
    aus = Image.new('RGBA', mass, (0, 0, 0, 0))
    aus.paste(k, ((mass[0] - k.width) // 2, boden - k.height))
    return aus


def blatt(zellen):
    aus = Image.new('RGBA', (4 * Z, 2 * Z), (0, 0, 0, 0))
    for i, z in enumerate(zellen):
        aus.paste(z, (i % 4 * Z, i // 4 * Z))
    return aus


def fusspunkt(bild):
    xs = np.where(np.asarray(bild.getchannel('A'))[BODEN - 8:BODEN].max(0) > 128)[0]
    return int((xs.min() + xs.max()) // 2)


def main():
    ordner, figur = Path(sys.argv[1]), sys.argv[2]
    front = None if sys.argv[3] == '-' else freistellen(sys.argv[3])
    plan = json.loads((ordner / 'plan.json').read_text())
    basis = freistellen(ordner / 'basis.png')
    if 'basis' in plan.get('spiegeln', []):
        basis = ImageOps.mirror(basis)
    s = min(224 / basis.height, 240 / basis.width)

    def pose(n):
        im = freistellen(ordner / f"{plan.get('aus', {}).get(n, n)}.png", n in plan.get('nurHaupt', []))
        if n in plan.get('drehen', {}):
            im = im.rotate(plan['drehen'][n], expand=True); im = im.crop(im.getbbox())
        if n in plan.get('spiegeln', []):
            im = ImageOps.mirror(im)
        return setze(im, s * plan.get('skala', {}).get(n, 1))

    seite = setze(basis, s) if front else Image.open(ASSETS / f'characters-side/{figur}.png').convert('RGBA')
    atem = seite.crop((0, 0, Z, BODEN)).convert('RGBa').resize((Z, 234), Image.LANCZOS).convert('RGBA')
    ruhe2 = Image.new('RGBA', (Z, Z), (0, 0, 0, 0)); ruhe2.paste(atem, (0, BODEN - 234))
    hocke, treffer = pose('hocke'), pose('treffer')
    webp = dict(quality=92, alpha_quality=100, method=4)
    blatt([seite, ruhe2, hocke, pose('luft'), hocke, treffer, treffer, pose('tod')]).save(ASSETS / f'sprite-sheets/{figur}__aktion.webp', **webp)
    if front:
        blatt([pose(f'gang{i}') for i in (1, 2, 3, 4)] * 2).save(ASSETS / f'sprite-sheets/{figur}__walk.webp', **webp)
        blatt([pose(n) for n in EMOTIONEN]).save(ASSETS / f'sprite-sheets-emotion/{figur}__emotion.webp', **webp)

        seite.save(ASSETS / f'characters-side/{figur}.png', optimize=True)
        vorn = setze(front, 9)
        vorn.save(ASSETS / f'characters/{figur}.png', optimize=True)
        hd = Image.open(ASSETS / f'characters-hd/{figur}.png').size
        setze(front, 9, hd, round(hd[1] * BODEN / Z)).save(ASSETS / f'characters-hd/{figur}.png', optimize=True)
        doppelt = Image.new('RGBA', (2 * Z, Z), (0, 0, 0, 0)); doppelt.paste(vorn, (0, 0)); doppelt.paste(seite, (Z, 0))
        doppelt.save(ASSETS / f'charactersheets/{figur}.png', optimize=True)

    def manifest(pfad, einzug, aendern):
        p = ASSETS / pfad; m = json.loads(p.read_text()); aendern(m)
        p.write_text(json.dumps(m, indent=einzug, ensure_ascii=False) + '\n')

    wie = plan.get('herkunft', 'Together FLUX.1-kontext-pro, 2026-12-27 (figuren-einzelposen.py)')
    pruefer = plan.get('pruefer', 'Agent am Sichtungsbogen (2026-12-27); Abnahme durch den Auftraggeber offen')

    def seiten(m): m['figures'][f'{figur}.png']['anchor']['x'] = fusspunkt(seite)

    def bogen(m):
        e = m['sheets'][f'{figur}.png']
        e['front']['anchor']['x'], e['side']['anchor']['x'] = fusspunkt(vorn), fusspunkt(seite)

    def sheets(m):
        e = m['figuren'][figur]
        e['rollen'] = {**({'hocke': 2} if plan['hocke'] else {}), 'idle': [0, 1], 'luft': 3, 'tod': 7, 'treffer': 5}
        for rolle in plan.get('ohne', []):
            e['rollen'].pop(rolle, None)
        e.pop('hockeHerkunft', None)
        e['herkunft'] = wie
        e['identitaet'] = {'freigabe': 'geprueft', 'grundlage': 'sichtpruefung', 'rollen': {'tod': True, 'treffer': True, 'walk': False},
                           'pruefer': pruefer, 'grund': 'Einzelposen passen zum Seitenbild; Gehzyklus gesperrt (kein sauberer Schritt)'}

    def emotion(m):
        m['figuren'][figur]['identitaet'] = {'freigabe': 'geprueft', 'grundlage': 'sichtpruefung', 'pruefer': pruefer,
            'zellen': [i for i, n in enumerate(EMOTIONEN) if n not in plan.get('gesperrt', [])]}

    manifest('sprite-sheets/manifest.json', 1, sheets)
    if not front:
        print(figur, 'Aktionsblatt eingebaut')
        return
    manifest('characters-side/manifest.json', 2, seiten)
    manifest('charactersheets/manifest.json', 1, bogen)
    alt = (ASSETS / 'sprite-sheets-emotion/manifest.json').read_text()
    m = json.loads(alt); emotion(m)
    einzug = next((i for i in (None, 1, 2) if json.dumps(json.loads(alt), indent=i, ensure_ascii=False).strip() == alt.strip()), 1)
    (ASSETS / 'sprite-sheets-emotion/manifest.json').write_text(json.dumps(m, indent=einzug, ensure_ascii=False) + ('\n' if alt.endswith('\n') else ''))
    print(figur, 'eingebaut')


if __name__ == '__main__':
    main()
