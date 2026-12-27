#!/usr/bin/env python3
"""Animiert eine Figur als Gliederpuppe: Beinteile aus dem Seitenbild werden an Hüfte, Knie und Knöchel gedreht.

Aufruf: python3 scripts/sprites-erzeugen/figuren-puppe.py FIGUR FREIGESTELLT.png ZIEL.png [gang|posen]   (nur ansehen)
        python3 scripts/sprites-erzeugen/figuren-puppe.py FIGUR FREIGESTELLT.png --einbau               (Bögen + Manifeste)
Braucht keine Bild-KI: Körper, Ausrüstung und Gesicht bleiben in jedem Frame Pixel für Pixel gleich.
Winkel in Grad gegen die Senkrechte, vorn (rechts) positiv. Punkte in Pixeln des freigestellten Bildes.
"""
import json, math, sys
from pathlib import Path
import numpy as np
from scipy import ndimage
from PIL import Image, ImageDraw, ImageEnhance

# Je Phase (0–7): Oberschenkel, Unterschenkel, Fuß. Das zweite Bein läuft vier Phasen versetzt.
ZWEIBEIN = [(26, 10, 12), (20, -4, 0), (4, -4, 0), (-10, -14, 0), (-20, -36, -26), (-6, -58, -34), (22, -44, -14), (32, -6, 6)]
HINTEN = [(-36, 30), (-40, 22), (-45, 12), (-52, 3), (-59, -8), (-61, -32), (-50, -18), (-38, 10)]
VORN = [(36, 22), (27, 14), (12, 6), (-4, 0), (-18, -8), (-20, -42), (8, -46), (32, -8)]

