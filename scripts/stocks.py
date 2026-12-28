"""Prices for data/watchlist.json -> data/stocks.json.
Uses Yahoo's unofficial chart endpoint: no key, but it could change or stop working at any time.
A symbol that fails keeps its last saved price, and the page shows the price's date."""
from datetime import datetime, timezone
from urllib.parse import quote

from common import get_json, load, now_iso, save

URL = "https://query1.finance.yahoo.com/v8/finance/chart/{}?range=10d&interval=1d"


def one(item):
    symbol = item["symbol"]
    res = get_json(URL.format(quote(symbol)), tries=2)["chart"]["result"][0]
    closes = [c for c in res["indicators"]["quote"][0]["close"] if c is not None]
    price = res["meta"]["regularMarketPrice"]
    prev = closes[-2] if len(closes) > 1 else None
    return {**item, "price": round(price, 2),
            "change": None if prev is None else round(price - prev, 2),
            "pct": None if prev is None else round((price / prev - 1) * 100, 2),
            "time": datetime.fromtimestamp(res["meta"]["regularMarketTime"], timezone.utc).isoformat()}


def build():
    old = {q["symbol"]: q for q in (load("stocks.json") or {}).get("quotes", [])}
    quotes, good = [], 0
    for s in load("watchlist.json", []):
        try:
            quotes.append(one(s))
            good += 1
        except Exception as e:
            print(f"  stocks: {s['symbol']} failed ({e})")
            quotes.append({"price": None, "change": None, "pct": None, "time": None, **old.get(s["symbol"], {}), **s})
    if not good:
        raise RuntimeError("no quotes loaded")
    save("stocks.json", {"generated": now_iso(), "quotes": quotes})
