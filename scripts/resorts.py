"""Latest resort-reported conditions from the scraper's Firestore collection.
Needs the FIREBASE_SERVICE_ACCOUNT environment variable (the service account JSON itself)."""
import json
import os
import re
from urllib.parse import quote

COLLECTION = "snow_reports"
NUMBERS = ("snow_24h_summit", "snow_24h_base", "snow_overnight", "base_depth", "summit_depth",
           "temp_base", "temp_summit", "wind_speed")
TEXTS = ("lifts_open", "runs_open", "conditions_surface", "last_updated", "comments")
NAMES = {"LookoutPass": "Lookout Pass", "BigMountain": "Big Mountain", "LostTrail": "Lost Trail",
         "TetonPass": "Teton Pass", "BridgerBowl": "Bridger Bowl", "BigSky": "Big Sky",
         "RedLodge": "Red Lodge Mountain", "RedLodgeMountain": "Red Lodge Mountain",
         "GreatDivide": "Great Divide", "BearPaw": "Bear Paw", "SilverMountain": "Silver Mountain",
         "TurnerMountain": "Turner Mountain"}


def plain(v):
    """Firestore REST value -> Python value (only the simple types used here)."""
    kind, x = next(iter(v.items()))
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


def clean(doc):
    out = {k: number(doc.get(k)) for k in NUMBERS}
    for k in TEXTS:
        out[k] = text(k, doc.get(k))
    # The scraper adds this tag when a resort's own page has not been updated.
    if out["comments"] and "[STALE]" in out["comments"]:
        out["stale"] = True
        out["comments"] = text("comments", out["comments"].replace("[STALE]", ""))
    new = [v for v in (out["snow_24h_summit"], out["snow_24h_base"]) if v is not None]
    out["new24"] = max(new) if new else None
    return out


def fetch():
    """Return {"status", "date", "by_name"}."""
    raw = os.environ.get("FIREBASE_SERVICE_ACCOUNT")
    if not raw:
        return {"status": "off", "date": None, "by_name": {}}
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
        return {"status": "empty", "date": None, "by_name": {}}
    day = newest[0]["date"]
    rows = query(where={"fieldFilter": {"field": {"fieldPath": "date"}, "op": "EQUAL", "value": {"stringValue": day}}})
    return {"status": "ok", "date": day,
            "by_name": {NAMES.get(r.get("resort"), r.get("resort")): clean(r) for r in rows}}
