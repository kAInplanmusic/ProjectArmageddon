#!/usr/bin/env python3
"""Baut gesichtete Bögen aus `figuren-neu.py` ins Spiel ein.

Aufruf: python3 scripts/sprites-erzeugen/figuren-einbauen.py ROH PLAN.json
PLAN.json: {"figuren": ["xeno/01_stalker-predax", ...], "spiegeln": {"figur:aktion": [0, 1], ...}}

Zellen des Aktionsblatts: 0/1 Ruhe, 2 Hocke, 3 Sprung, 5 getroffen, 7 besiegt. Die zweite Ruhezelle wird aus der ersten
abgeleitet (2,5 % gestaucht), weil die Bild-KI sie bis zu 15 % kleiner zeichnet und die Figur sonst beim Atmen pumpt.
"""
import json, sys
from pathlib import Path
from PIL import Image, ImageOps

sys.path.insert(0, str(Path(__file__).parent))
from figuren_schneiden import BODEN, ZELLE, schneide  # noqa: E402

ASSETS = Path(__file__).resolve().parents[2] / 'src/client/assets'


def kasten(z):
    return (z % 4 * ZELLE, z // 4 * ZELLE, z % 4 * ZELLE + ZELLE, z // 4 * ZELLE + ZELLE)


def spiegle(blatt, zellen):
    for z in zellen:
        blatt.paste(ImageOps.mirror(blatt.crop(kasten(z))), kasten(z))
    return blatt


def atmen(blatt):
    a = blatt.crop(kasten(0)).crop((0, 0, ZELLE, BODEN))
    h = round(BODEN * 0.975)
    neu = Image.new('RGBA', (ZELLE, ZELLE), (0, 0, 0, 0))
    neu.paste(a.convert('RGBa').resize((ZELLE, h), Image.LANCZOS).convert('RGBA'), (0, BODEN - h))
    blatt.paste(neu, kasten(1))
    return blatt


def main():
    roh, plan = Path(sys.argv[1]), json.loads(Path(sys.argv[2]).read_text())
    buch = {(p['figur'], p['art']): p['magenta'] for p in json.loads((roh / 'kosten.json').read_text())['posten']}
    pfad = ASSETS / 'sprite-sheets/manifest.json'
    m = json.loads(pfad.read_text())
    for k in plan['figuren']:
        e = m['figuren'][k]
        gang = False
        for art in ('aktion', 'walk'):
            quelle = roh / f"{k.replace('/', '-')}__{art}.png"
            if not quelle.exists():
                continue
            gang |= art == 'walk'
            b, hinweise = schneide(quelle, magenta=buch[(k, art)], gang=art == 'walk')
            if hinweise:
                print(k, art, hinweise)
            b = spiegle(b, plan['spiegeln'].get(f'{k}:{art}', []))
            if art == 'aktion':
                b = atmen(b)
            b.save(ASSETS / 'sprite-sheets' / e[art], quality=90, alpha_quality=100, method=6)
        e['rollen'] = {'hocke': 2, 'idle': [0, 1], 'luft': 3, 'tod': 7, 'treffer': 5}
        e['herkunft'] = 'openai/gpt-image-2 aus dem Seitenbild, 2026-12-27 (figuren-neu.py)'
        e.pop('hockeHerkunft', None)
        e['identitaet'] = {
            'freigabe': 'geprueft', 'grundlage': 'sichtpruefung',
            'rollen': {'tod': True, 'treffer': True, **({'walk': True} if gang else {})},
            'pruefer': 'Agent am Sichtungsbogen (alle Zellen gegen das Seitenbild, 2026-12-27); Abnahme durch den Auftraggeber offen',
            'grund': 'Neu erzeugt: Figur, Kleidung und Pose passen in allen Zellen zum Seitenbild',
        }
        if gang:
            e['gehen'], e['gehenOk'] = list(range(8)), 8
    pfad.write_text(json.dumps(m, indent=1, ensure_ascii=False) + '\n')
    print(len(plan['figuren']), 'Figuren eingebaut')


if __name__ == '__main__':
    main()
