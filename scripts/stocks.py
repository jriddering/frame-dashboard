"""Prices for data/watchlist.json -> data/stocks.json, and a year of daily closes -> data/history.json.
Uses Yahoo's unofficial chart endpoint: no key, but it could change or stop working at any time.
A symbol that fails keeps its last saved price, and the page shows the price's date."""
import json
from datetime import datetime, timezone
from urllib.parse import quote

from common import DATA, get_json, load, now_iso, save

URL = "https://query1.finance.yahoo.com/v8/finance/chart/{}?range=1y&interval=1d"


def one(item):
    symbol = item["symbol"]
    res = get_json(URL.format(quote(symbol)), tries=2)["chart"]["result"][0]
    q, offset = res["indicators"]["quote"][0], res["meta"].get("gmtoffset", 0)
    day = [datetime.fromtimestamp(t + offset, timezone.utc).date().isoformat() for t in res["timestamp"]]
    rows = [(d, c) for d, c in zip(day, q["close"]) if c is not None]
    closes = [c for _, c in rows]
    highs = [(h, d) for d, h in zip(day, q["high"]) if h]
    lows = [(x, d) for d, x in zip(day, q["low"]) if x]
    top, low = max(highs), min(lows)
    price = res["meta"]["regularMarketPrice"]
    prev = closes[-2] if len(closes) > 1 else None
    # Yahoo stamps a mutual fund with this morning's time even though the price is from the last close.
    when = rows[-1][0] + "T14:00:00" if item.get("daily") else datetime.fromtimestamp(res["meta"]["regularMarketTime"], timezone.utc).isoformat()
    history = {"days": [d for d, _ in rows], "close": [round(c, 2) for c in closes]}
    return history, {**item, "high": round(top[0], 2), "highDay": top[1], "low": round(low[0], 2), "lowDay": low[1], "price": round(price, 2),
            "change": None if prev is None else round(price - prev, 2),
            "pct": None if prev is None else round((price / prev - 1) * 100, 2),
            "time": when}


def build():
    old = {q["symbol"]: q for q in (load("stocks.json") or {}).get("quotes", [])}
    past = load("history.json", {})
    quotes, good = [], 0
    for s in load("watchlist.json", []):
        try:
            past[s["symbol"]], quote_now = one(s)
            quotes.append(quote_now)
            good += 1
        except Exception as e:
            print(f"  stocks: {s['symbol']} failed ({e})")
            quotes.append({"price": None, "change": None, "pct": None, "time": None, **old.get(s["symbol"], {}), **s})
    if not good:
        raise RuntimeError("no quotes loaded")
    # One line per symbol keeps the daily change small.
    keep = [q["symbol"] for q in quotes if q["symbol"] in past]
    (DATA / "history.json").write_text("{\n" + ",\n".join(f"{json.dumps(k)}: {json.dumps(past[k], separators=(',', ':'))}" for k in keep) + "\n}\n",
                                       encoding="utf-8", newline="\n")
    save("stocks.json", {"generated": now_iso(), "quotes": quotes})
