#!/usr/bin/env python3
"""Eigene Flugbilder für Waffen, die sich vorher Leuchtkugel, Rakete oder Patrone teilten (Auftrag B6, N-09).

Zeichnet 32-px-Zellen (4-fach groß, dann verkleinert, dunkler Umriss) und setzt sie an ihre Stelle im Atlas;
Lage, Größe und Anker im Manifest bleiben. Flugrichtung ist rechts, der Schweif liegt links.

    python3 scripts/geschosse-eigen.py [--bogen datei.png]

Nach einem Lauf von `waffen-sprites.py` erneut ausführen. Braucht Pillow.
"""
import json
import math
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ORDNER = Path(__file__).resolve().parent.parent / 'src/client/assets/weapon-sprites'
Z, F = 32, 8


class Blatt:
    def __init__(self):
        self.bild = Image.new('RGBA', (Z * F, Z * F))
        self.d = ImageDraw.Draw(self.bild)

    @staticmethod
    def p(punkte):
        return [(x * F, y * F) for x, y in punkte]

    def viel(self, punkte, f):
        self.d.polygon(self.p(punkte), fill=f)

    def kreis(self, x, y, r, f, ry=None):
        ry = r if ry is None else ry
        self.d.ellipse([(x - r) * F, (y - ry) * F, (x + r) * F, (y + ry) * F], fill=f)

    def ring(self, x, y, r, f, b, ry=None):
        ry = r if ry is None else ry
        self.d.ellipse([(x - r) * F, (y - ry) * F, (x + r) * F, (y + ry) * F], outline=f, width=round(b * F))

    def linie(self, punkte, f, b):
        self.d.line(self.p(punkte), fill=f, width=round(b * F), joint='curve')

    def schweif(self, x, *toene):
        for i, f in enumerate(toene):
            h = 5.5 - i * 1.7
            self.viel([(x, 16 - h), (x, 16 + h), (3 + i * 3, 16 + h * 0.2), (6 + i * 2, 16), (2 + i * 3, 16 - h * 0.3)], f)

    def fertig(self, umriss='#1b1420'):
        klein = self.bild.resize((Z, Z), Image.BOX)
        a = klein.getchannel('A').point(lambda v: 255 if v > 110 else 0)
        rand = a.filter(ImageFilter.MaxFilter(3))
        aus = Image.new('RGBA', (Z, Z))
        aus.paste(Image.new('RGBA', (Z, Z), umriss), (0, 0), rand)
        voll = klein.copy()
        voll.putalpha(a)
        aus.alpha_composite(voll)
        return aus


def stern(x, y, r, innen, zacken, drehung=0.0):
    return [(x + math.cos(drehung + i * math.pi / zacken) * (r if i % 2 == 0 else innen),
             y + math.sin(drehung + i * math.pi / zacken) * (r if i % 2 == 0 else innen)) for i in range(zacken * 2)]


def rakete(b, rumpf, spitze, flosse, laenge=17, dick=4.2, band=None):
    x = 28 - laenge
    b.viel([(x, 16 - dick * .7), (x - 7, 16 - 1), (x - 5, 16), (x - 8, 17), (x, 16 + dick * .7)], '#f0701c')
    b.viel([(x, 16 - dick * .4), (x - 4, 16), (x, 16 + dick * .4)], '#ffe06a')
    b.viel([(x + 5, 16), (x - 1, 16 - dick * 2), (x - 1, 16 + dick * 2)], flosse)
    b.viel([(x, 16 - dick), (24, 16 - dick), (24, 16 + dick), (x, 16 + dick)], rumpf[0])
    b.viel([(x, 16 - dick), (24, 16 - dick), (24, 16 - dick * .3), (x, 16 - dick * .3)], rumpf[1])
    b.viel([(23, 16 - dick), (27, 16 - dick * .6), (30, 16), (27, 16 + dick * .6), (23, 16 + dick)], spitze)
    if band:
        b.viel([(18, 16 - dick), (20.5, 16 - dick), (20.5, 16 + dick), (18, 16 + dick)], band)


