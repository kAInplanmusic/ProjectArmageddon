#!/usr/bin/env python3
"""Zeichnet die 15 Basis-Stofftexturen im Comic-Stil (Auftrag B2, EndSSOT 4.4).

Ohne Bild-KI und ohne Vorlage: Alles entsteht aus Zellmustern (Voronoi) und Rauschen auf einem Ring (Torus),
die Kacheln passen deshalb von selbst aneinander. Stil wie `stoff-texturen-neu`: dunkle Tuschelinien, wenige
gestufte Helligkeiten, Licht von links oben. Gleicher Seed = gleiches Bild.

    python3 scripts/comic-texturen.py <zielordner> [name ...]

Danach: `python3 scripts/stoff-naht.py messwerte`. Braucht numpy und Pillow.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

N = 1024  # doppelt gezeichnet, dann auf 512 verkleinert
AUS = 512
Y, X = np.mgrid[0:N, 0:N].astype(np.float32)


def rauschen(seed, groesse, gx=1.0, gy=1.0):
    """Kachelndes Rauschen (0..1); `groesse` = typische Fleckgröße in Pixeln, gx/gy strecken."""
    f = np.fft.fft2(np.random.default_rng(seed).standard_normal((N, N)))
    ky = np.fft.fftfreq(N)[:, None] * gy
    kx = np.fft.fftfreq(N)[None, :] * gx
    a = np.fft.ifft2(f * np.exp(-((kx**2 + ky**2) * (groesse * 2.2) ** 2))).real
    a = (a - a.mean()) / a.std()
    return np.clip(a * 0.22 + 0.5, 0, 1).astype(np.float32)


def weich(a, r):
    ky = np.fft.fftfreq(N)[:, None]
    kx = np.fft.fftfreq(N)[None, :]
    return np.fft.ifft2(np.fft.fft2(a) * np.exp(-((kx**2 + ky**2) * (r * 2.6) ** 2))).real.astype(np.float32)


def stufe(a, von, bis):
    t = np.clip((a - von) / (bis - von), 0, 1)
    return t * t * (3 - 2 * t)


class Zellen:
    """Voronoi-Zellen auf dem Torus: Nummer, Abstand zur Fuge, Vektor zum Zellkern."""

    def __init__(self, seed, spalten, zeilen, streuung=0.8, biegung=0, welle=40):
        r = np.random.default_rng(seed)
        w, h = N / spalten, N / zeilen
        px, py = [], []
        for j in range(zeilen):
            for i in range(spalten):
                px.append((i + 0.5 + (0.5 if j % 2 and zeilen % 2 == 0 else 0) + (r.random() - 0.5) * streuung) * w)
                py.append((j + 0.5 + (r.random() - 0.5) * streuung) * h)
        self.n = len(px)
        x = X + (rauschen(seed + 1, welle) - 0.5) * biegung
        y = Y + (rauschen(seed + 2, welle) - 0.5) * biegung
        d1 = np.full((N, N), 1e9, np.float32)
        d2 = d1.copy()
        self.id = np.zeros((N, N), np.int32)
        self.dx, self.dy = np.zeros((N, N), np.float32), np.zeros((N, N), np.float32)
        k2x, k2y = self.dx.copy(), self.dy.copy()
        for i in range(self.n):
            dx = (x - px[i] + N / 2) % N - N / 2
            dy = (y - py[i] + N / 2) % N - N / 2
            d = dx * dx + dy * dy
            nah, zweit = d < d1, (d >= d1) & (d < d2)
            k2x = np.where(nah, self.dx, np.where(zweit, dx, k2x))
            k2y = np.where(nah, self.dy, np.where(zweit, dy, k2y))
            d2 = np.where(nah, d1, np.where(zweit, d, d2))
            d1 = np.where(nah, d, d1)
            self.id[nah] = i
            self.dx, self.dy = np.where(nah, dx, self.dx), np.where(nah, dy, self.dy)
        self.fuge = (d2 - d1) / (2 * np.sqrt((k2x - self.dx) ** 2 + (k2y - self.dy) ** 2) + 1e-3)

    def je(self, seed):
        return np.random.default_rng(seed).random(self.n).astype(np.float32)[self.id]


def licht(hoehe):
    """Helligkeit einer Höhenkarte, Licht von links oben (−1..1)."""
    gx = np.roll(hoehe, -2, 1) - np.roll(hoehe, 2, 1)
    gy = np.roll(hoehe, -2, 0) - np.roll(hoehe, 2, 0)
    return np.clip(gx * 0.6 + gy * 0.8, -1, 1)


def comic(a, stufen):
    """Gestufte Töne mit schmalem weichem Übergang."""
    t = np.clip(a, 0, 0.9999) * stufen
    g = np.floor(t)
    return (g + stufe(t - g, 0.78, 1.0)) / stufen


def farbe(a, *punkte):
    """Farbverlauf durch die Hexfarben `punkte` (a = 0..1)."""
    p = np.array([[int(c[i:i + 2], 16) for i in (0, 2, 4)] for c in punkte], np.float32)
    t = np.clip(a, 0, 1) * (len(p) - 1)
    i = np.minimum(t.astype(int), len(p) - 2)
    return p[i] + (p[i + 1] - p[i]) * (t - i)[..., None]


def ueber(bild, maske, hexfarbe):
    c = np.array([int(hexfarbe[i:i + 2], 16) for i in (0, 2, 4)], np.float32)
    m = np.clip(maske, 0, 1)[..., None]
    return bild * (1 - m) + c * m


def linie(abstand, breite):
    return 1 - stufe(abstand, breite * 0.55, breite * 1.25)


def steine(z, rund, ton, seed, stufen=5, luecke=3.0):
    """Töne gewölbter Steine (0..1) und Fugenmaske."""
    h = np.minimum(z.fuge, rund) / rund
    h = weich(np.sqrt(np.clip(h * (2 - h), 0, 1)), rund * 0.12) * rund
    l = licht(h) * 0.9
    t = 0.48 + l * 0.42 + (z.je(seed) - 0.5) * ton + (rauschen(seed + 5, 16) - 0.5) * 0.16
    return comic(t, stufen), linie(z.fuge + (rauschen(seed + 6, 12) - 0.5) * 3, luecke)


def risse(seed, felder, breite, anteil=0.5, biegung=70):
    z = Zellen(seed, felder, felder, 0.95, biegung, 26)
    da = rauschen(seed + 7, 70)
    grenze = np.quantile(da, 1 - anteil)
    return linie(z.fuge, breite * (0.35 + 1.0 * stufe(da, grenze, grenze + 0.2)) + 0.01) * stufe(da, grenze - 0.02, grenze + 0.03)


def punkte(seed, raster, anteil, r0, r1, kantig=0.5):
    """Verstreute runde Körner: Abstand zum Rand (positiv innen), Licht, Zellen."""
    z = Zellen(seed, raster, raster, 0.7, 10, 20)
    gross = r0 + (r1 - r0) * z.je(seed + 3)
    d = np.sqrt(z.dx**2 + (z.dy * 1.15) ** 2) + (rauschen(seed + 4, 9) - 0.5) * r1 * kantig
    drin = np.where(z.je(seed + 5) < anteil, gross - d, -99)
    return drin, -(z.dx * 0.6 + z.dy * 0.8) / gross, z


def koerner(bild, seed, raster, anteil, r0, r1, tinte, *toene, rand=3.0):
    drin, l, z = punkte(seed, raster, anteil, r0, r1)
    f = farbe(comic(0.5 + l * 0.42 + (z.je(seed + 8) - 0.5) * 0.2, 4), *toene)
    m = stufe(drin, -1, 1)[..., None]
    bild = ueber(bild, stufe(drin, -rand - 1.2, -rand + 1.2), tinte)
    return bild * (1 - m) + f * m


def erde():
    z = Zellen(11, 9, 9, 0.95, 46, 26)
    t, fuge = steine(z, 34, 0.16, 12, 4, 2.2)
    b = farbe(t * 0.75 + rauschen(14, 60) * 0.25, '5a4028', '785636', '93703f', 'ab8652')
    b = ueber(b, fuge * 0.75 * stufe(rauschen(15, 60), 0.25, 0.5), '35220f')
    b = koerner(b, 16, 26, 0.42, 3, 7, '3a2612', '7d5c38', 'b8935c', 'c9a66d', rand=2.0)
    return koerner(b, 19, 8, 0.4, 13, 24, '33210f', '6f6455', '9a8c78', 'c2b49c')


def fels():
    z = Zellen(21, 6, 7, 0.95, 60, 40)
    t, fuge = steine(z, 46, 0.22, 22, 5, 3.6)
    b = farbe(t, '35373d', '50535b', '6c7079', '8a8f99', 'abb1ba')
    b = ueber(b, risse(24, 9, 2.0, 0.5) * 0.7, '2a2b31')
    return ueber(b, fuge, '191a1f')


def kies():
    z = Zellen(31, 15, 15, 0.85, 22, 18)
    t, fuge = steine(z, 26, 0.34, 32, 5, 4.4)
    b = farbe(t, '3b3a3a', '5a5856', '7a7671', '9b958c', 'bdb6aa')
    return ueber(b, fuge, '1d1c1d')


def kohle():
    z = Zellen(41, 8, 8, 0.95, 14, 40)
    # Bruchflächen: je Brocken drei ebene Facetten statt einer Wölbung.
    w = np.arctan2(z.dy, z.dx) + z.je(42) * 6.283
    facette = np.floor((w % 6.2831) / 6.2831 * (3 + np.floor(z.je(43) * 2.99)))
    ton = np.abs(np.sin(facette * 12.9898 + z.je(44) * 78.2)) * 0.62 + 0.12
    b = farbe(comic(ton + (rauschen(45, 14) - 0.5) * 0.14, 5), '1f2126', '32353c', '484c55', '666b76')
    kante = np.abs(((w % 6.2831) / 6.2831 * (3 + np.floor(z.je(43) * 2.99))) % 1 - 0.5) > 0.485
    b = ueber(b, weich(kante.astype(np.float32), 1.0) * 0.8, '9aa1ad')
    return ueber(b, linie(z.fuge, 4.0), '0d0e11')


def moos():
    b = farbe(comic(rauschen(51, 46), 4), '3c5222', '4f6a2a', '668535')
    for s, raster, r0, r1 in ((52, 12, 26, 40), (53, 16, 18, 30), (54, 22, 11, 20)):
        b = koerner(b, s, raster, 0.62, r0, r1, '2a3b16', '46602a', '6b8c38', '8fb04a', rand=2.6)
    b = koerner(b, 57, 7, 0.3, 18, 30, '262c1a', '6a6c62', '94968a', 'bcbeb0')
    return koerner(b, 58, 34, 0.25, 2, 4, '36491c', 'a7c65c', 'c0dc74', rand=1.4)


def blaetter(seed, anzahl, lang, schmal, toene, tinte):
    r = np.random.default_rng(seed)
    bild = Image.new('RGB', (N, N), '#' + tinte)
    d = ImageDraw.Draw(bild)
    for k in range(anzahl):
        x, y, w = r.random() * N, r.random() * N, r.random() * 6.283
        l, b = lang * (0.7 + 0.6 * r.random()), schmal * (0.7 + 0.6 * r.random())
        # Spätere (obere) Blätter sind heller: Tiefe.
        i = min(len(toene) - 1, int((k / anzahl * 0.75 + r.random() * 0.3) * len(toene)))
        form = [(-l, 0), (-l * 0.5, -b * 0.8), (0, -b), (l * 0.55, -b * 0.62), (l, 0),
                (l * 0.55, b * 0.62), (0, b), (-l * 0.5, b * 0.8)]
        c, s = np.cos(w), np.sin(w)
        p = [(x + u * c - v * s, y + u * s + v * c) for u, v in form]
        halb = [p[0], *p[1:5]] if c * 0.8 - s * 0.6 > 0 else [p[4], *p[5:], p[0]]
        for ox in (-N, 0, N):
            for oy in (-N, 0, N):
                if not (-60 < x + ox < N + 60 and -60 < y + oy < N + 60):
                    continue
                q = [(u + ox, v + oy) for u, v in p]
                d.polygon(q, fill='#' + toene[i])
                d.polygon([(u + ox, v + oy) for u, v in halb], fill='#' + toene[min(len(toene) - 1, i + 1)])
                d.line([*q, q[0]], fill='#' + tinte, width=3)
                d.line([q[0], q[4]], fill='#' + tinte, width=2)
    return np.asarray(bild, np.float32)


def hecke():
    return blaetter(61, 2600, 25, 11, ['235236', '2d6a3f', '3b8349', '529c52', '78b85f'], '12301f')


def holz():
    y = Y + (rauschen(71, 90, 2.2, 1.0) - 0.5) * 120
    h = (y / N * 9) % 1  # neun Fasern hoch, kachelt senkrecht
    ton = 0.55 + (np.floor(y / N * 9) % 9 * 0.37 % 1 - 0.5) * 0.3 - stufe(h, 0.55, 1) * 0.35 + stufe(h, 0.0, 0.12) * 0.12
    fein = np.abs(np.sin(y / N * np.pi * 9 * 5 + rauschen(72, 60, 3.0) * 4))
    b = farbe(comic(ton + (rauschen(73, 26, 4.0) - 0.5) * 0.3, 5), '4a3018', '6b4826', '8b6236', 'aa7f4b', 'c59c66')
    b = ueber(b, linie(fein * 9, 2.4) * stufe(rauschen(74, 60, 3.0), 0.45, 0.62) * 0.65, '3b2511')
    b = ueber(b, linie(np.minimum(h, 1 - h) * N / 9, 4.0), '26160a')
    drin, _, z = punkte(76, 4, 0.5, 26, 42)
    d = np.sqrt(z.dx**2 + (z.dy * 1.7) ** 2)
    ringe = np.abs(np.sin(d / 5.2))
    m = stufe(drin, -1, 1)
    b = b * (1 - m[..., None]) + farbe(comic(0.2 + ringe * 0.5, 3), '3f2814', '7a5430', '9a7040') * m[..., None]
    return ueber(b, linie(np.abs(drin + 1), 3.4), '26160a')


def sand():
    y = Y + (rauschen(81, 100, 1.6) - 0.5) * 130
    h = (y / N * 8) % 1
    welle = np.where(h < 0.68, h / 0.68, (1 - h) / 0.32)
    b = farbe(comic(0.2 + welle * 0.62 + (rauschen(82, 60) - 0.5) * 0.22, 5), 'a9834e', 'c39c62', 'd9b67b', 'ebcf97', 'f6e2b4')
    kamm = np.abs(h - 0.70) * N / 8
    b = ueber(b, linie(kamm, 3.4) * stufe(rauschen(83, 50), 0.3, 0.55) * 0.85, '7d5a2c')
    return koerner(b, 84, 40, 0.3, 1.6, 3.2, 'a27d48', 'f3dda9', 'fff0c9', rand=1.2)


def schnee():
    z = Zellen(91, 6, 6, 0.95, 90, 44)
    h = weich(np.minimum(z.fuge, 60) / 60, 14) * 60
    t = 0.66 + licht(h) * 0.42 + (rauschen(92, 30) - 0.5) * 0.12
    b = farbe(comic(t, 5), 'a9c0d8', 'c3d5e6', 'dbe7f2', 'ecf3f9', 'ffffff')
    b = ueber(b, linie(z.fuge, 2.6) * stufe(rauschen(93, 60), 0.42, 0.6) * 0.7, '7893b0')
    return koerner(b, 94, 30, 0.22, 1.8, 3.6, 'b7cde0', 'ffffff', 'ffffff', rand=1.4)


def eis():
    z = Zellen(101, 5, 5, 0.95, 26, 50)
    richtung = z.je(102) * 6.283
    glanz = (z.dx * np.cos(richtung) + z.dy * np.sin(richtung)) / 160
    t = 0.46 + glanz * 0.5 + (z.je(103) - 0.5) * 0.26
    streif = np.abs(((X + Y) / N * 6 + rauschen(104, 80)) % 1 - 0.5)
    b = farbe(comic(t, 6), '3f86b4', '5fa6cd', '84c2e0', 'abdaee', 'd3effa')
    b = ueber(b, stufe(streif, 0.44, 0.47) * 0.4, 'e6f8ff')
    b = ueber(b, risse(105, 8, 2.2, 0.5) * 0.85, 'effbff')
    b = ueber(b, linie(np.abs(z.fuge - 5.5), 2.4) * 0.75, 'f4fdff')
    return ueber(b, linie(z.fuge, 3.4), '2a648c')


def basalt():
    z = Zellen(111, 7, 7, 0.9, 40, 34)
    t, _ = steine(z, 42, 0.2, 112, 5, 3)
    b = farbe(t, '2b2524', '443b39', '625755', '857875', 'a59894')
    glut = z.fuge + (rauschen(114, 24) - 0.5) * 9
    b = ueber(b, linie(glut, 11.0), '1a100d')
    b = ueber(b, linie(glut, 7.0), 'c8400f')
    return ueber(b, linie(glut, 3.4), 'ffb03a')


def obsidian():
    z = Zellen(121, 5, 6, 0.95, 20, 60)
    richtung = z.je(122) * 6.283
    u = z.dx * np.cos(richtung) + z.dy * np.sin(richtung)
    # Muschelbruch: Bögen um einen Punkt am Rand der Scherbe.
    d = np.sqrt((z.dx - 120 * np.cos(richtung)) ** 2 + (z.dy - 120 * np.sin(richtung)) ** 2)
    bogen = np.abs((d / 26) % 1 - 0.5)
    b = farbe(comic(0.42 + u / 330 + (z.je(123) - 0.5) * 0.3, 5), '22222b', '34343f', '4b4b59', '6a6a7c')
    b = ueber(b, stufe(bogen, 0.44, 0.49) * 0.5, '7f8096')
    b = ueber(b, linie(np.abs(z.fuge - 6), 2.4) * stufe(-u, 0, 60), 'b9bbd2')
    return ueber(b, linie(z.fuge, 4.0), '0f0f15')


def pilz():
    b = farbe(comic(rauschen(131, 40), 4), '3a2a4a', '4d3862', '634a7c')
    z = Zellen(132, 9, 9, 0.95, 70, 30)
    b = ueber(b, linie(z.fuge, 11), '2a1b38')
    b = ueber(b, linie(z.fuge, 7.5), '9563b8')
    b = ueber(b, linie(np.abs(z.fuge - 1), 2.4) * 0.8, 'c79be2')
    b = koerner(b, 134, 9, 0.5, 20, 38, '24162f', '7c4a9a', 'a870c4', 'd3a5e6')
    b = koerner(b, 135, 20, 0.28, 5, 9, '2b3a1a', '8fb23c', 'c2e06a', rand=2.4)
    return koerner(b, 136, 34, 0.2, 2, 3.5, '6d4687', 'ead2f4', 'f8ecfc', rand=1.2)


def regolith():
    b = farbe(comic(0.5 + (rauschen(141, 44) - 0.5) * 0.9 + licht(rauschen(142, 26) * 30) * 0.3, 5), '57585c', '6c6d72', '828389', '989aa0')
    b = koerner(b, 143, 24, 0.4, 3, 7, '3d3e42', '77787d', 'a5a6ac', rand=1.8)
    for s, raster, anteil, r0, r1 in ((145, 9, 0.45, 13, 24), (147, 4, 0.7, 40, 68)):
        drin, l, _ = punkte(s, raster, anteil, r0, r1, 0.12)
        rand = r1 * 0.24
        wall = stufe(drin, -rand - 1, -rand + 1)
        b = b * (1 - wall[..., None]) + farbe(comic(0.55 + l * 0.35, 4), '66676c', '94959b', 'c3c4ca') * wall[..., None]
        innen = stufe(drin, -1, 1)
        b = b * (1 - innen[..., None]) + farbe(comic(0.42 - l * 0.5, 4), '3b3c41', '55565b', '7b7c82') * innen[..., None]
        b = ueber(b, linie(np.abs(drin), 2.6), '2b2c30')
        b = ueber(b, linie(np.abs(drin + rand), 2.4), '2f3035')
    return b


def beton():
    b = farbe(comic(0.5 + (rauschen(151, 70) - 0.5) * 0.8 + (rauschen(152, 12) - 0.5) * 0.25, 5), '7c7b78', '908f8b', 'a3a29d', 'b5b4ae')
    b = koerner(b, 153, 30, 0.3, 2, 4.5, '6c6b68', '878682', 'a9a8a3', rand=1.0)
    fugen = np.minimum(np.minimum(X % 512, 512 - X % 512), np.minimum(Y % 512, 512 - Y % 512))
    b = ueber(b, linie(np.abs(fugen - 7), 3.0) * 0.7, 'c9c8c2')
    b = ueber(b, linie(fugen, 5.0), '4a4947')
    # Je Platte vier Ankerlöcher.
    ax, ay = np.abs(X % 512 - 256) - 170, np.abs(Y % 512 - 256) - 170
    loch = np.sqrt(ax**2 + ay**2)
    b = ueber(b, linie(loch, 17), '5b5a57')
    b = ueber(b, linie(np.abs(loch - 16), 3.4), '3b3a38')
    r = risse(157, 5, 3.6, 0.42, 110)
    b = ueber(b, np.roll(r, (3, 3), (0, 1)) * 0.8, 'cfcec8')
    return ueber(b, r, '33322f')


ALLE = {f.__name__: f for f in (basalt, beton, eis, erde, fels, hecke, holz, kies, kohle, moos, obsidian, pilz, regolith, sand, schnee)}


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    ziel = Path(sys.argv[1])
    ziel.mkdir(parents=True, exist_ok=True)
    for name in sys.argv[2:] or ALLE:
        roh = np.clip(ALLE[name](), 0, 255)
        klein = roh.reshape(AUS, 2, AUS, 2, 3).mean((1, 3))
        Image.fromarray(np.round(klein).astype(np.uint8)).save(ziel / f'{name}.webp', quality=82, method=6)
        print(name, flush=True)


if __name__ == '__main__':
    main()
