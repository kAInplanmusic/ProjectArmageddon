#!/usr/bin/env python3
"""Berechnet zu den Gangbögen Zwischenbilder (Bild 0½, 1½ … 7½) für eine weichere Bewegung.

Aufruf: python3 scripts/sprites-erzeugen/figuren-zwischenbilder.py MODELL.onnx ZIEL [--einbau] [fraktion/figur …]
Braucht opencv-python-headless und onnxruntime; MODELL ist RIFE 4.9 (rife49_ensemble_True_scale_1_sim.onnx, Hugging Face).
Ohne Namen: alle außer der Pixelfraktion (harte Einzelbilder gehören zum Stil) und den Figuren aus Videos (die haben echte
Zwischenbilder, `figuren-gangvideo.py`). Verwischte Bilder verwirft `urteil`; an der Stelle bleibt das vorige Bild stehen.
Ohne --einbau entsteht in ZIEL nur je Figur eine Ansicht. Vorhandene Ansichten in ZIEL werden nicht neu gerechnet.
"""
import json, sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import cv2
import numpy as np
import onnxruntime as ort
from PIL import Image

ASSETS = Path(__file__).resolve().parents[2] / 'src/client/assets'
Z = 256
RIFE = None
# Unter −5 Dunst wurden durchscheinende Flammen deckend und würden flackern.
SCHAERFE_MIN, DUNST_MAX = .55, 3.0


def starte(modell):
    global RIFE
    o = ort.SessionOptions(); o.intra_op_num_threads = 1
    RIFE = ort.InferenceSession(modell, o, providers=['CPUExecutionProvider'])


def zellen(bild):
    d = np.asarray(bild.convert('RGBA')).astype(np.float32)
    return [d[(i // 4) * Z:(i // 4 + 1) * Z, (i % 4) * Z:(i % 4 + 1) * Z] for i in range(8)]


def ueber(z, grund):
    a = z[..., 3:] / 255
    return z[..., :3] * a + grund * (1 - a)


def netz(a, b):
    """Mittelbild zweier RGB-Bilder (0..255) mit RIFE, doppelt vergrößert, damit dünne Beine genug Pixel haben."""
    g = Z * 2
    ein = [cv2.resize(v, (g, g), interpolation=cv2.INTER_CUBIC).clip(0, 255).transpose(2, 0, 1)[None].astype(np.float32) / 255 for v in (a, b)]
    aus = RIFE.run(None, {'img0': ein[0], 'img1': ein[1], 'timestep': np.array([.5], np.float32)})[0][0]
    return cv2.resize(aus.transpose(1, 2, 0) * 255, (Z, Z), interpolation=cv2.INTER_AREA)


def mitte(a, b):
    """Freigestelltes Mittelbild: einmal über Schwarz, einmal über Weiß gerechnet; der Unterschied ergibt die Deckung."""
    dunkel, hell = netz(ueber(a, 0), ueber(b, 0)), netz(ueber(a, 255), ueber(b, 255))
    al = np.clip(255 - (hell - dunkel).mean(-1, keepdims=True), 0, 255)
    rgb = np.where(al > 0, dunkel / np.maximum(al / 255, .05), 0)
    al = np.clip((al - 60) * 255 / 150, 0, 255)
    return np.concatenate([np.clip(rgb, 0, 255), al], -1).astype(np.uint8)


def schaerfe(z, wo):
    g = ueber(z.astype(np.float32), 122).mean(-1)
    return float(np.abs(cv2.Laplacian(g, cv2.CV_32F))[wo].mean())


def dunst(z):
    """Anteil halb durchsichtiger Fläche abseits der normalen, dünnen Kante."""
    al = z[..., 3]
    halb = ((al > 20) & (al < 225)).astype(np.uint8)
    return float(cv2.erode(halb, np.ones((3, 3), np.uint8)).sum() / max((al > 200).sum(), 1))


def urteil(m, a, b):
    """(Schärfe im bewegten Bereich gegenüber den Nachbarn, zusätzlicher Dunst in Promille)."""
    wo = cv2.dilate((np.abs(ueber(a, 122) - ueber(b, 122)).max(-1) > 40).astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    if wo.sum() < 50:
        return 1.0, 0.0
    return schaerfe(m, wo) / ((schaerfe(a, wo) + schaerfe(b, wo)) / 2), (dunst(m) - max(dunst(a), dunst(b))) * 1000


def figur(k, e, ablage):
    z = zellen(Image.open(ASSETS / f'sprite-sheets/{e["walk"]}'))
    if ablage.exists():
        aus = np.asarray(Image.open(ablage).convert('RGBA'))
        return k, aus, [urteil(m.astype(np.uint8), z[i], z[(i + 1) % 8]) for i, m in enumerate(zellen(Image.fromarray(aus, 'RGBA')))]
    aus, werte = np.zeros((2 * Z, 4 * Z, 4), np.uint8), []
    for i in range(8):
        a, b = z[i], z[(i + 1) % 8]
        m = mitte(a, b)
        werte.append(urteil(m, a, b))
        aus[(i // 4) * Z:(i // 4 + 1) * Z, (i % 4) * Z:(i % 4 + 1) * Z] = m
    return k, aus, werte


def ansicht(ziel, k):
    return ziel / f'{Path(k).parent.name}_{Path(k).name}.png'


def main():
    arg = [a for a in sys.argv[3:] if not a.startswith('--')]
    ziel = Path(sys.argv[2]); ziel.mkdir(parents=True, exist_ok=True)
    mp = ASSETS / 'sprite-sheets/manifest.json'
    m = json.loads(mp.read_text())
    wahl = {k: e for k, e in m['figuren'].items() if (k in arg if arg else not k.startswith('pixel/') and 'gangvideo' not in e.get('herkunftZellen', ''))}
    with ProcessPoolExecutor(4, initializer=starte, initargs=(sys.argv[1],)) as pool:
        for k, blatt, werte in pool.map(figur, wahl.keys(), wahl.values(), [ansicht(ziel, k) for k in wahl]):
            gut = [i for i, (scharf, d) in enumerate(werte) if scharf >= SCHAERFE_MIN and -5 <= d <= DUNST_MAX]
            print(f'{k}: {len(gut)} ' + ' '.join(f'{s:.2f}/{d:.1f}' for s, d in werte))
            bild = Image.fromarray(blatt, 'RGBA')
            bild.save(ansicht(ziel, k))
            if '--einbau' in sys.argv:
                e = m['figuren'][k]
                if len(gut) < 3:
                    continue
                e['zwischen'] = {'blatt': e['walk'].replace('__walk.', '__zwischen.'), 'zellen': [i if i in gut else None for i in range(8)]}
                bild.save(ASSETS / f'sprite-sheets/{e["zwischen"]["blatt"]}', quality=88, alpha_quality=95, method=4)
    if '--einbau' in sys.argv:
        mp.write_text(json.dumps(m, indent=1, ensure_ascii=False) + '\n')


if __name__ == '__main__':
    main()
