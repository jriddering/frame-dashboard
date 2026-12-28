"""Upcoming calendar events -> data/calendar.json, always encrypted (this repo is public).
Needs two secrets: ICAL_URL (the .ics address) and CALENDAR_KEY (32 random bytes, base64url).
With either one missing, no events are fetched or published."""
import base64
import json
import os
import urllib.request
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from common import USER_AGENT, now_iso, save

DAYS_AHEAD = 14
MAX_EVENTS = 60
TZ = "America/Denver"


def read_events(ics, today=None):
    import icalendar
    import recurring_ical_events
    tz = ZoneInfo(TZ)
    today = today or datetime.now(tz).date()
    cal = icalendar.Calendar.from_ical(ics)
    out = []
    for e in recurring_ical_events.of(cal).between(today, today + timedelta(days=DAYS_AHEAD)):
        if str(e.get("STATUS", "")).upper() == "CANCELLED":
            continue
        start = e["DTSTART"].dt
        end = e["DTEND"].dt if "DTEND" in e else start
        all_day = isinstance(start, date) and not isinstance(start, datetime)
        if not all_day:
            start, end = (x.replace(tzinfo=tz) if x.tzinfo is None else x.astimezone(tz) for x in (start, end))
        out.append({"title": str(e.get("SUMMARY", "Busy")), "start": start.isoformat(),
                    "end": end.isoformat(), "allDay": all_day})
    out.sort(key=lambda x: (x["start"][:10], not x["allDay"], x["start"]))
    return out[:MAX_EVENTS]


def encrypt(events, key_text):
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    key = base64.urlsafe_b64decode(key_text + "=" * (-len(key_text) % 4))
    if len(key) != 32:
        raise ValueError("CALENDAR_KEY must be 32 bytes")
    iv = os.urandom(12)
    # Pad so the file size does not reveal how many events there are.
    text = json.dumps(events).encode()
    text += b" " * (-len(text) % 16384)
    return {"iv": base64.b64encode(iv).decode(),
            "data": base64.b64encode(AESGCM(key).encrypt(iv, text, None)).decode()}


def build():
    url, key = os.environ.get("ICAL_URL"), os.environ.get("CALENDAR_KEY")
    if not (url and key):
        save("calendar.json", {"status": "off"})
        return
    try:
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(req, timeout=30) as r:
            ics = r.read()
        body = encrypt(read_events(ics), key)
    except Exception as e:
        # The message could contain the private address, so report only the type.
        raise RuntimeError(f"calendar failed: {type(e).__name__}") from None
    save("calendar.json", {"status": "encrypted", "generated": now_iso(), **body})
