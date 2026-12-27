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

# Kurzes Bein aus einem Stück (Robe, Stummelbein): Pendelwinkel um die verdeckte Hüfte und Hub in Pixeln.
STUMMEL = [(13, 0), (8, 0), (0, 0), (-8, 0), (-14, 0), (-8, 22), (4, 34), (13, 16)]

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
    # Ab hier (2026-12-27, zweites Paket): Vorlage ist das 256er-Seitenbild, zugeschnitten und auf 712 px Höhe vergrößert.
    'beasts/10_flame-jaws': {'schnitt': 545, 'mass': 0.9, 'beine': [
        {'stummel': True, 'versatz': 4, 'dreh': [(540, 530)], 'teile': [
            [(455, 590), (500, 550), (560, 575), (530, 610), (635, 640), (635, 680), (500, 680), (455, 625)]]},
        {'stummel': True, 'versatz': 0, 'dreh': [(320, 560)], 'teile': [
            [(250, 600), (318, 590), (318, 640), (355, 690), (355, 712), (208, 712), (208, 680), (246, 640)]]}]},
    'beasts/20_decay-spawn': {'schnitt': 400, 'mass': 0.85, 'glut': (400, 500), 'rest': [[(170, 660), (560, 640), (560, 712), (170, 712)]], 'beine': [
        {'versatz': 4, 'dreh': [(385, 385), (490, 525), (375, 592)], 'teile': [
            [(370, 370), (440, 395), (505, 510), (505, 560), (470, 560), (380, 495), (345, 440)],
            [(350, 570), (420, 530), (480, 520), (508, 535), (505, 560), (430, 592), (425, 625), (360, 625)],
            [(350, 580), (430, 576), (442, 640), (528, 658), (528, 692), (405, 692), (395, 652), (350, 612)]]},
        {'versatz': 0, 'dreh': [(285, 375), (325, 535), (222, 595)], 'teile': [
            [(245, 340), (310, 340), (345, 470), (352, 565), (300, 580), (270, 500), (236, 440)],
            [(190, 612), (198, 575), (270, 530), (348, 520), (348, 575), (290, 592), (255, 625)],
            [(195, 590), (262, 590), (285, 650), (335, 690), (335, 712), (210, 712), (215, 650)]]}]},
    'datacult/10_quantum-qubit-knight': {'schnitt': 490, 'mass': 0.7, 'beine': [
        {'versatz': 4, 'dreh': [(400, 440), (430, 535), (410, 650)], 'teile': [
            [(345, 500), (430, 440), (460, 500), (460, 560), (420, 588), (365, 560)],
            [(362, 545), (460, 540), (450, 600), (442, 668), (383, 668), (388, 600)],
            [(378, 640), (442, 632), (508, 680), (508, 702), (378, 702)]]},
        {'versatz': 0, 'dreh': [(255, 440), (238, 535), (188, 665)], 'teile': [
            [(198, 470), (300, 470), (296, 525), (264, 582), (212, 582), (198, 540)],
            [(172, 540), (268, 545), (252, 585), (218, 682), (160, 692), (176, 600)],
            [(148, 662), (224, 655), (224, 712), (148, 712)]]}]},
    'machina/00_chassis-endo-t8': {'schnitt': 392, 'mass': 0.85, 'beine': [
        {'versatz': 4, 'dreh': [(218, 385), (237, 520), (222, 640)], 'teile': [
            [(185, 360), (225, 350), (268, 480), (278, 520), (264, 562), (204, 562), (200, 490), (182, 440)],
            [(198, 500), (280, 500), (274, 560), (258, 652), (203, 662), (184, 580), (188, 550)],
            [(194, 625), (258, 628), (332, 670), (332, 692), (194, 692)]]},
        {'versatz': 0, 'dreh': [(145, 385), (140, 518), (98, 655)], 'teile': [
            [(98, 375), (175, 355), (192, 420), (184, 500), (178, 548), (125, 553), (98, 525), (100, 440)],
            [(98, 500), (181, 500), (181, 548), (166, 600), (126, 668), (68, 668), (73, 560)],
            [(58, 640), (126, 630), (182, 690), (182, 712), (58, 712)]]}]},
    'machina/01_slasher-cyber-jax': {'schnitt': 440, 'mass': 0.85, 'beine': [
        {'versatz': 4, 'dreh': [(362, 410), (320, 530), (302, 635)], 'teile': [
            [(338, 458), (374, 450), (370, 530), (352, 568), (283, 568), (283, 516), (338, 512)],
            [(281, 530), (354, 530), (338, 600), (334, 652), (280, 652)],
            [(272, 630), (336, 622), (372, 648), (372, 670), (272, 670)]]},
        {'versatz': 0, 'dreh': [(412, 400), (420, 515), (388, 662)], 'teile': [
            [(395, 370), (440, 370), (448, 500), (443, 548), (394, 548), (376, 500), (374, 455), (396, 440)],
            [(394, 495), (450, 495), (448, 548), (428, 600), (422, 668), (355, 668), (362, 600), (350, 560), (376, 520)],
            [(352, 645), (426, 643), (492, 692), (492, 712), (352, 712)]]}]},
    'machina/21_proxy-glitch-hack': {'schnitt': 480, 'mass': 0.75, 'beine': [
        {'versatz': 4, 'dreh': [(355, 460), (375, 555), (355, 650)], 'teile': [
            [(306, 470), (370, 430), (400, 500), (408, 560), (382, 588), (343, 572), (314, 520)],
            [(327, 560), (348, 545), (411, 545), (408, 588), (392, 652), (328, 662)],
            [(322, 635), (392, 633), (462, 675), (462, 692), (322, 692)]]},
        {'versatz': 0, 'dreh': [(268, 460), (290, 570), (248, 662)], 'teile': [
            [(224, 500), (240, 440), (300, 440), (314, 500), (318, 590), (290, 612), (260, 582), (230, 540)],
            [(228, 568), (260, 555), (321, 555), (321, 602), (292, 652), (283, 675), (220, 675)],
            [(212, 650), (288, 648), (328, 690), (328, 712), (212, 712)]]}]},
    'rodentia/01_berzerker-fang': {'schnitt': 595, 'mass': 0.8, 'beine': [
        {'stummel': True, 'versatz': 4, 'dreh': [(445, 550)], 'teile': [
            [(405, 598), (465, 585), (565, 655), (565, 692), (440, 692), (405, 650)]]},
        {'stummel': True, 'versatz': 0, 'dreh': [(395, 550)], 'teile': [
            [(338, 590), (412, 600), (415, 640), (475, 690), (475, 712), (340, 712), (332, 625)]]}]},
    'rodentia/10_sharpshooter-quill': {'schnitt': 510, 'mass': 0.75, 'beine': [
        {'versatz': 4, 'dreh': [(415, 480), (470, 560), (395, 625)], 'teile': [
            [(382, 500), (480, 485), (496, 540), (488, 585), (440, 608), (392, 572)],
            [(388, 570), (440, 558), (494, 562), (474, 604), (432, 642), (373, 642), (373, 608)],
            [(378, 605), (440, 608), (532, 670), (532, 692), (428, 692), (378, 652)]]},
        {'versatz': 0, 'dreh': [(300, 480), (312, 565), (268, 655)], 'teile': [
            [(290, 500), (382, 500), (358, 582), (322, 612), (274, 602), (250, 565), (252, 545)],
            [(243, 592), (272, 570), (348, 565), (334, 618), (288, 672), (243, 672)],
            [(216, 650), (296, 648), (312, 712), (216, 712)]]}]},
    'rodentia/12_volley-captain-spark': {'schnitt': 530, 'mass': 0.7, 'beine': [
        {'versatz': 4, 'dreh': [(420, 510), (420, 585), (395, 645)], 'teile': [
            [(352, 550), (472, 548), (468, 602), (442, 628), (352, 614)],
            [(352, 588), (464, 590), (444, 662), (352, 662)],
            [(352, 640), (442, 628), (517, 670), (517, 697), (352, 697)]]},
        {'versatz': 0, 'dreh': [(275, 505), (285, 580), (265, 660)], 'teile': [
            [(205, 520), (348, 520), (340, 582), (324, 622), (250, 614), (205, 582)],
            [(212, 585), (334, 598), (304, 672), (218, 672)],
            [(212, 645), (304, 643), (338, 712), (212, 712)]]}]},
    'rodentia/20_alchemage-nibble': {'schnitt': 612, 'mass': 0.9, 'beine': [
        {'stummel': True, 'versatz': 4, 'dreh': [(395, 565)], 'teile': [
            [(343, 600), (455, 600), (418, 645), (492, 672), (492, 692), (363, 692), (368, 650)]]},
        {'stummel': True, 'versatz': 0, 'dreh': [(290, 565)], 'teile': [
            [(236, 600), (338, 600), (314, 648), (337, 712), (260, 712), (264, 650)]]}]},
    'rodentia/21_technomancer-squeak': {'schnitt': 645, 'mass': 0.9, 'beine': [
        {'stummel': True, 'versatz': 4, 'dreh': [(355, 560)], 'teile': [
            [(355, 600), (405, 615), (402, 645), (502, 678), (502, 704), (425, 704), (340, 665)]]},
        {'stummel': True, 'versatz': 0, 'dreh': [(250, 560)], 'teile': [
            [(215, 638), (275, 645), (268, 665), (292, 712), (186, 712), (222, 670)]]}]},
    'shinobi/21_talisman-sorcerer-jun': {'schnitt': 470, 'mass': 0.8, 'rest': [[(403, 510), (318, 510), (318, 712), (403, 712)]], 'beine': [
        {'versatz': v, 'dreh': [(308, 445), (293, 578), (295, 672)], 'teile': [
            [(355, 470), (328, 430), (263, 430), (263, 490), (255, 540), (265, 602), (318, 602), (341, 560)],
            [(331, 570), (251, 560), (249, 612), (253, 688), (327, 688), (337, 620)],
            [(368, 660), (251, 652), (235, 712), (368, 712)]]} for v in (4, 0)]},
    'undead/00_bone-racker-karl': {'schnitt': 455, 'mass': 0.8, 'rest': [[(284, 450), (234, 455), (224, 530), (196, 520), (164, 530), (164, 700), (311, 700), (288, 540)]], 'beine': [
        {'versatz': v, 'dreh': [(111, 430), (111, 530), (68, 655)], 'teile': [
            [(148, 450), (74, 450), (72, 520), (94, 574), (142, 564), (158, 510)],
            [(144, 548), (96, 538), (56, 518), (48, 640), (42, 674), (104, 678), (118, 610)],
            [(148, 655), (38, 638), (34, 712), (148, 712)]]} for v in (4, 0)]},
    'undead/01_grave-zombie-kauer': {'schnitt': 505, 'mass': 0.75, 'beine': [
        {'versatz': 4, 'dreh': [(85, 440), (70, 560), (62, 645)], 'teile': [
            [(38, 520), (80, 520), (90, 570), (86, 604), (33, 594)],
            [(28, 570), (88, 572), (112, 604), (104, 662), (28, 662)],
            [(23, 640), (104, 628), (147, 652), (147, 682), (23, 682)]]},
        {'versatz': 0, 'dreh': [(200, 450), (218, 565), (198, 655)], 'teile': [
            [(190, 470), (268, 470), (268, 530), (254, 614), (160, 604), (160, 565), (190, 552)],
            [(156, 560), (254, 570), (244, 614), (238, 692), (158, 692), (163, 614)],
            [(152, 660), (238, 648), (308, 688), (308, 712), (152, 712)]]}]},
    'xeno/12_plasma-maw-zorg': {'schnitt': 440, 'mass': 0.75, 'beine': [
        {'versatz': 4, 'dreh': [(400, 445), (512, 530), (420, 595)], 'teile': [
            [(517, 490), (427, 430), (375, 470), (375, 525), (455, 562), (517, 570), (545, 540), (545, 500)],
            [(482, 538), (540, 520), (540, 565), (487, 612), (415, 628), (390, 592), (385, 520)],
            [(597, 695), (597, 652), (507, 606), (417, 585), (376, 600), (385, 695)]]},
        {'versatz': 0, 'dreh': [(285, 430), (250, 555), (190, 645)], 'teile': [
            [(340, 470), (257, 400), (230, 470), (216, 540), (230, 604), (277, 604), (320, 545)],
            [(267, 560), (217, 530), (202, 565), (165, 585), (140, 645), (207, 664), (250, 622)],
            [(234, 645), (155, 608), (105, 690), (105, 712), (234, 712)]]}]},
}
# In der Hocke sinkt der Rumpf zusätzlich über die Beine.
SENKEN = {'hocke': 38}
STUMMEL_POSEN = {'hocke': [(4, 0), (-4, 0)], 'luft': [(12, 0), (-14, 12)]}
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
        if 'glut' in p:  # Flammen hinter den Beinen laufen nach unten aus, sonst lägen sie im Gang vor dem Bein
            y0, y1 = p['glut']; a = np.asarray(self.im).astype(float).copy()
            hell = ndimage.binary_dilation((a[..., 0] > 165) & (a[..., 0] - a[..., 2] > 55) & (a[..., 1] > 95), iterations=3)
            verlauf = np.clip((y1 + r - np.arange(self.gross[1])) / (y1 - y0), 0, 1)[:, None]
            a[..., 3] *= np.where(hell, verlauf, 1); self.im = Image.fromarray(a.astype(np.uint8), 'RGBA')
        weg = np.zeros((self.gross[1], self.gross[0]))
        self.beine = []
        for b in p['beine']:
            m = [maske(self.gross, schieb(t)) for t in b['teile']]
            weg = np.maximum(weg, np.maximum.reduce(m))
            self.beine.append({**b, 'dreh': schieb(b['dreh']), 'bilder': [groesstes(mit_maske(self.im, x)) for x in m]})
        for t in p.get('rest', []):  # Beinreste, die kein Teil deckt (z. B. neben Haken oder Saugnapf)
            weg = np.maximum(weg, maske(self.gross, schieb(t)))
        weg[:p['schnitt'] + r] = 0
        # Schwebendes Beiwerk (Talismane, Hologramme, Flamme) bleibt; nur Krümel an den Schnittkanten fallen weg.
        ganz = np.asarray(mit_maske(self.im, 1 - weg)).copy(); kern = np.asarray(groesstes(Image.fromarray(ganz, 'RGBA')))
        marken, n = ndimage.label(ndimage.binary_dilation((ganz[..., 3] > 8) & (kern[..., 3] == 0), iterations=2))
        nah = set(np.unique(marken[ndimage.binary_dilation(weg > 0, iterations=12)]))
        for i in range(1, n + 1):
            if i not in nah and (marken == i).sum() > 60:
                kern = np.where((marken == i)[..., None], ganz, kern)
        self.rumpf = Image.fromarray(kern, 'RGBA')

    def glied(self, bein, winkel):
        """Setzt ein Bein aus seinen Teilen; jedes Teil dreht um sein Gelenk und wandert mit dem darüber."""
        d, aus = bein['dreh'], Image.new('RGBA', self.gross, (0, 0, 0, 0))
        if bein.get('stummel'):
            return bein['bilder'][0].convert('RGBa').rotate(winkel[0], Image.BICUBIC, center=d[0], translate=(0, -winkel[1])).convert('RGBA')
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
        return aus

    def gang(self, phase):
        m, w = self.p['mass'], []
        for b in self.beine:
            if b.get('stummel'):
                w.append([v * m for v in STUMMEL[(phase + b['versatz']) % 8]]); continue
            z = b.get('zyklus', ZWEIBEIN)
            mitte = [sum(s[i] for s in z) / 8 for i in range(len(z[0]))]
            s = z[(phase + b['versatz']) % 8]
            w.append([mitte[i] + (s[i] - mitte[i]) * m if len(s) == 2 else s[i] * m for i in range(len(s))])
        return self.frame(w)

    def pose(self, name):
        kurz = self.p['beine'][0].get('stummel')
        return self.frame((STUMMEL_POSEN if kurz else POSEN)[name], SENKEN.get(name, 0))