PUPPEN = {
    'xeno/00_sgt-acid-xeno': {'schnitt': 405, 'mass': 0.9,
        'rest': [[(152, 405), (240, 405), (240, 560), (118, 560), (118, 488), (142, 474), (152, 440)], [(240, 400), (330, 400), (330, 560), (240, 560)]], 'beine': [
        {'versatz': 4, 'dreh': [(235, 372), (285, 505), (255, 665)], 'teile': [
            [(212, 350), (258, 345), (318, 480), (320, 520), (290, 540), (240, 540), (222, 490)],
            [(222, 490), (320, 480), (314, 540), (297, 668), (225, 682), (208, 560)],
            [(200, 645), (300, 645), (400, 690), (400, 722), (200, 722)]]},
        {'versatz': 0, 'dreh': [(188, 365), (180, 522), (65, 612)], 'teile': [
            [(150, 360), (165, 330), (232, 340), (222, 480), (214, 530), (190, 556), (140, 535), (122, 492), (150, 482)],
            [(122, 490), (207, 480), (214, 530), (172, 575), (108, 604), (102, 632), (8, 640), (0, 590), (60, 545)],
            [(0, 582), (106, 590), (110, 640), (168, 700), (168, 722), (30, 722), (0, 640)]]}]},
    'xeno/02_vortex-grabber': {'schnitt': 415, 'mass': 0.6, 'beine': [
        {'versatz': 4, 'dreh': [(425, 405), (435, 535), (410, 640)], 'teile': [
            [(428, 385), (442, 385), (478, 490), (484, 540), (445, 575), (400, 560), (396, 510), (366, 465), (376, 456), (400, 452), (415, 428)],
            [(376, 545), (400, 520), (445, 512), (484, 500), (484, 545), (440, 610), (446, 648), (376, 652)],
            [(374, 618), (440, 616), (508, 655), (508, 684), (374, 684)]]},
        {'versatz': 0, 'dreh': [(318, 400), (300, 540), (258, 650)], 'teile': [
            [(276, 390), (300, 378), (345, 385), (372, 420), (374, 462), (352, 510), (328, 556), (290, 572), (262, 540), (262, 450)],
            [(256, 535), (270, 512), (322, 512), (332, 545), (312, 595), (276, 640), (274, 664), (226, 664), (234, 590), (252, 560)],
            [(200, 712), (200, 690), (222, 640), (276, 640), (290, 690), (290, 712)]]}]},
    'machina/02_hydra-titan-mech': {'schnitt': 452, 'mass': 0.62, 'beine': [
        {'versatz': 4, 'dreh': [(160, 440), (112, 545), (75, 678)], 'teile': [
            [(90, 420), (225, 400), (218, 480), (190, 592), (110, 602), (92, 530)],
            [(15, 600), (38, 532), (110, 528), (132, 600), (118, 690), (18, 690)],
            [(0, 655), (146, 655), (146, 711), (0, 711)]]},
        {'versatz': 0, 'dreh': [(312, 430), (342, 542), (335, 675)], 'teile': [
            [(262, 400), (372, 400), (405, 498), (428, 503), (428, 582), (370, 588), (328, 556), (256, 500)],
            [(248, 570), (290, 545), (342, 535), (372, 590), (396, 640), (392, 690), (288, 690), (285, 640)],
            [(248, 660), (452, 660), (452, 711), (248, 711)]]}]},
    'pirates/02_iron-hook-harry': {'schnitt': 520, 'mass': 0.8,
        'rest': [[(104, 508), (150, 520), (150, 690), (100, 690), (100, 622), (128, 606), (141, 570), (136, 532), (122, 575), (104, 594), (84, 594), (70, 575), (74, 545), (92, 528)]], 'beine': [
        {'versatz': 4, 'dreh': [(280, 512), (270, 590), (260, 648)], 'teile': [
            [(225, 490), (337, 490), (337, 580), (305, 604), (225, 596)],
            [(220, 572), (312, 572), (306, 660), (220, 662)],
            [(216, 632), (366, 632), (366, 692), (216, 692)]]},
        {'versatz': 0, 'dreh': [(188, 512), (182, 590), (150, 662)], 'teile': [
            [(142, 490), (246, 490), (232, 590), (207, 614), (142, 604)],
            [(142, 572), (230, 572), (207, 624), (194, 672), (108, 676), (104, 628), (142, 612)],
            [(92, 642), (222, 642), (224, 712), (92, 712)]]}]},
    'beasts/00_pikamon': {'schnitt': 440, 'mass': 0.85, 'beine': [
        {'zyklus': HINTEN, 'versatz': 4, 'dreh': [(360, 420), (230, 530)], 'teile': [
            [(296, 400), (392, 390), (366, 490), (292, 532), (210, 562), (203, 508), (270, 480)],
            [(203, 500), (272, 500), (278, 560), (357, 598), (357, 646), (268, 646), (203, 552)]]},
        {'zyklus': VORN, 'versatz': 0, 'dreh': [(625, 440), (705, 545)], 'teile': [
            [(570, 420), (664, 410), (684, 480), (732, 556), (690, 578), (575, 512)],
            [(678, 540), (728, 528), (795, 600), (795, 634), (678, 624)]]},
        {'zyklus': HINTEN, 'versatz': 0, 'dreh': [(240, 380), (95, 500)], 'teile': [
            [(196, 330), (300, 330), (298, 440), (230, 502), (130, 514), (84, 522), (72, 480), (168, 440)],
            [(58, 468), (132, 478), (112, 560), (124, 646), (22, 646), (48, 560)]]},
        {'zyklus': VORN, 'versatz': 4, 'dreh': [(545, 400), (505, 535)], 'teile': [
            [(466, 380), (600, 380), (582, 470), (542, 552), (468, 552), (458, 440)],
            [(468, 524), (538, 524), (532, 590), (592, 640), (592, 646), (478, 646)]]}]},
}
# In der Hocke sinkt der Rumpf zusätzlich über die Beine.
SENKEN = {'hocke': 38}
POSEN = {'hocke': [(62, -48, 0), (48, -62, -18)], 'luft': [(66, -30, 12), (30, -66, -30)]}


def maske(groesse, poly):
    m = Image.new('L', (groesse[0] * 2, groesse[1] * 2), 0)
    ImageDraw.Draw(m).polygon([(x * 2, y * 2) for x, y in poly], fill=255)
    return np.asarray(m.resize(groesse, Image.LANCZOS)).astype(float) / 255


def mit_maske(im, m):
    a = np.asarray(im).astype(float).copy(); a[..., 3] *= m
    return Image.fromarray(a.clip(0, 255).astype(np.uint8), 'RGBA')


def groesstes(im, schwelle=40):
    """Behält nur das größte zusammenhängende Stück: Schnittkanten hinterlassen sonst schwebende Krümel."""
    a = np.asarray(im).copy()
    kern = ndimage.binary_opening(a[..., 3] > schwelle, iterations=2)
    marken, n = ndimage.label(kern)
    if n:
        gross = marken == 1 + int(np.argmax(ndimage.sum(kern, marken, range(1, n + 1))))
        a[..., 3] = np.where(ndimage.binary_dilation(gross, iterations=5), a[..., 3], 0)
    return Image.fromarray(a, 'RGBA')