def z033(b):  # Zauberstab: Stern mit Funken
    b.schweif(18, '#e0607a', '#ffb3a8')
    b.viel(stern(21, 16, 10, 4.2, 5, -.3), '#ff8d7a')
    b.viel(stern(21, 16, 6, 2.6, 5, -.3), '#fff0c8')


def z034(b):  # Zauberbolzen: Blitz
    b.viel([(2, 13), (15, 9), (13, 14), (30, 12), (15, 24), (17, 18), (4, 20)], '#8f4fe0')
    b.viel([(8, 14.5), (16, 12), (14.5, 16), (25, 14), (17, 20), (18.5, 16.5), (8, 17.5)], '#e7ccff')


def z041(b):
    rakete(b, ('#8fa0ac', '#d5dee4'), '#3f9be0', '#2f6fae', 11, 2.8)


def z042(b):  # Feuerwerk
    rakete(b, ('#d8357e', '#ff86bd'), '#ffd23e', '#37b6c9', 14, 3.6, '#fff3b0')
    for x, y, f in ((3, 8, '#ffd23e'), (6, 25, '#6ff0d8'), (9, 5, '#ff8fd0')):
        b.viel(stern(x, y, 2.6, 1, 4), f)


def z045(b):
    rakete(b, ('#4d5a3a', '#7e8e5c'), '#c9372c', '#38432a', 19, 5.8, '#e8b93a')


def z036(b):
    rakete(b, ('#c9772c', '#f0ae62'), '#4a4a55', '#7d3b1c', 15, 4)


def z069(b):
    rakete(b, ('#4a5470', '#8390b4'), '#f0a02c', '#2e3650', 18, 5, '#c9372c')


def z054(b):  # Schrot
    for x, y, r in ((26, 16, 2.6), (20, 9.5, 2.3), (21, 22.5, 2.3), (14, 15, 2.3), (12, 7, 1.8), (11, 24, 1.8)):
        b.linie([(x - 7, y), (x, y)], '#ffcf6b', r * .8)
        b.kreis(x, y, r, '#6d717a')
        b.kreis(x - .5, y - .7, r * .5, '#dfe3ea')


def z074(b):  # Verderbnis: Totenkopf
    b.schweif(18, '#2f7a45', '#74d06a')
    b.kreis(21, 14.5, 8.5, '#b9f0a4', 8)
    b.viel([(17, 20), (25.5, 20), (25, 26), (17.5, 26)], '#b9f0a4')
    b.kreis(18.5, 15, 2.3, '#17321d')
    b.kreis(25, 15, 2.3, '#17321d')
    b.viel([(21, 20.5), (22.4, 18), (23.6, 20.5)], '#17321d')
    b.linie([(20, 23), (20, 26)], '#17321d', .9)
    b.linie([(23, 23), (23, 26)], '#17321d', .9)


def z075(b):  # Tornado
    for y, r, x, f in ((5, 11, 16, '#e9f0f4'), (10, 9, 18, '#bccad4'), (15, 7, 16, '#e9f0f4'), (20, 5, 17, '#a5b6c2'), (24.5, 3.4, 15, '#d5e0e6'), (28, 1.8, 16, '#a5b6c2')):
        b.kreis(x, y, r, f, 2.9)
        b.linie([(x - r * .7, y + .8), (x + r * .4, y + 1.2)], '#6f8492', .9)


def z076(b):  # Portalring
    b.kreis(17, 16, 9.5, '#241a4a', 12.5)
    b.ring(17, 16, 10, '#5a6cf0', 3.4, 13)
    b.ring(17, 16, 8.6, '#b9c8ff', 1.2, 11.4)
    b.linie([(13, 20), (17, 11), (21, 19)], '#8f7bff', 1.4)