# Rollen, die beim Einbau aus der Puppe kommen (Zelle im Aktionsblatt). Alles andere bleibt, wie es ist.
EINBAU = {f: {'hocke': 2, 'luft': 3} for f in PUPPEN}
EINBAU['xeno/02_vortex-grabber'] = {'luft': 3}
for f in ('xeno/00_sgt-acid-xeno', 'machina/02_hydra-titan-mech', 'beasts/00_pikamon'):
    EINBAU[f] = {}
# Hier ersetzt das Seitenbild ein altes, unbrauchbares Aktionsblatt; eine freigegebene Niederlage-Zelle (7) bleibt.
BLATT_NEU = set(PUPPEN) - {'xeno/00_sgt-acid-xeno', 'machina/02_hydra-titan-mech', 'beasts/00_pikamon', 'pirates/02_iron-hook-harry'}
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


def tod_frei(figur):
    e = json.loads((ASSETS / 'sprite-sheets/manifest.json').read_text())['figuren'][figur]
    return e.get('identitaet', {}).get('rollen', {}).get('tod') is True and e['rollen'].get('tod') == 7


def einbauen(figur, p):
    tod = {'tod': 7} if tod_frei(figur) else {}
    webp = dict(quality=92, alpha_quality=100, method=4)
    rendern(p, 'gang').save(ASSETS / f'sprite-sheets/{figur}__walk.webp', **webp)
    neu = EINBAU.get(figur, {})
    if neu:
        pfad = ASSETS / f'sprite-sheets/{figur}__aktion.webp'
        blatt, posen = Image.open(pfad).convert('RGBA'), rendern(p, 'posen')
        if figur in BLATT_NEU:
            seite = Image.open(ASSETS / f'characters-side/{figur}.png').convert('RGBA')
            atem = seite.crop((0, 0, 256, 240)).convert('RGBa').resize((256, 234), Image.LANCZOS).convert('RGBA')
            alt = blatt; blatt = Image.new('RGBA', (1024, 512), (0, 0, 0, 0))
            for z in range(8):
                if z == 7 and tod_frei(figur):
                    blatt.paste(alt.crop((768, 256, 1024, 512)), (768, 256)); continue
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
            e['rollen'] = {'idle': [0, 1], **tod}
            for k in ('hockeHerkunft', 'hockeQuelle'):
                e.pop(k, None)
        e['rollen'] = dict(sorted({**e['rollen'], **neu}.items()))
        alt = e.get('identitaet', {}).get('rollen', {})
        # walk braucht bei Vierbeinern die ausdrückliche Freigabe, bei Zweibeinern schadet sie nicht.
        rollen = {'tod': True} if figur in BLATT_NEU and tod else {} if figur in BLATT_NEU else alt
        e['identitaet'] = {**e.get('identitaet', {}), 'freigabe': 'geprueft', 'grundlage': 'sichtpruefung', 'rollen': {**rollen, 'walk': True},
                           'walk': {'frei': True}, 'pruefer': 'Agent am Sichtungsbogen (2026-12-27); Abnahme durch den Auftraggeber offen',
                           'grund': 'Gehzyklus als Gliederpuppe aus dem Seitenbild (figuren-puppe.py), Körper in jedem Frame gleich'}
        if figur in BLATT_NEU:
            e['identitaet'].pop('sperrgrund', None)

    def vorschlag(m):
        e = m['figuren'][figur]
        if figur in BLATT_NEU:
            e['rollen'] = {'idle': [0, 1], **tod}
            alt = e['identitaet']['rollen']
            e['identitaet']['rollen'] = {'idle': {**alt['idle'], 'zellen': [0, 1]}, **({'tod': {**alt['tod'], 'zellen': [7]}} if tod else {})}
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
