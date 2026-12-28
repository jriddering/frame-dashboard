"""Calendar events, last month through six months ahead -> data/calendar.json, always encrypted (this repo is public).
Needs CALENDAR_KEY (32 random bytes, base64url) and one address: CALENDAR_FEED_URL (our own Google script,
scripts/calendar_feed.gs, which has colors) or ICAL_URL (Google's .ics address for one calendar).
With the key or both addresses missing, no events are fetched or published."""
import base64
import hashlib
import hmac
import json
import os
import re
import urllib.request
from datetime import date, datetime
from zoneinfo import ZoneInfo

from common import USER_AGENT, save

MONTHS_BACK, MONTHS_AHEAD = 1, 6       # whole months; js/calendar.js has the same numbers
PAD_BYTES = 65536
TZ = "America/Denver"


def month_start(day, step):
    n = day.year * 12 + day.month - 1 + step
    return date(n // 12, n % 12 + 1, 1)


def read_events(ics, today=None):
    import icalendar
    import recurring_ical_events
    tz = ZoneInfo(TZ)
    today = today or datetime.now(tz).date()
    cal = icalendar.Calendar.from_ical(ics)
    out = []
    for e in recurring_ical_events.of(cal).between(month_start(today, -MONTHS_BACK), month_start(today, MONTHS_AHEAD + 1)):
        if str(e.get("STATUS", "")).upper() == "CANCELLED":
            continue
        start = e["DTSTART"].dt
        end = e["DTEND"].dt if "DTEND" in e else start
        all_day = isinstance(start, date) and not isinstance(start, datetime)
        if not all_day:
            start, end = (x.replace(tzinfo=tz) if x.tzinfo is None else x.astimezone(tz) for x in (start, end))
        item = {"title": str(e.get("SUMMARY", "Busy")), "start": start.isoformat(), "end": end.isoformat(), "allDay": all_day}
        if e.get("LOCATION"):
            item["place"] = str(e["LOCATION"])
        if e.get("COLOR"):
            item["color"] = str(e["COLOR"])
        out.append(item)
    print("calendar address includes colors:", any("color" in x for x in out))
    return in_order(out)


def read_feed(text):
    """Events from scripts/calendar_feed.gs."""
    out = []
    for e in json.loads(text)["events"]:
        item = {"title": str(e["title"]), "start": e["start"], "end": e["end"], "allDay": bool(e["allDay"])}
        if e.get("place"):
            item["place"] = str(e["place"])
        if re.fullmatch(r"#[0-9a-fA-F]{6}", e.get("color") or ""):
            item["color"] = e["color"].lower()
        out.append(item)
    return in_order(out)


def in_order(events):
    return sorted(events, key=lambda x: (x["start"][:10], not x["allDay"], x["start"], x["title"]))


def encrypt(events, key_text):
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    key = base64.urlsafe_b64decode(key_text + "=" * (-len(key_text) % 4))
    if len(key) != 32:
        raise ValueError("CALENDAR_KEY must be 32 bytes")
    # Pad so the file size does not reveal how many events there are.
    text = json.dumps(events).encode()
    text += b" " * (-len(text) % PAD_BYTES)
    # Taken from the contents, so an unchanged calendar gives the same file and is not saved to git again.
    iv = hmac.new(key, b"iv" + text, hashlib.sha256).digest()[:12]
    return {"iv": base64.b64encode(iv).decode(),
            "data": base64.b64encode(AESGCM(key).encrypt(iv, text, None)).decode()}


def build():
    feed, key = os.environ.get("CALENDAR_FEED_URL"), os.environ.get("CALENDAR_KEY")
    url = feed or os.environ.get("ICAL_URL")
    if not (url and key):
        save("calendar.json", {"status": "off"})
        return
    try:
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(req, timeout=90) as r:
            text = r.read()
        body = encrypt(read_feed(text) if feed else read_events(text), key)
    except Exception as e:
        # The message could contain the private address, so report only the type.
        raise RuntimeError(f"calendar failed: {type(e).__name__}") from None
    save("calendar.json", {"status": "encrypted", **body})
