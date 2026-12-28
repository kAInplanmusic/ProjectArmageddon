#!/usr/bin/env python3
"""Trägt die sichtgeprüften Zellen der Zustandsbögen ein (Ertrinken, Jubeln, Winken, Posieren) und sperrt unpassende
Emotionszellen der Gliederpuppen-Figuren.

Aufruf: python3 scripts/sprites-erzeugen/zustand-freigeben.py
Gesichtet am 2026-12-27 gegen Seitenbild und Ruhebild. Nicht genannt = gesperrt: eingebranntes Wasser, schwarze
Füllung zwischen den Gliedern, fremder Körper (Beine statt Schweif, aufrechter Mensch statt Tier) oder andere Farbe.
"""
import json
from pathlib import Path

ASSETS = Path(__file__).resolve().parents[2] / 'src/client/assets'
ZELLE = {'e': ('ertrinken', 4), 'j': ('jubeln', 5), 'w': ('winken', 6), 'p': ('posieren', 7)}
FREI = {
    'beasts/01_shrew-quakes': 'ejwp', 'beasts/10_flame-jaws': 'ejp', 'beasts/12_magma-plate': 'ejwp', 'beasts/22_sonic-blossom': 'jw',
    'datacult/00_nullpointer-exception': 'ejwp', 'datacult/12_arcology-agent': 'ejwp',
    'machina/00_chassis-endo-t8': 'jw', 'machina/01_slasher-cyber-jax': 'jw', 'machina/22_overlord-kernel-panic': 'jw',
    'pirates/00_captain-sven': 'jwp', 'pirates/01_swashbuckler-piet': 'jwp', 'pirates/02_iron-hook-harry': 'wp',
    'pirates/10_cannoneer-klaus': 'ejwp', 'pirates/11_sniper-marie': 'jwp', 'pirates/12_bombard-billy': 'jwp',
    'pirates/21_storm-schamane-hooky': 'ejwp', 'pirates/22_chanteyman-drake': 'jwp',
    'pixel/01_pyrofox-a': 'ejwp', 'pixel/02_pyrofox-b': 'ejwp', 'pixel/10_arcershorn-a': 'ejwp', 'pixel/11_pyrowand-a': 'ejwp',
    'pixel/12_shieldmon': 'ejw', 'pixel/20_phantomal-a': 'ejwp', 'pixel/21_arcanus-a': 'ejwp', 'pixel/22_arcanus-b': 'ejwp',
    'rodentia/00_commander-chewk': 'ejwp', 'rodentia/01_berzerker-fang': 'jw', 'rodentia/02_vanguard-captain-rix': 'ejw',
    'rodentia/10_sharpshooter-quill': 'jw', 'rodentia/11_grenadier-skitter': 'ejw', 'rodentia/12_volley-captain-spark': 'ejwp',
    'rodentia/20_alchemage-nibble': 'ejwp', 'rodentia/21_technomancer-squeak': 'jw', 'rodentia/22_grand-conduit-vex': 'jwp',
    'shinobi/00_shred-katana-hanzmon': 'ejwp', 'shinobi/01_kunoichi-wind-flapper': 'jwp', 'shinobi/02_tetsubo-oni-brute': 'jwp',
    'shinobi/10_dazzler-werner': 'jp', 'shinobi/12_blowpipe-koga': 'ejw', 'shinobi/20_ninjutsu-master-goemon': 'jwp',
    'shinobi/22_vixen-kitsune': 'ejwp',
    'undead/10_archer-mortis': 'ejwp', 'undead/11_pitcher-igor': 'ejwp', 'undead/20_lich-king-alistair': 'ejwp',
    'undead/21_scribe-necro-silas': 'ejwp', 'undead/22_banshee-beatrice': 'ejwp',
    'xeno/01_stalker-predax': 'jw', 'xeno/12_plasma-maw-zorg': 'jw', 'xeno/22_null-entity-quark': 'jw',
}
# Diese Figuren stehen als Seitenbild MIT Waffe da. Blinzeln und Schulterzucken laufen von selbst, ohne Waffe im Bild:
# Sie würde dabei aufblitzen und verschwinden. Zorg: Zellen mit geschlossenem Maul bzw. schwarzer Füllung.
OHNE_LEERLAUF = ['beasts/20_decay-spawn', 'datacult/10_quantum-qubit-knight', 'machina/00_chassis-endo-t8', 'machina/01_slasher-cyber-jax',
                 'machina/21_proxy-glitch-hack', 'rodentia/01_berzerker-fang', 'rodentia/10_sharpshooter-quill',
                 'rodentia/12_volley-captain-spark', 'rodentia/20_alchemage-nibble', 'rodentia/21_technomancer-squeak',
                 'shinobi/21_talisman-sorcerer-jun', 'undead/00_bone-racker-karl', 'xeno/12_plasma-maw-zorg',
                 'pirates/02_iron-hook-harry', 'xeno/02_vortex-grabber', 'machina/02_hydra-titan-mech']
# Vortex: Klingen fehlen. Datastream und Harbinger: Beine statt Schweif; bis 2026-12-27 unsichtbar, weil die Ruhe-Rolle fehlte.
WEITERE = {'xeno/12_plasma-maw-zorg': {4, 5}, 'xeno/02_vortex-grabber': {0, 5, 7}, 'xeno/20_harbinger-zeta': {0, 7},
           'machina/20_grid-drifter-datastream': {0, 1, 2, 3, 4, 7}}


def main():
    pfad = ASSETS / 'sprite-sheets/manifest.json'
    m = json.loads(pfad.read_text())
    for f, e in m['figuren'].items():
        if '2026-12-27' not in e.get('zustandRollen', {}).get('pruefer', '2026-12-27'):
            continue  # später neu eingesetzt (figuren-viererbild.py)
        e.pop('zustandRollen', None)
        if f in FREI:
            e['zustandRollen'] = {'geprueft': True, 'pruefer': 'Agent am Sichtungsbogen (2026-12-27)',
                                  'zellen': dict(ZELLE[b] for b in FREI[f])}
    pfad.write_text(json.dumps(m, indent=1, ensure_ascii=False) + '\n')
    pfad = ASSETS / 'sprite-sheets-emotion/manifest.json'
    m = json.loads(pfad.read_text())
    for f in sorted({*OHNE_LEERLAUF, *WEITERE}):
        i = m['figuren'][f].get('identitaet') or {}
        if isinstance(i.get('zellen'), list):
            i['zellen'] = [z for z in i['zellen'] if z not in ({1, 2} if f in OHNE_LEERLAUF else set()) | WEITERE.get(f, set())]
        if f in OHNE_LEERLAUF and isinstance(i.get('zellen'), list):
            i['hinweis'] = 'Blinzeln und Schulterzucken gesperrt: Ruhebild trägt die Waffe, diese Zellen nicht (2026-12-27)'
    pfad.write_text(json.dumps(m, indent=1, ensure_ascii=False) + '\n')
    print(len(FREI), 'Figuren,', sum(map(len, FREI.values())), 'Zellen frei')


if __name__ == '__main__':
    main()