def z077(b):  # Schwarzes Loch
    b.kreis(16, 16, 14, '#7a35c8', 5)
    b.kreis(16, 16, 11, '#ffb35c', 3)
    b.kreis(16, 16, 7.6, '#08050f')
    b.ring(16, 16, 8, '#e9b8ff', 1.1)
    b.viel([(3, 16), (29, 16), (24, 19), (8, 19)], '#ffcf8a')


def z078(b):  # Voodoopuppe
    b.linie([(10, 15), (16, 17), (22, 15)], '#a8713c', 4.4)
    b.linie([(16, 17), (12.5, 28)], '#a8713c', 4.4)
    b.linie([(16, 17), (19.5, 28)], '#a8713c', 4.4)
    b.kreis(16, 19, 4.4, '#c99150', 5.6)
    b.kreis(16, 8.5, 6.4, '#c99150')
    b.linie([(12.5, 7), (15, 9.5)], '#3a2210', 1)
    b.linie([(15, 7), (12.5, 9.5)], '#3a2210', 1)
    b.kreis(19, 8.2, 1.3, '#3a2210')
    b.linie([(13.5, 12), (18.5, 12)], '#3a2210', .9)
    b.kreis(16.8, 18, 1.8, '#d8322c')
    b.linie([(17, 18), (28, 11)], '#dfe3ea', 1.1)
    b.kreis(28, 11, 1.9, '#5fb4ff')


def z080(b):  # Psionische Welle
    for x, r, f in ((10, 6, '#a03a78'), (16, 9.5, '#d8559a'), (22, 13, '#ff9cc8')):
        b.d.arc([(x - r * .9) * F, (16 - r) * F, (x + r * .75) * F, (16 + r) * F], -78, 78, fill=f, width=round(3.2 * F))
    b.kreis(7, 16, 3, '#ffe0ef')


def z082(b):  # Goldener Mönch: Lotus
    for w in (-1.05, 1.05, -.55, .55, 0):
        x, y = 16 + math.sin(w) * 10.5, 21 - math.cos(w) * 14
        b.viel([(16, 25), (16 + (x - 16) * .5 - 3.6, 21 + (y - 21) * .5), (x, y), (16 + (x - 16) * .5 + 3.6, 21 + (y - 21) * .5)], '#f7c93c' if abs(w) != .55 else '#ffe58a')
    b.kreis(16, 23, 5.5, '#d9942a', 2.6)
    b.kreis(16, 17, 2.4, '#fffbe0')


def atom(b, bahn, kern, licht):
    for w in (0, 60, 120):
        e = Image.new('RGBA', b.bild.size)
        ImageDraw.Draw(e).ellipse([3 * F, 11 * F, 29 * F, 21 * F], outline=bahn, width=round(1.7 * F))
        b.bild.alpha_composite(e.rotate(w, center=(16 * F, 16 * F)))
    b.kreis(16, 16, 4.6, kern)
    b.kreis(14.8, 14.8, 1.8, licht)
    for x, y in ((28, 16), (10, 5), (9.5, 26.5)):
        b.kreis(x, y, 1.9, licht)


def z104(b):
    atom(b, '#5fb4ff', '#2f6fe0', '#e6f6ff')


def z140(b):
    atom(b, '#5ff0d0', '#e0588f', '#ffffff')


def z105(b):  # Schneeflocke
    for i in range(6):
        w = i * math.pi / 3
        c, s = math.cos(w), math.sin(w)
        b.linie([(16, 16), (16 + c * 13, 16 + s * 13)], '#9fdcff', 2.4)
        for v in (-.7, .7):
            b.linie([(16 + c * 7.5, 16 + s * 7.5), (16 + c * 7.5 + math.cos(w + v) * 5, 16 + s * 7.5 + math.sin(w + v) * 5)], '#d6f2ff', 1.8)
    b.kreis(16, 16, 3, '#ffffff')