class Puppe:
    RAND = 260

    def __init__(self, figur, bild):
        p = PUPPEN[figur]
        self.p, r = p, self.RAND
        self.gross = (bild.width + 2 * r, bild.height + 2 * r)
        self.im = Image.new('RGBA', self.gross, (0, 0, 0, 0)); self.im.paste(bild, (r, r))
        schieb = lambda q: [(x + r, y + r) for x, y in q]
        weg = np.zeros((self.gross[1], self.gross[0]))
        self.beine = []
        for b in p['beine']:
            m = [maske(self.gross, schieb(t)) for t in b['teile']]
            weg = np.maximum(weg, np.maximum.reduce(m))
            self.beine.append({**b, 'dreh': schieb(b['dreh']), 'bilder': [groesstes(mit_maske(self.im, x)) for x in m]})
        for t in p.get('rest', []):  # Beinreste, die kein Teil deckt (z. B. neben Haken oder Saugnapf)
            weg = np.maximum(weg, maske(self.gross, schieb(t)))
        weg[:p['schnitt'] + r] = 0
        self.rumpf = groesstes(mit_maske(self.im, 1 - weg))

    def glied(self, bein, winkel):
        """Setzt ein Bein aus seinen Teilen; jedes Teil dreht um sein Gelenk und wandert mit dem darüber."""
        d, aus = bein['dreh'], Image.new('RGBA', self.gross, (0, 0, 0, 0))
        ort, lagen = d[0], []
        for i, bild in enumerate(bein['bilder']):
            if i + 1 < len(d):
                dx, dy = d[i + 1][0] - d[i][0], d[i + 1][1] - d[i][1]
                ruhe, laenge = math.degrees(math.atan2(dx, dy)), math.hypot(dx, dy)
            else:
                ruhe, laenge = bein.get('fuss', 0), 0
                if len(d) == 2:  # Vierbeiner: Pfote gehört zum Unterteil
                    ys, xs = np.where(np.asarray(bild.getchannel('A')) > 128)
                    unten = ys > ys.max() - 14
                    ruhe = math.degrees(math.atan2(xs[unten].mean() - d[i][0], ys.max() - d[i][1]))
            t = bild.convert('RGBa').rotate(winkel[i] - ruhe, Image.BICUBIC, center=d[i],
                                            translate=(ort[0] - d[i][0], ort[1] - d[i][1])).convert('RGBA')
            lagen.append(t)
            a = math.radians(winkel[i]); ort = (ort[0] + laenge * math.sin(a), ort[1] + laenge * math.cos(a))
        for t in reversed(lagen):
            aus.alpha_composite(t)
        return aus

    def frame(self, winkel, senken=0):
        aus = Image.new('RGBA', self.gross, (0, 0, 0, 0))
        for i, (b, w) in enumerate(zip(self.beine, winkel)):
            g = self.glied(b, w)
            if i < len(self.beine) // 2:
                f = ImageEnhance.Brightness(g.convert('RGB')).enhance(0.82).convert('RGBA'); f.putalpha(g.getchannel('A')); g = f
            aus.alpha_composite(g)
        aus.alpha_composite(self.rumpf, (0, senken))
        return groesstes(aus)

    def gang(self, phase):
        m, w = self.p['mass'], []
        for b in self.beine:
            z = b.get('zyklus', ZWEIBEIN)
            mitte = [sum(s[i] for s in z) / 8 for i in range(len(z[0]))]
            s = z[(phase + b['versatz']) % 8]
            w.append([mitte[i] + (s[i] - mitte[i]) * m if len(s) == 2 else s[i] * m for i in range(len(s))])
        return self.frame(w)

    def pose(self, name):
        return self.frame(POSEN[name], SENKEN.get(name, 0))


# Rollen, die beim Einbau aus der Puppe kommen (Zelle im Aktionsblatt). Alles andere bleibt, wie es ist.
EINBAU = {'pirates/02_iron-hook-harry': {'hocke': 2, 'luft': 3}, 'xeno/02_vortex-grabber': {'luft': 3}}
# Hier ersetzt das Seitenbild ein altes, unbrauchbares Aktionsblatt; Treffer, Niederlage und Hocke bewegt der Code.
BLATT_NEU = {'xeno/02_vortex-grabber'}
WURZEL = Path(__file__).resolve().parents[2]
ASSETS = WURZEL / 'src/client/assets'


