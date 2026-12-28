"""National Weather Service conditions and forecasts -> data/weather.json (no key needed).
The page loads the same things itself (js/nws.js); this file is its fallback and holds the discussion.
Turah has no NWS station, so its current conditions are the forecast for this hour."""
import re
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import discussion
from common import get_json, load, now_iso, save

# ---- settings
# Turah's point is 0.8 mi west of town on purpose: the square over the town averages in the hills (4,600 ft),
# while this one sits at 3,399 ft, close to the valley floor.
PLACES = [
    {"id": "turah", "name": "Turah", "lat": 46.8236, "lon": -113.8296, "station": None},
    {"id": "missoula", "name": "Missoula", "lat": 46.8721, "lon": -113.9940, "station": "KMSO"},
]
DAYS = 7
HOURS = 72
MAX_OBS_AGE_HOURS = 2.5
NWS = "https://api.weather.gov"
ALERT_FIELDS = ("event", "sent", "onset", "ends", "expires", "senderName", "description", "instruction")
DUR_RE = re.compile(r"P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?")
COMPASS = "N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW".split()


def f_from_c(c):
    return None if c is None else round(c * 9 / 5 + 32)


def mph(kmh):
    return None if kmh is None else round(kmh * 0.621371)


def value(props, key):
    return (props.get(key) or {}).get("value")


def by_hour(layer, spread=False):
    """NWS grid layer -> {UTC hour: value}. Totals (rain, snow) are spread evenly over their period."""
    out = {}
    for v in (layer or {}).get("values", []):
        if v["value"] is None:
            continue
        start, dur = v["validTime"].split("/")
        d, h, m = (int(x or 0) for x in DUR_RE.fullmatch(dur).groups())
        n = max(1, int(timedelta(days=d, hours=h, minutes=m).total_seconds() // 3600))
        t = datetime.fromisoformat(start).astimezone(timezone.utc)
        for i in range(n):
            out[t + timedelta(hours=i)] = v["value"] / n if spread else v["value"]
    return out


def hourly(periods, grid):
    gust, wet, snow = by_hour(grid.get("windGust")), by_hour(grid.get("quantitativePrecipitation"), True), \
        by_hour(grid.get("snowfallAmount"), True)
    rows = []
    now = datetime.now(timezone.utc)
    for p in periods:
        t = datetime.fromisoformat(p["startTime"]).astimezone(timezone.utc)
        if t + timedelta(hours=1) <= now:
            continue
        speeds = [int(x) for x in re.findall(r"\d+", p["windSpeed"] or "")]
        rows.append({"t": p["startTime"], "temp": p["temperature"], "rh": value(p, "relativeHumidity"),
                     "dir": p["windDirection"], "wind": max(speeds) if speeds else None, "gust": mph(gust.get(t)),
                     "pop": value(p, "probabilityOfPrecipitation"),
                     "wet": None if t not in wet else round(wet[t] / 25.4, 3),
                     "snow": None if t not in snow else round(snow[t] / 25.4, 2),
                     "text": p["shortForecast"], "day": p["isDaytime"]})
    return rows[:HOURS]


def snow_by_day(grid):
    """Forecast inches of new snow for each local date."""
    out = {}
    for t, mm in by_hour(grid.get("snowfallAmount"), True).items():
        d = t.astimezone(ZoneInfo("America/Denver")).date().isoformat()
        out[d] = out.get(d, 0) + mm / 25.4
    return out


def daily(periods, snow):
    """Pair NWS day/night periods into one row per date."""
    days = {}
    for p in periods:
        # A night period that starts after midnight belongs to the evening before; skip it.
        if not p["isDaytime"] and int(p["startTime"][11:13]) < 12:
            continue
        d = days.setdefault(p["startTime"][:10], {"date": p["startTime"][:10], "hi": None, "lo": None,
                                                   "text": None, "pop": None})
        pop = value(p, "probabilityOfPrecipitation")
        if pop is not None:
            d["pop"] = max(d["pop"] or 0, pop)
        if p["isDaytime"]:
            d["hi"], d["text"] = p["temperature"], p["shortForecast"]
        else:
            d["lo"] = p["temperature"]
            d["text"] = d["text"] or p["shortForecast"]
    return [{**days[k], "snow": None if k not in snow else round(snow[k], 1)} for k in sorted(days)][:DAYS]


def observation(station):
    """Latest station reading, or None if it is missing or old."""
    if not station:
        return None
    try:
        o = get_json(f"{NWS}/stations/{station}/observations/latest")["properties"]
    except Exception as e:
        print(f"  weather: {station} not available ({type(e).__name__})")
        return None
    age = datetime.now(timezone.utc) - datetime.fromisoformat(o["timestamp"])
    if value(o, "temperature") is None or age > timedelta(hours=MAX_OBS_AGE_HOURS):
        return None
    deg = value(o, "windDirection")
    rh = value(o, "relativeHumidity")
    return {"temp": f_from_c(value(o, "temperature")), "text": o.get("textDescription"),
            "rh": None if rh is None else round(rh), "wind": mph(value(o, "windSpeed")),
            "gust": mph(value(o, "windGust")), "dir": None if deg is None else COMPASS[round(deg / 22.5) % 16],
            "time": o["timestamp"], "observed": True}


def one(place):
    point = get_json(f"{NWS}/points/{place['lat']},{place['lon']}")["properties"]
    periods = get_json(point["forecast"])["properties"]["periods"]
    grid = get_json(point["forecastGridData"])["properties"]
    hours = hourly(get_json(point["forecastHourly"])["properties"]["periods"], grid)
    alerts = get_json(f"{NWS}/alerts/active?point={place['lat']},{place['lon']}")["features"]
    h = hours[0]
    now = {"temp": h["temp"], "text": h["text"], "rh": h["rh"], "wind": h["wind"], "gust": h["gust"],
           "dir": h["dir"], "time": h["t"], "observed": False}
    obs = observation(place["station"])
    if obs:
        obs["text"] = obs["text"] or h["text"]
        now = obs
    return {"id": place["id"], "name": place["name"], "elev": round(value(grid, "elevation") * 3.28084),
            "now": {**now, "isDay": h["day"]}, "days": daily(periods, snow_by_day(grid)), "hours": hours,
            "alerts": [{k: a["properties"].get(k) for k in ALERT_FIELDS} for a in alerts
                       if a["properties"].get("status") == "Actual"]}


def build():
    save("weather.json", {"generated": now_iso(), "places": [one(p) for p in PLACES],
                          "discussion": discussion.latest(load("weather.json", {}).get("discussion"))})
