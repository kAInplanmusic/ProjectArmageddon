"""Besucherfiguren (TODO 2.13, Paket A, Freigabe 2026-11-30: höchstens 2 USD) über Together AI erzeugen.

Aufruf:  python3 scripts/besucher-erzeugen/erzeugen.py [schluessel ...]
Schlüssel: <besucher>/<pose>, z. B. blondine/kuss. Ohne Angabe: alle aus POSEN.
Rohbilder (1024², grüner Hintergrund) kommen nach ARBEIT/roh, jede bezahlte Anfrage in ARBEIT/kosten.jsonl.
Die Obergrenze gilt über alle Läufe (Summe der Buchungen). Der Schlüssel kommt aus TOGETHERAI_TOKEN oder
TOGETHER_API_KEY und wird nie ausgegeben.
"""
import base64, json, os, sys, urllib.request, urllib.error
from pathlib import Path

ARBEIT = Path(os.environ.get("PA_BESUCHER_ARBEIT", "arbeit-besucher"))
MODELL = "black-forest-labs/FLUX.1.1-pro"
PREIS = 0.04  # Listenpreis je Megapixel (1024² ≈ 1 MP); echte Kosten aus der Abrechnung nachtragen
OBERGRENZE_USD = 2.0

STIL = ("2D cartoon comic video game character sprite, full body, side view facing right, bold clean dark outlines, "
        "flat cel shading, vibrant saturated colors, crisp sharp details, single character centered with margin, "
        "feet visible, solid flat pure green background (#00FF00), no text, no shadow, no ground, no frame")

POSEN = {
    "blondine/kuss": "a cute friendly young blonde woman with long wavy hair in a red summer dress, cheerful smile, "
                     "blowing a kiss with one hand, small pink hearts floating near her hand, wholesome",
    "blondine/lachen": "a cute young blonde woman with long wavy hair in a red summer dress, laughing out loud, "
                       "pointing forward with one finger, holding her belly with the other hand, wholesome",
    "heiler/stehen": "Dr. Stilzchen-Rumpel, a small quirky old gnome doctor with a long white beard, red pointed hat, "
                     "white doctor's coat and stethoscope, standing and waving cheerfully",
    "heiler/heilen": "Dr. Stilzchen-Rumpel, a small quirky old gnome doctor with a long white beard, red pointed hat, "
                     "white doctor's coat and stethoscope, holding up a glowing green healing potion, green sparkles",
    "strickoma/stricken": "a plump confused old grandma vagabond in a shabby patched coat, woolly hat and scarf, "
                          "knitting with needles and a ball of red yarn, funny green comic stink lines around her",
    "strickoma/gummibaer": "a plump confused old grandma vagabond in a shabby patched coat, woolly hat and scarf, "
                           "happily offering a handful of colorful gummy bears from a paper bag",
}


def gebucht() -> float:
    datei = ARBEIT / "kosten.jsonl"
    if not datei.exists():
        return 0.0
    return sum(json.loads(z)["usd"] for z in datei.read_text().splitlines() if z.strip())


def erzeuge(schluessel: str, v: int = 1) -> Path | None:
    ziel = ARBEIT / "roh" / (schluessel.replace("/", "__") + f"__v{v}.png")
    if ziel.exists():
        return ziel
    if gebucht() + PREIS > OBERGRENZE_USD + 1e-9:
        print(f"Obergrenze {OBERGRENZE_USD} USD erreicht, {schluessel} nicht erzeugt", file=sys.stderr)
        return None
    schluessel_api = os.environ.get("TOGETHER_API_KEY") or os.environ.get("TOGETHERAI_TOKEN")
    body = {"model": MODELL, "prompt": POSEN[schluessel] + ". " + STIL, "width": 1024, "height": 1024,
            "seed": 20261130 + v, "n": 1, "response_format": "base64"}
    anfrage = urllib.request.Request("https://api.together.xyz/v1/images/generations", data=json.dumps(body).encode(),
                                     headers={"Authorization": "Bearer " + schluessel_api, "Content-Type": "application/json",
                                              "User-Agent": "Mozilla/5.0 curl/8", "Accept": "application/json"})
    try:
        with urllib.request.urlopen(anfrage, timeout=240) as r:
            d = json.loads(r.read())
    except urllib.error.HTTPError as e:
        print(f"{schluessel}: HTTP {e.code} {e.read()[:300]!r}", file=sys.stderr)
        return None
    ARBEIT.mkdir(parents=True, exist_ok=True)
    with (ARBEIT / "kosten.jsonl").open("a") as f:
        f.write(json.dumps({"modell": MODELL, "k": schluessel, "v": v, "usd": PREIS}) + "\n")
    roh = d["data"][0]
    daten = base64.b64decode(roh["b64_json"]) if roh.get("b64_json") else urllib.request.urlopen(roh["url"]).read()
    ziel.parent.mkdir(parents=True, exist_ok=True)
    ziel.write_bytes(daten)
    return ziel


if __name__ == "__main__":
    for k in (sys.argv[1:] or list(POSEN)):
        teile = k.split("@")
        p = erzeuge(teile[0], int(teile[1]) if len(teile) > 1 else 1)
        print(k, "->", p, f"(gebucht {gebucht():.2f} USD)")
