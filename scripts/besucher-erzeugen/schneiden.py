import json, sys, numpy as np
from PIL import Image
from scipy import ndimage
POSEN = ["stehen", "auftritt", "wirkung"]; Z = 256; AX, AY = 128, 240; RAND = 8
for name in (sys.argv[1:] or ("blondine", "heiler", "strickoma")):
    a = np.asarray(Image.open(f"scripts/besucher-erzeugen/roh/{name}.png").convert("RGB")).astype(float)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    # Magenta-Abstand: hoch R und B, niedrig G
    m = np.clip((np.minimum(r, b) - g - 60) / 80, 0, 1)        # 1 = Hintergrund
    alpha = 1 - m
    # Despill: Magenta-Saum zu Grau ziehen
    spill = np.clip(np.minimum(r, b) - g, 0, None) * (alpha < 0.999) * 0.7
    rgb = np.stack([r - spill * (r > g), g, b - spill * (b > g)], -1).clip(0, 255)
    maske = alpha > 0.5
    # Spalten mit Figur: Lücken finden, drei Blöcke
    spalten = ndimage.binary_closing(maske.any(0), iterations=int(__import__('os').environ.get('SCHLIESSEN', '12')))  # eng stehende Posen (Ratte): kleiner
    lab, n = ndimage.label(spalten)
    bl = sorted([(lab == i).nonzero()[0][[0, -1]] for i in range(1, n + 1)], key=lambda x: -(x[1] - x[0]))[:3]
    bl = sorted(bl, key=lambda x: x[0])
    bereiche = None
    if len(bl) != 3:
        # Posen berühren sich (Fell, Rucksack): je eine gebogene Naht von oben nach unten durch möglichst wenig Figur
        # (dynamische Programmierung, je Zeile höchstens 1 px seitlich), gesucht um 1/3 und 2/3 der Breite.
        H, W = maske.shape
        def naht(lo, hi):
            kosten = maske[:, lo:hi].astype(float) * 50 + 1
            acc = kosten.copy(); weg = np.zeros(acc.shape, int)
            for y in range(1, H):
                vor = acc[y - 1]
                kand = np.stack([np.r_[np.inf, vor[:-1]], vor, np.r_[vor[1:], np.inf]])
                wahl = kand.argmin(0); acc[y] += kand.min(0); weg[y] = wahl - 1
            x = int(acc[-1].argmin()); spur = np.zeros(H, int)
            for y in range(H - 1, -1, -1):
                spur[y] = x + lo; x = max(0, min(hi - lo - 1, x + int(weg[y, x])))
            return spur
        n1 = naht(int(W * 0.25), int(W * 0.45)); n2 = naht(int(W * 0.55), int(W * 0.8))
        xs = np.arange(W)[None, :]
        bereiche = [xs < n1[:, None], (xs >= n1[:, None]) & (xs < n2[:, None]), xs >= n2[:, None]]
        bl = []
        for b in bereiche:
            cols = (maske & b).any(0).nonzero()[0]; bl.append(np.array([cols[0], cols[-1]]))
        print(name, "Nahtschnitt, Figurpixel auf den Nähten:", int(maske[np.arange(H), n1].sum()), int(maske[np.arange(H), n2].sum()))
    assert len(bl) == 3, (name, n)
    rgba = np.dstack([rgb, alpha * 255]).astype(np.uint8)
    teile = []; quellen = []
    for k, (x0, x1) in enumerate(bl):
        teilmaske = maske if bereiche is None else maske & bereiche[k]
        teilrgba = rgba if bereiche is None else np.dstack([rgba[..., :3], (rgba[..., 3] * bereiche[k]).astype(np.uint8)])
        quellen.append(teilrgba)
        sub = teilmaske[:, x0:x1 + 1]; ys = sub.any(1).nonzero()[0]
        # Fußlinie: unterste Zeile mit Figur; Anker horizontal = Mitte der unteren 15 % (Füße)
        y1 = ys[-1]; y0 = ys[0]
        fuss = sub[int(y1 - (y1 - y0) * 0.15):y1 + 1].any(0).nonzero()[0]
        teile.append((x0, x1, y0, y1, x0 + (fuss[0] + fuss[-1]) / 2))
    # gemeinsamer Massstab: alles passt in die Zelle
    s = min(min((AY - RAND) / (y1 - y0 + 1), (Z - 2 * RAND) / (2 * max(fx - x0, x1 - fx) + 1)) for x0, x1, y0, y1, fx in teile)
    manifest = {"version": 1, "quelle": "Together openai/gpt-image-2 (ein Blatt mit drei Posen, Magenta-Grund), lokal freigestellt", "posen": {}}
    for pose, (x0, x1, y0, y1, fx), quelle in zip(POSEN, teile, quellen):
        stueck = Image.fromarray(quelle[y0:y1 + 1, x0:x1 + 1])
        w, h = stueck.size; stueck = stueck.resize((max(1, round(w * s)), max(1, round(h * s))), Image.LANCZOS)
        zelle = Image.new("RGBA", (Z, Z), (0, 0, 0, 0))
        zelle.alpha_composite(stueck, (round(AX - (fx - x0) * s), AY - stueck.size[1]))
        import os; os.makedirs(f"src/client/assets/besucher/{name}", exist_ok=True); # Palette (256 Farben, ohne Dithering): etwa ein Viertel der Größe, die Bundle-Grenze (check:bundle) bleibt eingehalten.
        zelle.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).save(f"src/client/assets/besucher/{name}/{pose}.png", optimize=True)
        manifest["posen"][pose] = {"datei": f"{pose}.png", "anker": {"x": AX, "y": AY}, "blick": "rechts", "massstab": round(s, 4)}
    json.dump(manifest, open(f"src/client/assets/besucher/{name}/manifest.json", "w"), indent=1, ensure_ascii=False)
    print(name, "massstab", round(s, 4))
# Kontrollblatt auf Schachbrett und dunklem Grund
blatt = Image.new("RGBA", (3 * Z, 3 * Z * 2), (40, 44, 52, 255))
kar = Image.new("RGBA", (Z, Z)); px = kar.load()
for y in range(Z):
    for x in range(Z): px[x, y] = (200, 200, 200, 255) if (x // 16 + y // 16) % 2 else (240, 240, 240, 255)
for i, name in enumerate(("blondine", "heiler", "strickoma")):
    for j, pose in enumerate(POSEN):
        z = Image.open(f"src/client/assets/besucher/{name}/{pose}.png")
        blatt.alpha_composite(kar, (j * Z, i * Z)); blatt.alpha_composite(z, (j * Z, i * Z)); blatt.alpha_composite(z, (j * Z, 3 * Z + i * Z))
blatt.save("/tmp/besucher-kontrolle.png")
