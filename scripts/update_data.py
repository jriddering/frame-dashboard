"""Refresh all live data. One source failing never blocks the others; its last file is kept."""
import sys
import time
from concurrent.futures import ThreadPoolExecutor

import cal
import season
import snow
import stocks
import weather

JOBS = {"weather": weather.build, "snow": snow.build, "season": season.build, "stocks": stocks.build, "calendar": cal.build}


def run(item):
    name, fn = item
    t = time.time()
    try:
        fn()
        return name, None, time.time() - t
    except Exception as e:
        return name, f"{type(e).__name__}: {e}", time.time() - t


with ThreadPoolExecutor(len(JOBS)) as ex:
    results = list(ex.map(run, JOBS.items()))
for name, err, secs in results:
    print(f"{name:9} {'FAILED ' + err if err else 'ok'} ({secs:.1f}s)")
sys.exit(1 if all(err for _, err, _ in results) else 0)
