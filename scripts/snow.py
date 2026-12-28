"""Resort reports + Snowline forecasts -> data/snow.json."""
from datetime import date
from statistics import median

from common import get_json, load, miles, now_iso, save
import areas as area_pages
import resorts

# ---- settings
SNOWLINE = "https://mtmalapps.github.io/snowline/data"
HOME = (46.8721, -113.9940)             # Missoula; downtown
NEAR_AREAS = ("missoula", "bitterroot", "flathead", "pintler", "stjoe", "panhandle")
MIN_INCHES = 1.0                        # an area counts as "getting snow" from this amount
FORECAST_MAX_MILES = 12                 # farthest forecast point allowed to stand in for a resort
SNOTEL_MAX_MILES = 20
RESORTS = {
    "Snowbowl": (47.032417, -113.9915282), "Discovery": (46.262206, -113.246187),
    "Lookout Pass": (47.4531005, -115.706537), "Big Mountain": (48.502127, -114.341252),
    "Lost Trail": (45.695247, -113.965263), "Teton Pass": (47.929804, -112.816723),
    "Showdown": (46.837747, -110.715599), "Blacktail": (48.011676, -114.365251),
    "Bridger Bowl": (45.813919, -110.921873), "Big Sky": (45.280943, -111.440644),
    "Red Lodge Mountain": (45.181125, -109.354325), "Maverick": (45.438286, -113.142233),
    "Great Divide": (46.748900, -112.328513), "Bear Paw": (48.162084, -109.679937),
    "Silver Mountain": (47.499070, -116.119163), "Turner Mountain": (48.609788, -115.648756),
    "Schweitzer": (48.377785, -116.633436), "Fernie": (49.4650, -115.0920),
}
# Driving miles from downtown Missoula to the base area by normal winter roads. Looked up once with
# OpenStreetMap routing (OSRM); the shortest summer routes over forest roads were ruled out.
DRIVING_MILES = {
    "Snowbowl": 13,
    "Discovery": 93,
    "Lost Trail": 97,
    "Lookout Pass": 105,
    "Blacktail": 121,
    "Great Divide": 127,
    "Silver Mountain": 130,
    "Big Mountain": 144,
    "Maverick": 169,
    "Teton Pass": 196,
    "Turner Mountain": 215,
    "Bridger Bowl": 217,
    "Showdown": 223,
    "Schweitzer": 223,
    "Fernie": 234,
    "Big Sky": 242,
    "Bear Paw": 286,
    "Red Lodge Mountain": 358,
}


def grid(p):
    return f"{p['wfo']}/{p['gx']},{p['gy']}"


def nearest(points, lat, lon, limit):
    best = min(points, key=lambda p: miles(lat, lon, p["lat"], p["lon"]), default=None)
    if best is None:
        return None, None
    d = miles(lat, lon, best["lat"], best["lon"])
    return (best, round(d, 1)) if d <= limit else (None, None)


def outlook(cur, areas, stations):
    """Typical (median) mountain snowfall per area, from the forecast at its SNOTEL sites."""
    today = date.today().isoformat()
    rows = []
    for a in areas:
        fcs = {grid(s): cur["forecast"].get(grid(s)) for s in stations if s["area"] == a["id"]}
        fcs = [f for f in fcs.values() if f]
        if not fcs:
            continue
        by_day = {}
        for f in fcs:
            for d in f["days"]:
                if d["snow"] is not None and d["date"] >= today:
                    by_day.setdefault(d["date"], []).append(d["snow"])
        s3 = [f["s72"] for f in fcs if f["s72"] is not None]
        s7 = [f["s7"] for f in fcs if f["s7"] is not None]
        rows.append({"name": a["name"], "near": a["id"] in NEAR_AREAS,
                     "s3": round(median(s3), 1) if s3 else None, "s7": round(median(s7), 1) if s7 else None,
                     "max7": max(s7) if s7 else None,
                     "days": [{"date": d, "snow": round(median(v), 1)} for d, v in sorted(by_day.items())]})
    rows.sort(key=lambda r: -(r["s7"] or 0))

    def day_name(iso):
        d = date.fromisoformat(iso)
        return "today" if iso == today else d.strftime("%A")

    near = [r for r in rows if r["near"]]
    chances = [(d["date"], r["name"]) for r in near for d in r["days"] if d["snow"] >= MIN_INCHES]
    if chances:
        first = min(chances)[0]
        following = {"date": first, "areas": 0}
        names = [r["name"] for r in near if any(d["date"] == first and d["snow"] >= MIN_INCHES for d in r["days"])]
        following["areas"] = len(names)
        head = f"Next mountain snow nearby: {day_name(first)}, {names[0]}"
        head += f" and {len(names) - 1} more area{'s' if len(names) > 2 else ''}." if len(names) > 1 else "."
    else:
        following = None
        head = "No area near Missoula has an inch of snow in one day in the 7-day forecast."
    top = rows[0] if rows and (rows[0]["s7"] or 0) >= MIN_INCHES else None
    return {"headline": head, "next": following, "biggest": top and {"name": top["name"], "s7": top["s7"]}, "areas": rows}


