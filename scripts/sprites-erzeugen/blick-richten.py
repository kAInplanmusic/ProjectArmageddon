#!/usr/bin/env python3
"""Dreht Seitenbilder (und Zellen), die entgegen dem Manifest nach links schauen, nach rechts.

Aufruf: python3 scripts/sprites-erzeugen/blick-richten.py
Das Spiel spiegelt nach der Schussrichtung und setzt „rechts" voraus; ein linksschauendes Bild zielt sonst nach hinten.
Der Vermerk `gespiegelt` im Manifest verhindert, dass ein zweiter Lauf zurückdreht.
"""
import json
from pathlib import Path
from PIL import Image, ImageOps

ASSETS = Path(__file__).resolve().parents[2] / 'src/client/assets'
SEITEN = ['machina/22_overlord-kernel-panic', 'shinobi/21_talisman-sorcerer-jun', 'shinobi/22_vixen-kitsune',
          'undead/00_bone-racker-karl', 'xeno/12_plasma-maw-zorg']
EMOTION = ['machina/22_overlord-kernel-panic', 'shinobi/21_talisman-sorcerer-jun', 'shinobi/22_vixen-kitsune']
ZUSTAND = ['shinobi/22_vixen-kitsune']


def zellen_spiegeln(pfad):
    b = Image.open(pfad).convert('RGBA')
    for z in range(8):
        k = (z % 4 * 256, z // 4 * 256, z % 4 * 256 + 256, z // 4 * 256 + 256)
        b.paste(ImageOps.mirror(b.crop(k)), k[:2])
    b.save(pfad, quality=92, alpha_quality=100, method=4)


def main():
    pfad = ASSETS / 'characters-side/manifest.json'
    text = pfad.read_text(); m = json.loads(text)
    liste = m['figures']
    for f in SEITEN:
        e = liste[f + '.png']
        if e.get('gespiegelt'):
            continue
        bild = ASSETS / f'characters-side/{f}.png'
        ImageOps.mirror(Image.open(bild)).save(bild, optimize=True)
        e['anchor']['x'] = 255 - e['anchor']['x']
        e['gespiegelt'] = True
        if f in EMOTION:
            zellen_spiegeln(ASSETS / f'sprite-sheets-emotion/{f}__emotion.webp')
        if f in ZUSTAND:
            zellen_spiegeln(ASSETS / f'sprite-sheets/{f}__zustand.webp')
        print(f, 'gespiegelt')
    # Vorlagenbögen (Front | Seite, 512 x 256): rechte Hälfte und Anker ziehen mit.
    bogen = ASSETS / 'charactersheets/manifest.json'
    btext = bogen.read_text(); b = json.loads(btext)
    for f in SEITEN:
        s = b['sheets'][f + '.png']['side']
        if s['anchor'] == liste[f + '.png']['anchor']:
            continue
        datei = ASSETS / f'charactersheets/{f}.png'
        q = Image.open(datei); q.load()
        q.paste(ImageOps.mirror(q.crop((256, 0, 512, 256))), (256, 0)); q.save(datei, optimize=True)
        s['anchor'] = dict(liste[f + '.png']['anchor'])
    bogen.write_text(json.dumps(b, indent=1, ensure_ascii=False) + ('\n' if btext.endswith('\n') else ''))
    pfad.write_text(json.dumps(m, indent=2, ensure_ascii=False) + ('\n' if text.endswith('\n') else ''))


if __name__ == '__main__':
    main()
