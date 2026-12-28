#!/usr/bin/env python3
"""Ersetzt einzelne Posen in vorhandenen Aktionsblättern und gibt nur diese Rollen frei.

Aufruf: python3 scripts/sprites-erzeugen/figuren-zellen.py ORDNER PLAN.json
PLAN: {"herkunft": "…", "pruefer": "…", "figuren": {"fraktion/figur": {"rolle": {"bild": "x.png",
      "haelfte": 0|1 (Doppelbild: linke/rechte Figur), "drehen": Grad, "nurHaupt": bool,
      "loeschen": [x0, y0, x1, y1] (eingemaltes Feuer in diesem Kasten entfernen), "spiegeln": bool,
      "gruen": bool (grüne Figur: nur reines Schattengrün entfernen)}}}}
Größe: gleiche deckende Fläche wie das Seitenbild. Farbton: an das Seitenbild angeglichen.
Alle übrigen Zellen, der Gang und die übrigen Sperren bleiben unverändert.
"""
import importlib.util, json, sys, tempfile
from pathlib import Path
import numpy as np
from PIL import Image, ImageOps
from scipy import ndimage as ndi

HIER = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('einzelposen', HIER / 'figuren-einzelposen.py')
ep = importlib.util.module_from_spec(spec); spec.loader.exec_module(ep)
ASSETS, Z = ep.ASSETS, ep.Z


def frei_gruen(pfad, nur_haupt):
    """Wie freistellen(), aber für grüne Figuren: Die Schattenregel dort fräße Rüstung und Fläschchen mit."""
    a = np.asarray(Image.open(pfad).convert('RGB')).astype(float)
    grund = np.median(np.concatenate([a[:8].reshape(-1, 3), a[-8:].reshape(-1, 3)]), axis=0)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    alpha = np.clip((np.sqrt(((a - grund) ** 2).sum(-1)) - 60) / 80, 0, 1)
    alpha[(g > 60) & (r < 45) & (b < 45) & (g > 2.5 * np.maximum(r, b))] = 0
    lab, k = ndi.label(alpha > 0.4)
    gr = ndi.sum(alpha > 0.4, lab, range(1, k + 1))
    alpha[np.isin(lab, [i + 1 for i, n in enumerate(gr) if n < 250])] = 0
    if nur_haupt:
        alpha[lab != 1 + int(np.argmax(gr))] = 0
    alpha[~ndi.binary_dilation(alpha > 0.4, iterations=2)] = 0
    im = Image.fromarray(np.dstack([r, g, b, alpha * 255]).clip(0, 255).astype(np.uint8), 'RGBA')
    return im.crop(im.getchannel('A').point(lambda v: 255 * (v > 20)).getbbox())


def pose(ordner, p):
    im = Image.open(ordner / p['bild']).convert('RGB')
    a = np.asarray(im).copy()
    if 'loeschen' in p:
        x0, y0, x1, y1 = p['loeschen']
        k = a[y0:y1, x0:x1].astype(int)
        r, g, b = k[..., 0], k[..., 1], k[..., 2]
        feuer = ((r > 200) & (r - b > 40) & (g > 60)) | ((r > 225) & (g > 225) & (b > 150))
        a[y0:y1, x0:x1][ndi.binary_dilation(feuer, iterations=4)] = a[4, 4]
    with tempfile.NamedTemporaryFile(suffix='.png') as f:
        Image.fromarray(a).save(f.name)
        frei = frei_gruen(f.name, p.get('nurHaupt', False)) if p.get('gruen') else ep.freistellen(f.name, p.get('nurHaupt', False))
    if 'haelfte' in p:
        alpha = np.asarray(frei.getchannel('A'))
        lab, k = ndi.label(alpha > 100)
        gr = ndi.sum(alpha > 100, lab, range(1, k + 1))
        zwei = sorted(np.argsort(gr)[-2:] + 1, key=lambda i: ndi.center_of_mass(lab == i)[1])
        d = np.asarray(frei).copy()
        d[~ndi.binary_dilation(lab == zwei[p['haelfte']], iterations=2), 3] = 0
        frei = Image.fromarray(d)
        frei = frei.crop(frei.getchannel('A').point(lambda v: 255 * (v > 20)).getbbox())
    return ImageOps.mirror(frei) if p.get('spiegeln') else frei


def angleichen(im, vorbild, staerke=0.6):
    a, v = np.asarray(im).astype(float), np.asarray(vorbild).astype(float)
    ma, mv = a[..., 3] > 200, v[..., 3] > 200
    for c in range(3):
        ziel = (a[..., c] - a[..., c][ma].mean()) * np.clip(v[..., c][mv].std() / max(a[..., c][ma].std(), 1), 0.8, 1.25) + v[..., c][mv].mean()
        a[..., c] += staerke * (ziel - a[..., c])
    return Image.fromarray(a.clip(0, 255).astype(np.uint8), 'RGBA')


def main():
    ordner = Path(sys.argv[1])
    plan = json.loads(Path(sys.argv[2]).read_text())
    mp = ASSETS / 'sprite-sheets/manifest.json'
    m = json.loads(mp.read_text())
    for figur, rollen in plan['figuren'].items():
        e = m['figuren'][figur]
        pfad = ASSETS / f'sprite-sheets/{e["aktion"]}'
        blatt = Image.open(pfad).convert('RGBA')
        seite = Image.open(ASSETS / f'characters-side/{figur}.png').convert('RGBA')
        flaeche = (np.asarray(seite.getchannel('A')) > 128).sum()
        for rolle, p in rollen.items():
            im = angleichen(pose(ordner, p), seite)
            if p.get('drehen'):
                im = im.convert('RGBa').rotate(p['drehen'], Image.BICUBIC, expand=True).convert('RGBA')
                im = im.crop(im.getchannel('A').point(lambda v: 255 * (v > 20)).getbbox())
            zelle = ep.setze(im, float(np.sqrt(flaeche / (np.asarray(im.getchannel('A')) > 128).sum())) * p.get('skala', 1))
            ziele = e['rollen'].setdefault(rolle, {'luft': 3, 'treffer': 5, 'tod': 7}[rolle])  # Plätze der Aktionsblätter
            ziele = ziele if isinstance(ziele, list) else [ziele]
            if rolle == 'treffer' and ziele == [5] and 6 not in [i for w in e['rollen'].values() for i in (w if isinstance(w, list) else [w])]:
                ziele = [5, 6]
            for i in ziele:
                blatt.paste(zelle, (i % 4 * Z, i // 4 * Z))
            e['identitaet']['rollen'][rolle] = True
        blatt.save(pfad, quality=92, alpha_quality=100, method=4)
        e['herkunftZellen'] = f'{", ".join(rollen)}: {plan["herkunft"]}'
        e['identitaet']['pruefer'] = plan['pruefer']
        print(figur, ', '.join(rollen))
    mp.write_text(json.dumps(m, indent=1, ensure_ascii=False) + '\n')


if __name__ == '__main__':
    main()
