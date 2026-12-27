"""Schneidet 4×2-Bögen aus `figuren-neu.py` in das Blattformat des Spiels (256er Zellen, Füße auf y = 240).

Anders als `schneide.py`:
- Zusammenhängende Teile gehören der Zelle, in der ihr Schwerpunkt liegt: Eine liegende Figur, die über die
  Zellgrenze ragt, bleibt ganz, und die Nachbarzelle bekommt keinen Rest.
- Entfärbt wird nur der Rand. Leuchtendes Grün im Inneren der Figur bleibt.
- Alle stehenden Frames teilen sich einen Maßstab, damit die Figur zwischen zwei Frames nicht pumpt; nur die liegende
  Zelle darf kleiner sein.
"""
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

ZELLE, BODEN, RAND = 256, 240, 6


def schneide(pfad, magenta=False, gang=False):
    """→ (Blatt RGBA 1024×512, Liste der Auffälligkeiten)"""
    a = np.asarray(Image.open(pfad).convert('RGB')).astype(float)
    H, W, _ = a.shape
    cw, ch = W / 4, H / 2
    ecken = np.concatenate([a[:6].reshape(-1, 3), a[-6:].reshape(-1, 3)])
    grund = np.median(ecken, axis=0)
    abstand = np.sqrt(((a - grund) ** 2).sum(-1))
    alpha = np.clip((abstand - 70) / 70, 0, 1)
    fest = alpha > 0.5
    # Rand entfärben: nur bis 3 px neben dem Hintergrund
    nah = ndi.binary_dilation(~fest, iterations=3)
    r, g, b = a[..., 0].copy(), a[..., 1].copy(), a[..., 2].copy()
    if magenta:
        zuviel = np.clip(np.minimum(r, b) - g, 0, None) * nah
        r -= zuviel; b -= zuviel
    else:
        g = np.where(nah, np.minimum(g, np.maximum(r, b)), g)
    lab, k = ndi.label(ndi.binary_dilation(fest, iterations=2))
    lab = np.where(fest | (alpha > 0.05), lab, 0)
    hinweise, zellen = [], [np.zeros((H, W), bool) for _ in range(8)]
    groesse = ndi.sum(fest, lab, range(1, k + 1)) if k else []
    for i, sl in enumerate(ndi.find_objects(lab), 1):
        if sl is None or groesse[i - 1] < 60:
            continue
        m = lab[sl] == i
        if sl[1].stop - sl[1].start > 1.45 * cw or sl[0].stop - sl[0].start > 1.3 * ch:
            hinweise.append('Teil über mehrere Zellen: am Raster geschnitten')
            for z in range(8):
                y0, x0 = round(z // 4 * ch), round(z % 4 * cw)
                t = np.zeros((H, W), bool); t[y0:round(y0 + ch), x0:round(x0 + cw)] = True
                voll = np.zeros((H, W), bool); voll[sl] = m
                zellen[z] |= voll & t
            continue
        cy, cx = ndi.center_of_mass(m)
        z = min(1, int((cy + sl[0].start) // ch)) * 4 + min(3, int((cx + sl[1].start) // cw))
        zellen[z][sl] |= m
    kaesten = []
    for z, m in enumerate(zellen):
        if m.sum() < 400:
            kaesten.append(None); hinweise.append(f'Zelle {z} leer'); continue
        ys, xs = np.where(m); kaesten.append((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
    stehend = [k for z, k in enumerate(kaesten) if k and (gang or z < 7)]
    platz_b, platz_h = ZELLE - 2 * RAND, BODEN - 8
    ref = sorted(k[3] - k[1] for k in (stehend if gang else stehend[:2]))[-1]
    s = min([220 / ref] + [min(platz_b / (k[2] - k[0]), platz_h / (k[3] - k[1])) for k in stehend])
    aus = Image.new('RGBA', (ZELLE * 4, ZELLE * 2), (0, 0, 0, 0))
    voll = np.dstack([r, g, b, alpha * 255]).clip(0, 255).astype(np.uint8)
    for z, k in enumerate(kaesten):
        if not k:
            continue
        x0, y0, x1, y1 = k
        t = voll[y0:y1, x0:x1].copy(); t[~zellen[z][y0:y1, x0:x1]] = 0
        sc = s if gang or z < 7 else min(s, platz_b / (x1 - x0), platz_h / (y1 - y0))
        im = Image.fromarray(t, 'RGBA').convert('RGBa').resize((max(1, round((x1 - x0) * sc)), max(1, round((y1 - y0) * sc))), Image.LANCZOS).convert('RGBA')
        aus.paste(im, (z % 4 * ZELLE + (ZELLE - im.width) // 2, z // 4 * ZELLE + BODEN - im.height))
    return aus, sorted(set(hinweise))
