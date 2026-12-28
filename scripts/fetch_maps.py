"""Find openly licensed range maps on Wikimedia Commons for birds.json and trees.json -> data/maps.json.
Run by hand after changing a species list."""
import re
from urllib.parse import quote, unquote

from common import get_json, load, now_iso, save

WIKIDATA = "https://query.wikidata.org/sparql?format=json&query="
COMMONS = ("https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo"
           "&iiprop=url|size|extmetadata&iiurlwidth=1280&titles=")
# Maps Wikidata does not list, or lists for a different population.
CHOSEN = {
    "Sitta canadensis": "Sitta canadensis map.svg", "Piranga ludoviciana": "Piranga ludoviciana map.svg",
    "Leuconotopicus villosus": "Picoides villosus map.svg", "Dryobates villosus": "Picoides villosus map.svg",
    "Vireo swainsoni": "Vireo swainsoni map.svg", "Regulus calendula": "Corthylio calendula map.svg",
    "Larix lyallii": "Larix lyallii range map 1.png", "Sitta pygmaea": "Sitta pygmaea map.svg",
    "Dryobates pubescens": "Dryobates pubescens map.svg", "Dumetella carolinensis": "Dumetella carolinensis map.svg",
    "Salix bebbiana": "Salix bebbiana range map 1.png", "Populus angustifolia": "Populus angustifolia range map 1.png",
    "Populus deltoides subsp. monilifera": "Populus deltoides range map 1.png",      # the whole species
    "Alnus alnobetula subsp. sinuata": "Alnus viridis ssp sinuata range map 1.png",
    "Prunus emarginata": "Prunus emarginata range map 1.png",
}
LABELS = [(r"non-?breed|winter|hiver", "Winter"), (r"year|resident", "Year-round"), (r"migra|passage", "Migration"),
          (r"breed|summer", "Summer, nesting"), (r"introduc", "Introduced"), (r"native|natural", "Native")]
DROPPED = ("Streptopelia decaocto",)     # shows only the native range, with nothing in North America
S, Y, W, M = "Summer, nesting", "Year-round", "Winter", "Migration"
# Color keys that the map's page gives only as text.
KEYS = {n: [{"color": c, "label": t} for c, t in v] for n, v in {
    "Corvus corax": [("#d62d2d", Y)], "Poecile atricapillus": [("#008000", Y)], "Pica hudsonia": [("#008000", Y)], "Sitta carolinensis": [("#00ff33", Y)],
    "Dryocopus pileatus": [("#8d5fd3", Y)], "Haemorhous mexicanus": [("#008000", Y), ("#ffff00", S)],
    "Anas platyrhynchos": [("#00ff00", S), ("#008000", Y), ("#007fff", W)],
    "Passer domesticus": [("#339900", "Native"), ("#00ff33", "Introduced")],
    "Tachycineta bicolor": [("#ffff00", S), ("#ffcc00", M), ("#0000e0", W)],
    "Setophaga aestiva": [("#ffff00", S), ("#99ffcc", M), ("#0033ff", W)],
    "Sturnella neglecta": [("#ffff00", S), ("#008000", Y), ("#0000ff", W)],
    "Ardea herodias": [("#ffff00", S), ("#00c000", Y), ("#0000e0", W), ("#ffcc00", M)],
    "Megaceryle alcyon": [("#ffff00", S), ("#008000", Y), ("#007fff", W)],
    "Loxia curvirostra": [("#008000", Y), ("#007fff", W)],
    "Molothrus ater": [("#2a5a9f", S), ("#8a9a2b", Y), ("#e05020", W)],
    "Mergus merganser": [("#f0e020", S), ("#4a9a20", Y), ("#3f8fef", W)],
}.items()}


def plain(html):
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", html or "")).strip()


def legend(html):
    out = []
    for color, text in re.findall(r"background(?:-color)?:\s*(#[0-9a-fA-F]{3,6})[^>]*>.*?</(?:div|span)>\s*([^<]+)", html or ""):
        label = next((new for pat, new in LABELS if re.search(pat, text, re.I)), None)
        if label and "scarce" not in text and label not in [x["label"] for x in out]:
            out.append({"color": color, "label": label})
    return out


def main():
    names = [x["scientific"] for f in ("birds.json", "trees.json") for x in load(f)]
    query = "SELECT ?n ?m WHERE { VALUES ?n { %s } ?t wdt:P225 ?n; wdt:P181 ?m }" % " ".join(f'"{n}"' for n in names)
    files = {}
    for r in get_json(WIKIDATA + quote(query))["results"]["bindings"]:
        files.setdefault(r["n"]["value"], unquote(r["m"]["value"].rsplit("/", 1)[-1]))
    files.update({n: f for n, f in CHOSEN.items() if n in names})
    titles, info = sorted(set(files.values())), {}
    for i in range(0, len(titles), 40):
        pages = get_json(COMMONS + quote("|".join("File:" + t for t in titles[i:i + 40])))["query"]["pages"].values()
        info.update({p["title"][5:]: p["imageinfo"][0] for p in pages if "imageinfo" in p})
    maps = {}
    for n in names:
        x = info.get(files.get(n, "").replace("_", " "))
        if not x or n in DROPPED:
            print(f"  NO MAP {n}")
            continue
        meta = {k: v["value"] for k, v in x["extmetadata"].items()}
        maps[n] = {"url": x["thumburl"].split("?")[0], "ratio": round(x["width"] / x["height"], 3),
                   "legend": KEYS.get(n) or legend(meta.get("ImageDescription")),
                   "credit": f"{plain(meta.get('Artist'))[:60] or 'Unknown author'}, {meta.get('LicenseShortName')}, via Wikimedia Commons"}
    save("maps.json", {"generated": now_iso(), "species": maps})
    print(f"{len(maps)} maps; no color key: {[n for n in maps if not maps[n]['legend']]}")


if __name__ == "__main__":
    main()
