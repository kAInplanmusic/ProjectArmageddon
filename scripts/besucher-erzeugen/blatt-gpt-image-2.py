import base64, json, os, sys, urllib.request, urllib.error
ZIEL = "scripts/besucher-erzeugen/roh"
os.makedirs(ZIEL, exist_ok=True)
STIL = ("2D cartoon comic video game sprite sheet. EXACTLY THREE full-body poses of the SAME character, side by side in one "
        "horizontal row, evenly spaced with wide gaps, each pose in strict SIDE VIEW PROFILE facing RIGHT, same size, same "
        "outfit and colors in all three, feet on the same invisible baseline, bold clean dark outlines, flat cel shading, "
        "vibrant saturated colors, crisp details. Solid flat pure magenta background (#FF00FF) everywhere, no ground, "
        "no cast shadow, no floor, no text, no labels, no frames, nothing overlapping between poses.")
FIG = {
 "blondine": "A cute friendly young blonde woman with long wavy hair in a red summer dress and red sandals. "
             "Pose 1: standing relaxed, idle. Pose 2: walking in with a cheerful wave. Pose 3: blowing a kiss forward, "
             "small pink hearts floating in front of her hand.",
 "heiler": "Dr. Stilzchen-Rumpel, a small quirky old gnome doctor with a long white beard, tall red pointed hat, white "
           "doctor's coat, stethoscope, brown boots. Pose 1: standing, hands behind back, idle. Pose 2: hopping in, "
           "waving. Pose 3: holding up a glowing green healing potion forward, green sparkles around it.",
 "strickoma": "A plump confused old grandma vagabond in a shabby patched brown coat, grey woolly bobble hat, striped "
              "scarf, worn boots, a red ball of yarn with knitting needles. Pose 1: standing and knitting, idle. "
              "Pose 2: shuffling in slowly with a cane. Pose 3: happily offering a handful of colorful gummy bears forward, "
              "funny green comic stink lines around her.",
 "ratte": "A mischievous fat grey sewer rat with a long pink tail, big ears, buck teeth and red beady eyes, on all fours. "
          "Pose 1: scurrying forward, legs stretched. Pose 2: scurrying forward, legs gathered (next running step). "
          "Pose 3: biting forward with open mouth, teeth bared, small comic chomp lines.",
}
# Fahrzeuge der Unglücke (TODO 2.13h–j): eigener Stil, keine Figur.
STIL_FAHRZEUG = ("2D cartoon comic video game sprite sheet. EXACTLY THREE views of the SAME vehicle, side by side in one "
        "horizontal row, evenly spaced with wide gaps, each in strict SIDE VIEW PROFILE facing RIGHT, same size, same colors "
        "in all three, bold clean dark outlines, flat cel shading, vibrant saturated colors, crisp details. Solid flat pure "
        "magenta background (#FF00FF) everywhere, no ground, no cast shadow, no text, no labels, no frames, nothing "
        "overlapping between the views.")
FAHRZEUG = {
 "flugzeug": "A chubby old cartoon propeller cargo plane, olive green with a red stripe and round windows. View 1: flying "
             "level, intact, propeller spinning. View 2: damaged and nose-diving forward-down, one engine on fire with a "
             "black smoke trail. View 3: crashed burning wreck, broken in two pieces, flames and smoke.",
 "ufo": "A classic cartoon flying saucer UFO, silver metal disc with a glass dome and a small green alien pilot, colored "
        "lights around the rim. View 1: hovering, lights glowing. View 2: hovering and shooting a wide pale green tractor "
        "beam straight down. View 3: crashed, tilted and half buried, dented, sparking and smoking.",
 "uboot": "A cute chunky cartoon submarine, yellow with rivets, a periscope and round portholes. View 1: surfacing, water "
          "splashing off it. View 2: firing a torpedo forward, bubbles behind the torpedo. View 3: damaged and sinking "
          "nose-down, cracked hull, leaking black oil and bubbles.",
}
FIG.update({k: v for k, v in FAHRZEUG.items()})
# Biom-Besucher (Ereignisfassung 13).
FIG.update({
 "yeti": "A big fluffy friendly white yeti with blue-grey face, hands and feet, small horns, goofy grin. Pose 1: standing "
         "idle, arms hanging. Pose 2: stomping in, waving one big paw. Pose 3: throwing a big snowball forward, snow "
         "flakes flying.",
 "pilzschamanin": "Morchella, a small quirky mushroom shaman woman with a huge red-and-white spotted mushroom cap as a hat, "
                  "green moss cloak, bead necklaces, wooden staff with a glowing purple mushroom. Pose 1: standing idle "
                  "leaning on the staff. Pose 2: hopping in, waving the staff. Pose 3: holding a bubbling purple-green potion "
                  "bowl forward, glowing spores floating around it.",
 "dealer": "A shabby, extremely skinny and lanky shady street dealer with a dopey, clueless, slack-jawed face, half-closed "
           "sleepy eyes, messy greasy hair, patchy stubble, crooked teeth, oversized dirty trench coat hanging off his bony frame, "
           "cheap sunglasses pushed up on his forehead, mismatched sneakers. He looks dumb and confused, comic and ugly but not "
           "scary. Pose 1: standing idle, slouching, hands in coat pockets. Pose 2: shuffling in sideways, looking around "
           "suspiciously. Pose 3: opening one side of his trench coat to show several weapons hanging inside, grinning stupidly.",
 "schrotthaendler": "Schrotti, a scruffy skinny junk dealer with oil-stained blue overalls, welding goggles on his forehead, "
                    "a big rusty backpack overflowing with scrap metal, gears and pipes. Pose 1: standing idle, thumbs "
                    "behind straps. Pose 2: walking in, bent under the heavy backpack. Pose 3: proudly holding out a rusty "
                    "crate forward with both hands, a few bolts falling.",
})
key = os.environ.get("TOGETHER_API_KEY") or os.environ["TOGETHERAI_TOKEN"]
for name in (sys.argv[1:] or FIG):
    out = f"{ZIEL}/{name}.png"
    if os.path.exists(out): print(name, "da"); continue
    body = {"model": "openai/gpt-image-2", "prompt": FIG[name] + " " + (STIL_FAHRZEUG if name in FAHRZEUG else STIL), "size": os.environ.get("GROESSE", "1536x1024"), "n": 1}
    req = urllib.request.Request("https://api.together.ai/v1/images/generations", json.dumps(body).encode(),
        {"Authorization": "Bearer " + key, "Content-Type": "application/json", "User-Agent": "Mozilla/5.0"})
    try:
        d = json.load(urllib.request.urlopen(req, timeout=400))
    except urllib.error.HTTPError as e:
        print(name, "ERR", e.code, e.read()[:300]); continue
    r = d["data"][0]
    data = base64.b64decode(r["b64_json"]) if r.get("b64_json") else urllib.request.urlopen(urllib.request.Request(r["url"], headers={"User-Agent":"Mozilla/5.0"})).read()
    open(out, "wb").write(data); print(name, "ok", {k: v for k, v in d.items() if k not in ("data",)})
