"""Latest resort-reported conditions from the scraper's Firestore collection.
Needs the FIREBASE_SERVICE_ACCOUNT environment variable (the service account JSON itself)."""
import json
import os
import re
from datetime import date, timedelta
from urllib.parse import quote

COLLECTION = "snow_reports"
NUMBERS = ("snow_24h_summit", "snow_24h_base", "snow_48h_summit", "snow_48h_base", "snow_overnight", "base_depth", "summit_depth",
           "temp_base", "temp_summit", "wind_speed")
TEXTS = ("lifts_open", "runs_open", "conditions_surface", "last_updated", "comments")
NAMES = {"LookoutPass": "Lookout Pass", "BigMountain": "Big Mountain", "LostTrail": "Lost Trail",
         "TetonPass": "Teton Pass", "BridgerBowl": "Bridger Bowl", "BigSky": "Big Sky",
         "RedLodge": "Red Lodge Mountain", "RedLodgeMountain": "Red Lodge Mountain",
         "GreatDivide": "Great Divide", "BearPaw": "Bear Paw", "SilverMountain": "Silver Mountain",
         "TurnerMountain": "Turner Mountain"}
CHART_DAYS = 5
OLD_DAYS = 2           # a report this many days behind the day it was collected counts as old


def plain(v):
    """Firestore REST value -> Python value (only the types used here)."""
    kind, x = next(iter(v.items()))
    if kind == "mapValue":
        return {k: plain(y) for k, y in x.get("fields", {}).items()}
    if kind == "arrayValue":
        return [plain(y) for y in x.get("values", [])]
    if kind in ("integerValue", "doubleValue"):
        return float(x)
    return x if kind in ("stringValue", "timestampValue") else None


def number(x):
    """Keep 'not reported' as None, never 0."""
    try:
        n = float(x)
    except (TypeError, ValueError):
        return None
    return round(n, 1) if n == n and abs(n) < 1e5 else None


COMMENT_LENGTH = 600
NOTHING = ("", "n/a", "none", "null", "nan", "no major bulletin found.")


def text(key, x):
    s = re.sub(r"\s+", " ", str(x or "")).strip()
    if key in ("lifts_open", "runs_open"):
        s = re.sub(r"(\d)\.0\b", r"\1", s)                                    # "7.0" -> "7"
        s = re.sub(r"(\d)\s*(?:/|of)\s*(\d)", r"\1 of \2", s)               # "4 / 5", "4of 4" -> "4 of 5"
    if len(s) > COMMENT_LENGTH:
        s = s[:COMMENT_LENGTH].rsplit(" ", 1)[0].rstrip(" ,.;:-") + "…"
    return None if s.lower() in NOTHING else s


def part(x):
    return x if isinstance(x, dict) else {}


def most(*values):
    values = [v for v in values if v is not None]
    return max(values) if values else None


def new_snow(doc):
    return most(number(doc.get("snow_24h_summit")), number(doc.get("snow_24h_base")))


def is_old(doc):
    """True when the resort's own report is days behind the day the scraper read it."""
    try:
        return (date.fromisoformat(doc["date"]) - date.fromisoformat(str(doc.get("last_updated"))[:10])).days >= OLD_DAYS
    except (KeyError, TypeError, ValueError):
        return False


def station(s, pct):
    """The scraper's SNOTEL tab."""
    if not s.get("station_name") or s.get("unavailable"):
        return None
    pct = str(pct if pct is not None else s.get("percent_of_median") or "").strip().rstrip("%")
    n = number(pct.lstrip(">"))
    return {"name": s["station_name"], "elev": number(s.get("elevation")), "triplet": s.get("triplet"),
            "new": number(s.get("snow_depth")), "depth": number(s.get("snotel_total_depth")),
            "swe": number(s.get("snotel_total_swe")), "sweNew": s.get("snotel_swe_24h_delta") if isinstance(s.get("snotel_swe_24h_delta"), float) else None,
            "temp": number(s.get("temp_f")), "observed": text("observed", s.get("latest_observation")),
            "median": None if n is None else (">" if pct.startswith(">") else "") + f"{n:.0f}%"}


