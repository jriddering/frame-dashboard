"""What Snowline shows for each mountain area, plus the forecast offices' full discussions. -> data/areas.json"""
import json
from collections import Counter
from concurrent.futures import ThreadPoolExecutor

from common import DATA, load, now_iso
import discussion

OFFICE_SHARE = 0.25        # an office is listed for an area when it covers at least this share of its places


def percent(value, normal, least=0):
    return round(value / normal * 100) if value is not None and normal and normal >= least else None


def place(x, cur, fc):
    """One table row. "about" marks a modeled depth, where nobody measures."""
    if "kind" not in x:
        s = cur["snotel"].get(x["id"]) or {}
        kind, ground, season, about = "snotel", s.get("depth"), percent(s.get("swe"), s.get("sweMed"), 0.1), False
    else:
        ob = cur.get("valley", {}).get(x["id"]) or {}
        kind = "town" if x["kind"] == "town" else "peak"
        ground = ob.get("depth") if kind == "town" else None
        about = ground is None
        if about:
            ground = (cur["modeled"].get(x["id"]) or {}).get("depth")
        season = percent(ob.get("season"), ob.get("seasonNormal"), 1) if kind == "town" else None
    return {"name": x["name"], "kind": kind, "elev": x.get("elev") or fc.get("elevFt"), "ground": ground, "about": about,
            "s3": fc.get("s72"), "s7": fc.get("s7"), "season": season}


def build(cur, places, stations, areas, grid):
    old = (load("areas.json") or {}).get("offices", {})
    points = {d["wfo"]: d for d in cur.get("discussions", [])}
    zones = {z["id"]: z for z in cur["avyZones"]}
    out, used = {}, set()
    for a in areas:
        here = [x for x in places + stations if x["area"] == a["id"]]
        if not here:
            continue
        offices = [w for w, n in Counter(x["wfo"] for x in here).most_common(2) if n / len(here) >= OFFICE_SHARE]
        used.update(offices)
        codes = {x.get("zone") for x in here}
        rated = {cur["avyByStation"].get(x["id"]) for x in here}
        rated = [zones[i] for i in rated if i in zones and zones[i]["level"] > 0]
        out[a["name"]] = {
            "offices": offices,
            "alerts": [{"event": w["event"], "ends": w["ends"], "where": w["area"]} for w in cur["alerts"] if codes & set(w["zones"])],
            "avalanche": [{"zone": z["name"], "danger": z["danger"], "level": z["level"]} for z in sorted(rated, key=lambda z: (-z["level"], z["name"]))],
            "places": sorted((place(x, cur, cur["forecast"].get(grid(x)) or {}) for x in here), key=lambda p: -(p["s3"] or 0)),
        }

    def office(w):
        full = discussion.latest({k: old[w][k] for k in ("issued", "sections")} if old.get(w, {}).get("sections") else None, w) or {}
        d = points.get(w) or {}
        return w, {"office": d.get("office") or w, "bullets": d.get("bullets") or [x for x in [d.get("summary")] if x],
                   "issued": full.get("issued") or d.get("issued"), "sections": full.get("sections") or []}

    with ThreadPoolExecutor(4) as ex:
        offices = dict(ex.map(office, sorted(used)))
    doc = {"generated": now_iso(), "offices": offices, "areas": out}
    (DATA / "areas.json").write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
