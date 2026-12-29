#!/usr/bin/env python3
"""Schneidet aus kurzen Bewegungsvideos (Figur auf Grün oder Magenta, auf der Stelle) Gangbögen mit acht Bildern und acht Zwischenbildern.

Aufruf: python3 scripts/sprites-erzeugen/figuren-gangvideo.py ORDNER PLAN.json [--einbau]
PLAN: {"herkunft": "…", "pruefer": "…", "figuren": {"fraktion/figur": {"video": "x.mp4", "von": Bild, "laenge": Bilder,
      "pendel": true, "farbeLassen": true}}}
`von`/`laenge` sind freiwillig: Ohne sie sucht das Skript die Schleife, deren Ende am besten zum Anfang passt.
`pendel`: fünf Bilder hin und zurück statt einer Schleife, für wehende Gewänder ohne Schritt (kein Sprung am Ende).
Farbstiche der Schlüsselfarbe (Videos speichern Farbe grob) werden überall entfernt; `farbeLassen` für Figuren, die sie selbst tragen.
Alle Bilder teilen Maßstab und Lage, damit der Körper nicht springt. Ohne --einbau entstehen nur Ansichten in ORDNER.
"""
import importlib.util, json, subprocess, sys, tempfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

HIER = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('viererbild', HIER / 'figuren-viererbild.py')
fv = importlib.util.module_from_spec(spec); spec.loader.exec_module(fv)
ep, fz, ASSETS, Z = fv.ep, fv.fz, fv.ASSETS, fv.Z


def bilder(video):
    with tempfile.TemporaryDirectory() as t:
        subprocess.run(['ffmpeg', '-v', 'error', '-i', str(video), f'{t}/%03d.png'], check=True)
        return [Image.open(p).convert('RGB') for p in sorted(Path(t).glob('*.png'))]


def schleife(alle):
    """(Anfang, Länge) mit dem kleinsten Sprung am Ende, gemessen an der Bewegung innerhalb der Schleife."""
    k = np.stack([np.asarray(b.resize((96, 96), Image.BILINEAR)).astype(float) for b in alle])
    d = np.sqrt(((k[:, None] - k[None]) ** 2).mean((2, 3, 4)))
    beste = min(((d[i, i + n] + d[i + 1, i + n + 1]) / 2 / max(d[i, i:i + n].max(), 1e-6), i, n)
                for n in range(10, 33) for i in range(4, len(alle) - n - 1))
    return beste[1], beste[2], beste[0]


def gang(auftrag):
    figur, p, ordner = auftrag
    alle = bilder(Path(ordner) / p['video'])
    von, laenge, guete = (p['von'], p['laenge'], 0) if 'von' in p else schleife(alle)
    frei = []
    schritte = [min(n, 16 - n) for n in range(16)] if p.get('pendel') else range(16)
    for n in schritte:
        d = fv.freistellen(alle[von + round(n * laenge / (8 if p.get('pendel') else 16))])
        if not p.get('farbeLassen'):
            rot, gruen, blau = (d[..., c].copy() for c in range(3))
            if alle[0].getpixel((3, 3))[1] > 128:
                d[..., 1] = np.minimum(gruen, np.maximum(rot, blau))
            else:
                stich = np.clip(np.minimum(rot, blau).astype(int) - gruen, 0, None)
                d[..., 0], d[..., 2] = rot - stich, blau - stich
        lab, k = ndi.label(d[..., 3] > 60)
        klein = np.bincount(lab.ravel(), minlength=k + 1) < 40
        klein[0] = False
        d[klein[lab], 3] = 0
        d[~ndi.binary_dilation(d[..., 3] > 60, iterations=2), 3] = 0
        frei.append(Image.fromarray(d, 'RGBA'))
    kisten = np.array([f.getchannel('A').point(lambda v: 255 * (v > 60)).getbbox() for f in frei])
    kiste = (*kisten[:, :2].min(0), *kisten[:, 2:].max(0))
    seite = Image.open(ASSETS / f'characters-side/{figur}.png').convert('RGBA')
    skala = float(np.sqrt(fv.flaeche(seite) / np.median([fv.flaeche(f) for f in frei])))
    zellen = [ep.setze(fz.angleichen(f.crop(tuple(int(v) for v in kiste)), seite, 0.4), skala) for f in frei]
    return figur, ep.blatt(zellen[::2]), ep.blatt(zellen[1::2]), von, laenge, guete, np.median([fv.flaeche(z) for z in zellen]) / fv.flaeche(seite)


def main():
    ordner, plan = Path(sys.argv[1]), json.loads(Path(sys.argv[2]).read_text())
    mp = ASSETS / 'sprite-sheets/manifest.json'
    m = json.loads(mp.read_text())
    with ProcessPoolExecutor(4) as pool:
        ergebnisse = list(pool.map(gang, [(f, p, str(ordner)) for f, p in plan['figuren'].items()]))
    for figur, blatt, zwischen, von, laenge, guete, groesse in ergebnisse:
        print(f'{figur}: ab Bild {von}, Länge {laenge}, Sprung {guete:.2f}, Größe {groesse:.2f}')
        blatt.save(ordner / f'{Path(figur).name}__gang.png')
        zwischen.save(ordner / f'{Path(figur).name}__zwischen.png')
        if '--einbau' not in sys.argv:
            continue
        e = m['figuren'][figur]
        blatt.save(ASSETS / f'sprite-sheets/{e["walk"]}', quality=92, alpha_quality=100, method=4)
        e['gehen'], e['gehenOk'] = list(range(8)), 8
        e['zwischen'] = {'blatt': e['walk'].replace('__walk.', '__zwischen.'), 'zellen': list(range(8))}
        zwischen.save(ASSETS / f'sprite-sheets/{e["zwischen"]["blatt"]}', quality=88, alpha_quality=95, method=4)
        i = e['identitaet']
        i['walk'] = {'frei': True}
        i.setdefault('rollen', {})['walk'] = True
        i['pruefer'] = plan['pruefer']
        if 'walk: ' not in e.get('herkunftZellen', ''):
            e['herkunftZellen'] = '; '.join(x for x in (e.get('herkunftZellen'), f'walk: {plan["herkunft"]}') if x)
    if '--einbau' in sys.argv:
        mp.write_text(json.dumps(m, indent=1, ensure_ascii=False) + '\n')


if __name__ == '__main__':
    main()