def outlook48(f, s):
    """The scraper's Forecast tab."""
    wind = part(f.get("wind"))
    out = {"snow": number(f.get("total_snow_inches")), "water": f.get("total_precip_inches") if isinstance(f.get("total_precip_inches"), float) else None,
           "hi": number(f.get("temp_high_f")), "lo": number(f.get("temp_low_f")),
           "chance": number(f.get("precip_probability_max")), "level": number(f.get("snow_level_feet")),
           "windMin": number(wind.get("ambient_min_mph")), "windMax": number(wind.get("ambient_max_mph")),
           "gust": number(wind.get("gust_max_mph")), "words": text("words", f.get("conditions")),
           "weekMin": number(s.get("nws_7d_min_in")), "weekMax": number(s.get("nws_7d_max_in"))}
    return out if any(v is not None for v in out.values()) else None


def status(doc, out):
    """Same rule as the scraper's report page: open, pre-season or closed."""
    def count(v):
        m = re.match(r"\s*(\d+)", str(v or ""))
        return int(m.group(1)) if m else 0
    snow = any((out[k] or 0) > 0 for k in ("base_depth", "summit_depth", "snow_24h_base", "snow_24h_summit"))
    try:
        current = (date.fromisoformat(doc["date"]) - date.fromisoformat(str(doc.get("last_updated"))[:10])).days <= 3
    except (KeyError, TypeError, ValueError):
        current = False
    if count(doc.get("lifts_open")) or count(doc.get("runs_open")) or (current and snow):
        return "Open"
    return "Pre-season" if snow else "Closed"


def recent(rows, days):
    """New snow by resort for each chart day; None where there was no usable report."""
    out = {}
    for r in rows:
        if r.get("date") in days and not is_old(r):
            out.setdefault(NAMES.get(r.get("resort"), r.get("resort")), [None] * len(days))[days.index(r["date"])] = new_snow(r)
    return out


def clean(doc):
    out = {k: number(doc.get(k)) for k in NUMBERS}
    for k in TEXTS:
        out[k] = text(k, doc.get(k))
    # The scraper adds this tag when a resort's own page has not been updated.
    if out["comments"] and "[STALE]" in out["comments"]:
        out["stale"] = True
        out["comments"] = text("comments", out["comments"].replace("[STALE]", ""))
    out["new24"] = new_snow(doc)
    out["new48"] = most(out["snow_48h_summit"], out["snow_48h_base"])
    if is_old(doc):
        out["stale"] = True
    out["status"] = status(doc, out)
    out["station"] = station(part(doc.get("snotel_data")), doc.get("percent_of_median"))
    out["next48"] = outlook48(part(doc.get("nws_forecast")), part(doc.get("snotel_data")))
    return out


def fetch():
    """Return {"status", "date", "by_name", "days", "recent"}."""
    raw = os.environ.get("FIREBASE_SERVICE_ACCOUNT")
    if not raw:
        return {"status": "off", "date": None, "by_name": {}, "days": [], "recent": {}}
    from google.auth.transport.requests import AuthorizedSession
    from google.oauth2 import service_account
    info = json.loads(raw)
    creds = service_account.Credentials.from_service_account_info(
        info, scopes=["https://www.googleapis.com/auth/datastore"])
    session = AuthorizedSession(creds)
    url = (f"https://firestore.googleapis.com/v1/projects/{quote(info['project_id'])}"
           "/databases/(default)/documents:runQuery")

    def query(**extra):
        r = session.post(url, json={"structuredQuery": {"from": [{"collectionId": COLLECTION}], **extra}}, timeout=30)
        r.raise_for_status()
        return [{k: plain(v) for k, v in x["document"]["fields"].items()} for x in r.json() if "document" in x]

    newest = query(orderBy=[{"field": {"fieldPath": "date"}, "direction": "DESCENDING"}], limit=1)
    if not newest:
        return {"status": "empty", "date": None, "by_name": {}, "days": [], "recent": {}}
    day = newest[0]["date"]
    last = date.fromisoformat(day)
    days = [(last - timedelta(days=n)).isoformat() for n in range(CHART_DAYS - 1, -1, -1)]    # oldest first
    rows = query(where={"fieldFilter": {"field": {"fieldPath": "date"}, "op": "IN",
                                        "value": {"arrayValue": {"values": [{"stringValue": d} for d in days]}}}})
    return {"status": "ok", "date": day, "days": days, "recent": recent(rows, days),
            "by_name": {NAMES.get(r.get("resort"), r.get("resort")): clean(r) for r in rows if r.get("date") == day}}
