"""National Weather Service conditions, forecast and alerts -> data/weather.json (no key needed)."""
from common import get_json, now_iso, save

# ---- settings
PLACE = "Missoula"
LAT, LON = 46.8721, -113.9940
STATION = "KMSO"
DAYS = 5
NWS = "https://api.weather.gov"


def f_from_c(c):
    return None if c is None else round(c * 9 / 5 + 32)


def value(props, key):
    return (props.get(key) or {}).get("value")


def daily(periods):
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
    return [days[k] for k in sorted(days)][:DAYS]


def build():
    point = get_json(f"{NWS}/points/{LAT},{LON}")["properties"]
    periods = get_json(point["forecast"])["properties"]["periods"]
    hour = get_json(point["forecastHourly"])["properties"]["periods"][0]
    try:
        obs = get_json(f"{NWS}/stations/{STATION}/observations/latest")["properties"]
    except Exception as e:
        print(f"  weather: no observation ({e}); using the hourly forecast")
        obs = {}
    temp, wind, gust = f_from_c(value(obs, "temperature")), value(obs, "windSpeed"), value(obs, "windGust")
    observed = temp is not None
    alerts = get_json(f"{NWS}/alerts/active?point={LAT},{LON}")["features"]
    save("weather.json", {
        "generated": now_iso(), "place": PLACE,
        "now": {
            "temp": temp if observed else hour["temperature"],
            "text": (obs.get("textDescription") if observed else None) or hour["shortForecast"],
            "wind": None if wind is None else round(wind * 0.621371),
            "gust": None if gust is None else round(gust * 0.621371),
            "observed": observed, "time": obs.get("timestamp") if observed else hour["startTime"],
            "isDay": hour["isDaytime"],
        },
        "next": {"name": periods[0]["name"], "text": periods[0]["detailedForecast"]},
        "days": daily(periods),
        "alerts": [{"event": a["properties"]["event"], "ends": a["properties"].get("ends")
                    or a["properties"].get("expires")} for a in alerts],
    })
