"""Newest copy of Snowline's mountain forecast -> .snowline/, for snow.py and areas.py.
Snowline's own hourly build is often hours late, so when its published copy is old this runs the same build here.
On any trouble the newest copy already at hand is used."""
import json
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

from common import get_json

REPO = "https://github.com/MtMalApps/snowline"
PUBLISHED = "https://mtmalapps.github.io/snowline/data"
STORE = Path(__file__).resolve().parent.parent / ".snowline"      # kept between runs by the workflow, never committed
FILES = ("current.json", "places.json", "stations.json")
MAX_AGE_MINUTES = 60
BUILD_SECONDS = 240
LEAST_FORECASTS = 0.8                   # a new build must have at least this share of the forecasts the old one had


def age(cur):
    return (datetime.now(timezone.utc) - datetime.fromisoformat(cur["generated"])).total_seconds() / 60


def stored():
    try:
        return {f: json.loads((STORE / f).read_text(encoding="utf-8")) for f in FILES}
    except (OSError, ValueError):
        return None


def published():
    try:
        return {f: get_json(f"{PUBLISHED}/{f}", timeout=60) for f in FILES}
    except Exception as e:
        print(f"  forecast: published copy failed ({type(e).__name__})")
        return None


def built():
    with tempfile.TemporaryDirectory() as tmp:
        home = Path(tmp) / "snowline"
        subprocess.run(["git", "clone", "-q", "--depth", "1", REPO, str(home)], check=True, timeout=60)
        subprocess.run([sys.executable, "scripts/build_data.py"], cwd=home, check=True, timeout=BUILD_SECONDS, stdout=subprocess.DEVNULL)
        return {f: json.loads((home / "data" / f).read_text(encoding="utf-8")) for f in FILES}


def at_hand():
    """The newer of the copy built here and the published one."""
    return min([c for c in (stored(), published()) if c], key=lambda c: age(c["current.json"]), default=None)


def newest():
    best = at_hand()
    if best and age(best["current.json"]) <= MAX_AGE_MINUTES:
        return best, "still fresh"
    try:
        new = built()
        if best and len(new["current.json"]["forecast"]) < LEAST_FORECASTS * len(best["current.json"]["forecast"]):
            return best, "new build was missing forecasts, kept the old one"
        return new, "built here"
    except Exception as e:
        return best, f"build failed ({type(e).__name__}), kept the old one"


if __name__ == "__main__":
    data, how = newest()
    if not data:
        sys.exit("  forecast: no copy at all")
    shutil.rmtree(STORE, ignore_errors=True)
    STORE.mkdir()
    for f, body in data.items():
        (STORE / f).write_text(json.dumps(body, separators=(",", ":")), encoding="utf-8")
    print(f"forecast  {how}, {age(data['current.json']):.0f} minutes old")