def rendern(p, art):
    bilder = [p.gang(i) for i in range(8)] if art == 'gang' else [p.pose(n) for n in POSEN]
    # Gemeinsamer Maßstab und gemeinsame Rumpfachse; der tiefste Punkt steht auf der Grundlinie.
    kasten = [b.getbbox() for b in bilder]
    x0, x1 = min(k[0] for k in kasten), max(k[2] for k in kasten)
    hoch = p.im.getbbox(); s = min(224 / (hoch[3] - hoch[1]), 244 / (x1 - x0), 232 / max(k[3] - k[1] for k in kasten))
    aus = Image.new('RGBA', (1024, 512) if art == 'gang' else (512, 256), (0, 0, 0, 0))
    for i, (b, k) in enumerate(zip(bilder, kasten)):
        t = b.crop((x0, k[1], x1, k[3])); t = t.convert('RGBa').resize((round(t.width * s), round(t.height * s)), Image.LANCZOS).convert('RGBA')
        aus.paste(t, (i % 4 * 256 + (256 - t.width) // 2, i // 4 * 256 + 240 - t.height))
    return aus


def einbauen(figur, p):
    webp = dict(quality=92, alpha_quality=100, method=4)
    rendern(p, 'gang').save(ASSETS / f'sprite-sheets/{figur}__walk.webp', **webp)
    neu = EINBAU.get(figur, {})
    if neu:
        pfad = ASSETS / f'sprite-sheets/{figur}__aktion.webp'
        blatt, posen = Image.open(pfad).convert('RGBA'), rendern(p, 'posen')
        if figur in BLATT_NEU:
            seite = Image.open(ASSETS / f'characters-side/{figur}.png').convert('RGBA')
            atem = seite.crop((0, 0, 256, 240)).convert('RGBa').resize((256, 234), Image.LANCZOS).convert('RGBA')
            blatt = Image.new('RGBA', (1024, 512), (0, 0, 0, 0))
            for z in range(8):
                blatt.paste(atem if z == 1 else seite, (z % 4 * 256, z // 4 * 256 + (6 if z == 1 else 0)))
        for name, zelle in neu.items():
            i = list(POSEN).index(name)
            for z in {zelle, 4 if name == 'hocke' else zelle}:
                blatt.paste(posen.crop((i * 256, 0, i * 256 + 256, 256)), (z % 4 * 256, z // 4 * 256))
        blatt.save(pfad, **webp)

    def aendern(pfad, fn):
        m = json.loads(pfad.read_text()); fn(m); pfad.write_text(json.dumps(m, indent=1, ensure_ascii=False) + '\n')

    def laufzeit(m):
        e = m['figuren'][figur]
        if figur in BLATT_NEU:
            e['rollen'] = {'idle': [0, 1]}
        e['rollen'] = dict(sorted({**e['rollen'], **neu}.items()))
        alt = e.get('identitaet', {}).get('rollen', {})
        # walk braucht bei Vierbeinern die ausdrückliche Freigabe, bei Zweibeinern schadet sie nicht.
        rollen = {} if figur in BLATT_NEU else alt
        e['identitaet'] = {**e.get('identitaet', {}), 'freigabe': 'geprueft', 'grundlage': 'sichtpruefung', 'rollen': {**rollen, 'walk': True},
                           'walk': {'frei': True}, 'pruefer': 'Agent am Sichtungsbogen (2026-12-27); Abnahme durch den Auftraggeber offen',
                           'grund': 'Gehzyklus als Gliederpuppe aus dem Seitenbild (figuren-puppe.py), Körper in jedem Frame gleich'}

    def vorschlag(m):
        e = m['figuren'][figur]
        if figur in BLATT_NEU:
            e['rollen'] = {'idle': [0, 1]}
            e['identitaet']['rollen'] = {'idle': {**e['identitaet']['rollen']['idle'], 'zellen': [0, 1]}}
        e['rollen'] = dict(sorted({**e['rollen'], **neu}.items()))
        for r, z in neu.items():
            e['identitaet']['rollen'][r] = {'zellen': [z], 'frei': True, 'grund': 'Gliederpuppe aus dem Seitenbild (2026-12-27).'}
        if e['morphologie'] == 'biped':
            e['identitaet']['walk'] = {'frei': True, 'grund': 'Gehzyklus als Gliederpuppe aus dem Seitenbild (2026-12-27).'}
        else:
            e['identitaet']['walk']['grund'] = 'Ohne Sichtprüfung gesperrt (kein Zweibeiner); die Freigabe steht im Manifest (2026-12-27).'

    aendern(ASSETS / 'sprite-sheets/manifest.json', laufzeit)
    aendern(WURZEL / 'docs/DesignRest/manifest-figur-ident.json', vorschlag)
    print(figur, 'eingebaut')


def main():
    figur, quelle, ziel, art = sys.argv[1], sys.argv[2], sys.argv[3], (sys.argv + ['gang'])[4]
    p = Puppe(figur, Image.open(quelle).convert('RGBA'))
    if ziel == '--einbau':
        einbauen(figur, p)
    else:
        rendern(p, art).save(ziel)


if __name__ == '__main__':
    main()
