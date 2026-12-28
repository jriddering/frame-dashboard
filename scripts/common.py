"""Shared helpers for the data scripts (standard library only)."""
import json
import math
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
USER_AGENT = "frame-dashboard (personal, non-commercial)"


def get_json(url, tries=3, timeout=30, headers=None):
    for attempt in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, **(headers or {})})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return json.load(r)
        except Exception:
            if attempt == tries - 1:
                raise
            time.sleep(2 + 2 * attempt)


def load(name, default=None):
    path = DATA / name
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else default


def save(name, obj):
    text = json.dumps(obj, indent=1, ensure_ascii=False, allow_nan=False) + "\n"
    (DATA / name).write_text(text, encoding="utf-8", newline="\n")


def now_iso():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def miles(lat1, lon1, lat2, lon2):
    a, b = math.radians(lat1), math.radians(lat2)
    h = (math.sin((b - a) / 2) ** 2
         + math.cos(a) * math.cos(b) * math.sin(math.radians(lon2 - lon1) / 2) ** 2)
    return 3958.8 * 2 * math.asin(math.sqrt(h))
