#!/usr/bin/env python3
"""Sichtung der alten Bögen (2026-12-27): sperrt falsche Rollen, tauscht verwechselte und vergrößert zu kleine Flugbilder.

Aufruf: python3 scripts/sprites-erzeugen/boegen-sichten.py   (einmalig gelaufen; ein zweiter Lauf ändert nichts)
Gesperrt heißt `identitaet.rollen.<rolle>: false`; das Spiel bewegt dann das Seitenbild. „nicht genannt“ genügt nicht:
Bei einer geprüften Figur zeigt `freigabeFuer` Ruhe, Hocke, Sprung und Gang, solange sie nicht ausdrücklich gesperrt sind.
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage

WURZEL = Path(__file__).resolve().parents[2]
BLAETTER = WURZEL / 'src/client/assets/sprite-sheets'
BEWEGUNG = ('idle', 'hocke', 'luft', 'walk')
ALLES = (*BEWEGUNG, 'tod')
SPERREN = {
    'beasts/10_flame-jaws': (ALLES, 'Größe springt, Schwanz fehlt'),
    'beasts/20_decay-spawn': (BEWEGUNG, 'Größe springt, graue Reste'),
    'datacult/10_quantum-qubit-knight': (BEWEGUNG, 'wechselnde Ritter ohne Lanze, graue Reste'),
    'machina/00_chassis-endo-t8': (('idle', 'walk'), 'Größe springt, kein echter Schritt'),
    'machina/01_slasher-cyber-jax': (('idle', 'walk'), 'kein echter Schritt'),
    'machina/10_recon-luchs-01': (('idle',), 'zu klein'),
    'machina/11_heavy-battery-moerser-bot': (('luft',), 'Strichreste'),
    'machina/12_ordnance-rail-viper': (('hocke', 'luft', 'tod'), 'Ketten fehlen'),
    'machina/20_grid-drifter-datastream': (ALLES, 'andere Figur mit Zylinder'),
    'machina/21_proxy-glitch-hack': (('idle', 'walk'), 'Größe springt'),
    'machina/22_overlord-kernel-panic': (('luft',), 'andere Kleidung'),
    'rodentia/01_berzerker-fang': (BEWEGUNG, 'wechselnde Figur und Blickrichtung'),
    'rodentia/10_sharpshooter-quill': (BEWEGUNG, 'wechselnde Kleidung'),
    'rodentia/12_volley-captain-spark': (BEWEGUNG, 'wechselnde Rüstung und Blickrichtung'),
    'rodentia/20_alchemage-nibble': (BEWEGUNG, 'wechselnde Kleidung'),
    'rodentia/21_technomancer-squeak': (BEWEGUNG, 'andere Figur mit Rucksack'),
    'shinobi/21_talisman-sorcerer-jun': (ALLES, 'anderer Roboter'),
    'undead/00_bone-racker-karl': (ALLES, 'wechselnde Rüstung'),
    'undead/01_grave-zombie-kauer': (ALLES, 'wechselnde Kleidung'),
    'xeno/12_plasma-maw-zorg': (ALLES, 'grüne Flecken, andere Figur'),
    'xeno/20_harbinger-zeta': (ALLES, 'grüne Flecken, andere Figur'),
}
# Die Bögen sind sauber, nur Hocke und Sprung waren verwechselt: (Hocke, Sprung).
TAUSCH = {f: (2, 3) for f in ('undead/12_vessel-plague-skull', 'undead/20_lich-king-alistair', 'undead/21_scribe-necro-silas', 'undead/22_banshee-beatrice')}
ZIELHOEHE = {'machina/01_slasher-cyber-jax': 180, 'machina/10_recon-luchs-01': 186, 'machina/21_proxy-glitch-hack': 200}


def groesstes(im):
    a = np.asarray(im).copy()
    marken, n = ndimage.label(a[..., 3] > 40)
    if n > 1:
        haupt = marken == 1 + int(np.argmax(ndimage.sum(a[..., 3] > 40, marken, range(1, n + 1))))
        a[..., 3] = np.where(ndimage.binary_dilation(haupt, iterations=2), a[..., 3], 0)
    return Image.fromarray(a, 'RGBA')


def vergroessern(figur, hoehe, z):
    ort = (z % 4 * 256, z // 4 * 256)
    datei = BLAETTER / f'{figur}__aktion.webp'
    blatt = Image.open(datei).convert('RGBA')
    im = groesstes(blatt.crop((*ort, ort[0] + 256, ort[1] + 256)))
    im = im.crop(im.getchannel('A').point(lambda v: 255 * (v > 40)).getbbox())
    if im.height >= hoehe - 3:
        return
    s = min(hoehe / im.height, 244 / im.width)
    im = im.convert('RGBa').resize((round(im.width * s), round(im.height * s)), Image.LANCZOS).convert('RGBA')
    zelle = Image.new('RGBA', (256, 256), (0, 0, 0, 0))
    zelle.paste(im, ((256 - im.width) // 2, 240 - im.height))
    blatt.paste(zelle, ort)
    blatt.save(datei, quality=92, alpha_quality=100, method=4)
    print(figur, f'x{s:.2f}')


def main():
    pfad, ident = BLAETTER / 'manifest.json', WURZEL / 'docs/DesignRest/manifest-figur-ident.json'
    m, v = json.loads(pfad.read_text()), json.loads(ident.read_text())
    for figur, (rollen, grund) in SPERREN.items():
        e = m['figuren'][figur]['identitaet']
        e['rollen'] = {**e.get('rollen', {}), **{r: False for r in rollen}}
        e['sperrgrund'] = f'{grund} (Sichtprüfung 2026-12-27)'
    for figur, (hocke, luft) in TAUSCH.items():
        for e in (m['figuren'][figur], v['figuren'][figur]):
            e['rollen'].update(hocke=hocke, luft=luft)
        r = v['figuren'][figur]['identitaet']['rollen']
        r['hocke']['zellen'], r['luft']['zellen'] = [hocke], [luft]
    for figur, hoehe in ZIELHOEHE.items():
        vergroessern(figur, hoehe, m['figuren'][figur]['rollen']['luft'])
    for p, j in ((pfad, m), (ident, v)):
        p.write_text(json.dumps(j, indent=1, ensure_ascii=False) + '\n')
    print(len(SPERREN), 'Figuren mit Sperren,', len(TAUSCH), 'getauscht')


if __name__ == '__main__':
    main()
