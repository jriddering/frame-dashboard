"""Season snow water at each resort's SNOTEL station: this season, last season and the median. -> data/season.json"""
import json
from datetime import date, datetime, timedelta, timezone

from common import DATA, get_json, load, now_iso

API = "https://wcc.sc.egov.usda.gov/awdbRestApi/services/v1/data"
STEP, DAYS = 5, 273        # one point every five days, October 1 through June 30
REFRESH_HOURS = 12


def line(values, start, key):
    """Values every STEP days from October 1. Days that have not happened yet, or were not reported, are None."""
    by_day = {v["date"]: v.get(key) for v in values}
    return [by_day.get((start + timedelta(days=n)).isoformat()) for n in range(0, DAYS, STEP)]


def build():
    old = load("season.json") or {}
    today = date.today()
    this = date(today.year if today.month >= 10 else today.year - 1, 10, 1)
    last = date(this.year - 1, 10, 1)
    ids = sorted({(((r.get("report") or {}).get("station") or {}).get("triplet") or "") for r in load("snow.json")["resorts"]} - {""})
    ids = [i for i in ids if i.endswith(":SNTL")]
    fresh = old.get("generated") and datetime.now(timezone.utc) - datetime.fromisoformat(old["generated"]) < timedelta(hours=REFRESH_HOURS)
    if not ids or (fresh and set(ids) <= set(old["stations"])):
        return
    rows = get_json(f"{API}?stationTriplets={','.join(ids)}&elements=WTEQ&duration=DAILY&beginDate={last}&endDate={today}&centralTendencyType=MEDIAN", timeout=60)
    stations = dict(old.get("stations", {})) if old.get("season") == this.year else {}
    for r in rows:
        values = r["data"][0]["values"] if r.get("data") else []
        now = [v for v in values if v["date"] >= this.isoformat() and v.get("value") is not None]
        if not now:
            continue
        end = date.fromisoformat(now[-1]["date"])
        stations[r["stationTriplet"]] = {"now": line(values, this, "value"), "last": line(values, last, "value"),
                                         "median": line(values, last, "median"), "end": [(end - this).days, now[-1]["value"]]}
    out = {"generated": now_iso(), "season": this.year, "step": STEP, "stations": stations}
    (DATA / "season.json").write_text(json.dumps(out, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