def z142(b):  # Leerenritter: Klinge aus Leere
    b.viel([(2, 14), (11, 12.5), (11, 19.5), (2, 18)], '#3a2a6a')
    b.viel([(9, 9), (12.5, 9), (12.5, 23), (9, 23)], '#8f7bff')
    b.viel([(12.5, 11.5), (24, 11.5), (31, 16), (24, 20.5), (12.5, 20.5)], '#5b46b8')
    b.viel([(12.5, 11.5), (24, 11.5), (31, 16), (12.5, 16)], '#c3b6ff')


def z144(b):  # Kosmische Waffe: Komet
    b.schweif(20, '#5b8f2a', '#b8e04c', '#f4ffc0')
    b.kreis(22, 16, 7.5, '#8fd13a')
    b.viel(stern(22, 16, 6.8, 2.6, 4), '#fbffe0')


def z146(b):  # Giftige Welt
    b.kreis(16, 16, 10, '#4fae4a')
    b.kreis(13, 12, 5, '#8fe070', 3.4)
    b.kreis(20, 20, 3.4, '#2c6e34', 2.6)
    b.kreis(11, 20.5, 2, '#2c6e34')
    b.ring(16, 16, 15, '#d5f060', 1.8, 4.6)
    b.viel([(8, 10.6), (24, 10.6), (25.6, 15), (6.4, 15)], '#6cc75c')


def z149(b):  # Goldene Reliquie: Kelch mit Strahlen
    b.viel(stern(16, 12, 14, 7, 8), '#ffdf7a')
    b.viel([(9, 7), (23, 7), (21.5, 15), (18, 18.5), (14, 18.5), (10.5, 15)], '#e0a02a')
    b.viel([(9, 7), (14, 7), (14, 17.5), (10.5, 15)], '#fff0a8')
    b.viel([(14.6, 18), (17.4, 18), (18, 24), (22, 27), (10, 27), (14, 24)], '#c07f1c')
    b.kreis(17.6, 11.5, 1.9, '#d8322c')


def z150(b):  # Kosmischer Kern: Stern mit Galaxienarmen
    for v in (0, math.pi):
        bogen = [(16 + math.cos(v + t * .32) * (3 + t * 1.05), 16 + math.sin(v + t * .32) * (3 + t * 1.05)) for t in range(12)]
        b.linie(bogen, '#6f8dff', 4)
        b.linie(bogen, '#cfdcff', 1.4)
    b.kreis(16, 16, 5, '#ffe9b0')
    b.kreis(16, 16, 2.8, '#ffffff')


ZEICHNER = {f'pa_{n[1:]}': f for n, f in list(globals().items()) if n[0] == 'z' and n[1:].isdigit()}


def main():
    m = json.loads((ORDNER / 'manifest.json').read_text())
    atlanten = {}
    for wid, zeichne in sorted(ZEICHNER.items()):
        g = m['waffen'][wid]['projectile']
        name = g['atlas']
        a = atlanten.setdefault(name, Image.open(ORDNER / f'atlas_{name}.png').convert('RGBA'))
        b = Blatt()
        zeichne(b)
        a.paste(b.fertig(), (g['x'], g['y']))
    for name, a in atlanten.items():
        a.save(ORDNER / f'atlas_{name}.png', optimize=True)
    if '--bogen' in sys.argv:
        k = 6
        bogen = Image.new('RGB', (9 * Z * k, (len(ZEICHNER) + 8) // 9 * Z * k), '#5a6e82')
        for i, (_, zeichne) in enumerate(sorted(ZEICHNER.items())):
            b = Blatt()
            zeichne(b)
            z = b.fertig().resize((Z * k, Z * k), 0)
            bogen.paste(z, (i % 9 * Z * k, i // 9 * Z * k), z)
        bogen.save(sys.argv[sys.argv.index('--bogen') + 1])
    print(f'{len(ZEICHNER)} Geschosse gezeichnet')


if __name__ == '__main__':
    main()