def build():
    cur = get_json(f"{SNOWLINE}/current.json", timeout=60)
    places = get_json(f"{SNOWLINE}/places.json")["places"]
    st = get_json(f"{SNOWLINE}/stations.json")
    stations, areas = st["stations"], st["areas"]

    try:
        rep = resorts.fetch()
    except Exception as e:
        # Say only the error type: details could include private project info in a public log.
        print(f"  snow: resort reports failed ({type(e).__name__}); keeping the last ones")
        old = load("snow.json") or {}
        rep = {"status": "error", "date": (old.get("reports") or {}).get("date"),
               "by_name": {r["name"]: r["report"] for r in old.get("resorts", []) if r.get("report")},
               "days": (old.get("reports") or {}).get("days") or [],
               "recent": {r["name"]: r["recent"] for r in old.get("resorts", []) if r.get("recent")}}

    odd = sorted(str(n) for n in set(rep["by_name"]) - set(RESORTS))
    if odd:
        print("  snow: reports for resorts not on the list:", ", ".join(odd))
    hills = [p for p in places if p["kind"] != "town" and cur["forecast"].get(grid(p))]
    points = hills + [s for s in stations if cur["forecast"].get(grid(s))]
    out = []
    for name, (lat, lon) in RESORTS.items():
        # Prefer Snowline's own ski-area or pass point; otherwise use the closest SNOTEL grid point.
        p, d = nearest(hills, lat, lon, 4)
        if not p:
            p, d = nearest(points, lat, lon, FORECAST_MAX_MILES)
        fc = cur["forecast"][grid(p)] if p else None
        sn, sd = nearest([s for s in stations if s["id"] in cur["snotel"]], lat, lon, SNOTEL_MAX_MILES)
        sv = cur["snotel"][sn["id"]] if sn else None
        zone_id = cur["avyByStation"].get(p["id"]) if p else None
        z = next((z for z in cur["avyZones"] if z["id"] == zone_id), None)
        out.append({
            "name": name, "miles": DRIVING_MILES[name], "report": rep["by_name"].get(name),
            "recent": rep["recent"].get(name),
            "modeled": (cur["modeled"].get(p["id"]) or {}).get("depth") if p else None,
            "forecast": fc and {"point": p["name"], "away": d, "elev": fc["elevFt"], "s24": fc["s24"],
                                "s72": fc["s72"], "s7": fc["s7"],
                                "days": [{k: x[k] for k in ("date", "snow", "hi", "lo")} for x in fc["days"]]},
            "snotel": sv and {"name": sn["name"], "away": sd, "depth": sv.get("depth"), "d24": sv.get("d24"),
                              "swe": sv.get("swe"), "sweMed": sv.get("sweMed"), "date": sv.get("date")},
            "avalanche": z and {"zone": z["name"], "danger": z["danger"], "level": z["level"]},
        })
    out.sort(key=lambda r: r["miles"])
    save("snow.json", {"generated": now_iso(), "snowline": cur["generated"],
                       "reports": {"status": rep["status"], "date": rep["date"], "days": rep["days"]},
                       "outlook": outlook(cur, areas, stations), "resorts": out})
    try:
        area_pages.build(cur, places, stations, areas, grid)
    except Exception as e:
        print(f"  snow: area pages failed ({type(e).__name__}: {e}); keeping the last ones")
