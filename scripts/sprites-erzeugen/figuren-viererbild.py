#!/usr/bin/env python3
"""Setzt Posen aus Viererbildern (2 x 2 Posen einer Figur auf Grün oder Magenta) in Zustands- und Aktionsblätter ein.

Aufruf: python3 scripts/sprites-erzeugen/figuren-viererbild.py ORDNER PLAN.json
PLAN: {"herkunft": "…", "pruefer": "…", "figuren": {"fraktion/figur": [{"bild": "x.png",
      "zustand": {"ertrinken": 0, …}, "aktion": {"treffer": 0, …}, "spiegeln": [Quadrant, …]}]}}
Quadranten: 0 oben links, 1 oben rechts, 2 unten links, 3 unten rechts. Alle Posen eines Bildes behalten ihren
gemeinsamen Maßstab (mittlere deckende Fläche = Seitenbild). Nicht genannte Zellen und Freigaben bleiben unverändert.
"""
import importlib.util, json, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageOps
from scipy import ndimage as ndi

HIER = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('zellen', HIER / 'figuren-zellen.py')
fz = importlib.util.module_from_spec(spec); spec.loader.exec_module(fz)
ep, ASSETS, Z = fz.ep, fz.ASSETS, fz.Z
ZUSTAND = {'ertrinken': 4, 'jubeln': 5, 'winken': 6, 'posieren': 7}
AKTION = {'hocke': 2, 'luft': 3, 'treffer': 5, 'tod': 7}


def freistellen(bild):
    """Alpha aus dem Abstand zur Schlüsselfarbe; Farbsaum am Rand herausgerechnet, Farben im Inneren bleiben."""
    a = np.asarray(bild.convert('RGB')).astype(float)
    grund = np.median(np.concatenate([a[:8].reshape(-1, 3), a[-8:].reshape(-1, 3)]), axis=0)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    gruen = grund[1] > grund[0]
    k = (g - np.maximum(r, b)) if gruen else (np.minimum(r, b) - g)
    k0 = (grund[1] - max(grund[0], grund[2])) if gruen else (min(grund[0], grund[2]) - grund[1])
    alpha = 1 - np.clip((k / k0 - 0.12) / 0.7, 0, 1)
    fern = np.clip((np.sqrt(((a - grund) ** 2).sum(-1)) - 60) / 90, 0, 1)
    innen = ndi.binary_erosion(alpha > 0.55, iterations=3)
    alpha = np.where(innen, 1, np.minimum(alpha, np.maximum(fern, alpha * fern)))
    rand = ~innen
    d = np.clip(k, 0, None) * rand
    if gruen:
        g = g - d
    else:
        r, b = r - d, b - d
    alpha[alpha < 0.08] = 0
    return np.dstack([r, g, b, alpha * 255]).clip(0, 255).astype(np.uint8)


def posen(pfad):
    """Vier Posen: zusammenhängende Teile gehören zum Quadranten ihres Schwerpunkts, abstehende Waffen bleiben ganz."""
    d = freistellen(Image.open(pfad))
    h, w = d.shape[:2]
    lab, n = ndi.label(d[..., 3] > 60)
    gr = np.bincount(lab.ravel(), minlength=n + 1)
    mitte = ndi.center_of_mass(lab > 0, lab, range(1, n + 1))
    zu = np.full(n + 1, -1)
    for i, (y, x) in enumerate(mitte, 1):
        if gr[i] >= 60:
            zu[i] = 2 * int(y > h / 2) + int(x > w / 2)
        if gr[i] > 0.3 * h * w:
            raise SystemExit(f'{pfad.name}: Posen hängen zusammen')
    aus = []
    for q in range(4):
        e = d.copy()
        e[~ndi.binary_dilation(zu[lab] == q, iterations=2), 3] = 0
        im = Image.fromarray(e, 'RGBA')
        aus.append(im.crop(im.getchannel('A').point(lambda v: 255 * (v > 20)).getbbox()))
    return aus


def flaeche(im):
    return int((np.asarray(im.getchannel('A')) > 128).sum())


def main():
    ordner, plan = Path(sys.argv[1]), json.loads(Path(sys.argv[2]).read_text())
    mp = ASSETS / 'sprite-sheets/manifest.json'
    m = json.loads(mp.read_text())
    for figur, eintraege in plan['figuren'].items():
        e = m['figuren'][figur]
        seite = Image.open(ASSETS / f'characters-side/{figur}.png').convert('RGBA')
        for p in eintraege:
            vier = [ImageOps.mirror(im) if q in p.get('spiegeln', []) else im for q, im in enumerate(posen(ordner / p['bild']))]
            skala = float(np.sqrt(flaeche(seite) / np.median([flaeche(i) for i in vier])))
            for art, plaetze in (('zustand', ZUSTAND), ('aktion', AKTION)):
                if not p.get(art):
                    continue
                pfad = ASSETS / f'sprite-sheets/{e[art]}'
                blatt = Image.open(pfad).convert('RGBA')
                for rolle, q in p[art].items():
                    zelle = ep.setze(fz.angleichen(vier[q], seite, 0.4), skala)
                    if art == 'zustand':
                        z = e.setdefault('zustandRollen', {'geprueft': True, 'pruefer': plan['pruefer'], 'zellen': {}})
                        z['zellen'] = {n: i for n, i in ZUSTAND.items() if n in z['zellen'] or n == rolle}
                        z['pruefer'] = plan['pruefer']
                        ziele = [plaetze[rolle]]
                    else:
                        ziele = [e['rollen'].setdefault(rolle, plaetze[rolle])]
                        belegt = [i for w in e['rollen'].values() for i in (w if isinstance(w, list) else [w])]
                        if ziele == [5] and 6 not in belegt:
                            ziele = [5, 6]
                        e['identitaet'].setdefault('rollen', {})[rolle] = True
                        e['identitaet']['pruefer'] = plan['pruefer']
                    for i in ziele:
                        blatt.paste(zelle, (i % 4 * Z, i // 4 * Z))
                blatt.save(pfad, quality=92, alpha_quality=100, method=4)
                neu = f'{", ".join(p[art])}: {plan["herkunft"]}'
                e['herkunftZellen'] = '; '.join(x for x in (e.get('herkunftZellen'), neu) if x)
        print(figur, flush=True)
    mp.write_text(json.dumps(m, indent=1, ensure_ascii=False) + '\n')


if __name__ == '__main__':
    main()
