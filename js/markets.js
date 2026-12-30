"use strict";
const PER_BATCH = 5;      // how many fit across the Home strip; more than this take turns
let batchShown = 0;

// The order set by dragging on the frame. Anything added to the watchlist since goes last.
function readMarketOrder() {
  try { const o = JSON.parse(localStorage.getItem("marketOrder")); return Array.isArray(o) ? o : []; } catch (e) { return []; }
}
function marketList() {
  const q = DB.stocks ? DB.stocks.quotes : [], order = readMarketOrder(), place = x => { const i = order.indexOf(x.symbol); return i < 0 ? order.length : i; };
  return q.slice().sort((a, b) => place(a) - place(b));
}
function saveMarketOrder(shown) {
  const next = shown.slice(), same = DB.stocks.quotes.every((q, i) => q.symbol === shown[i]);
  // A symbol whose price is missing today keeps its place.
  const all = readMarketOrder().map(s => shown.includes(s) ? next.shift() : s).concat(next);
  if (same && all.length === shown.length) localStorage.removeItem("marketOrder"); else localStorage.setItem("marketOrder", JSON.stringify(all));
  batchShown = 0;
}

function marketPicks() {
  const q = marketList();
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem("markets")); } catch (e) { /* unreadable: use the defaults */ }
  return Array.isArray(saved) ? q.filter(x => saved.includes(x.symbol)) : q.filter(x => x.show);
}
const unitOf = x => x.unit != null ? x.unit : x.symbol[0] === "^" ? "" : "$";       // "$", "%" for a yield, or "" for an index
const plainPrice = (x, v) => v == null ? "–" : (unitOf(x) === "$" ? "$" : "") + v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + (unitOf(x) === "%" ? "%" : "");
const money = x => plainPrice(x, x.price);
const moved = (n, unit) => n == null ? "" : Math.abs(n) < .005 ? '<span class="soft">0.00' + unit + "</span>" : '<span class="' + (n < 0 ? "down" : "up") + '">' + (n < 0 ? "−" : "+") + Math.abs(n).toFixed(2) + unit + "</span>";
// A yield is already a percentage, so its change is given in points, not percent of a percent.
// Up is worry for a mood gauge, so its change is not colored as good or bad.
const plainMove = (x, html) => x.mood ? html.replace(/class="(up|down)"/, 'class="plain"') : html;
const change = x => plainMove(x, unitOf(x) === "%" ? moved(x.change, " pts") : moved(x.pct, "%"));
const priceDay = x => x.time ? shortDate(isoDay(new Date(x.time))) : "";
// The date most prices share. Bitcoin and oil also trade when the stock market is closed, so they can be newer.
function quoteDate() {
  const n = {};
  (DB.stocks ? DB.stocks.quotes : []).map(priceDay).filter(Boolean).forEach(d => { n[d] = (n[d] || 0) + 1; });
  return Object.keys(n).sort((a, b) => n[b] - n[a])[0] || "";
}
// Time for today's prices, date for older ones.
const asOf = x => !x ? "" : priceDay(x) === shortDate(isoDay(new Date())) ? timeOf(x.time) : priceDay(x);

// ---- live prices
// GitHub can be hours late, so the page asks CNBC itself. Unofficial, like Yahoo, but it lets a web page read it.
// Yahoo's saved files stay as the fallback and supply the charts.
const PRICES_MS = 2 * 60 * 1000;
const CNBC = "https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol?requestMethod=itv&noform=1&partnerId=2&fund=1&exthrs=0&output=json&symbols=";
const livePrices = {};
const plainNumber = s => { const n = parseFloat(String(s == null ? "" : s).replace(/[,%$]/g, "")); return isFinite(n) ? n : null; };

async function loadPrices() {
  const list = DB.stocks ? DB.stocks.quotes.filter(q => q.cnbc) : [];
  if (!list.length || !$("night").hidden) return;
  try {
    const r = await fetch(CNBC + list.map(q => encodeURIComponent(q.cnbc)).join("%7C"), { cache: "no-store", signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(r.status);
    const got = (await r.json()).FormattedQuoteResult.FormattedQuote;
    list.forEach(q => {
      const c = got.find(g => g.symbol === q.cnbc && !g.code), price = c && plainNumber(c.last), prev = c && plainNumber(c.previous_day_closing);
      if (!price || !c.last_time) return;
      // Funds give only a date. The others end in "-0500", which needs a colon to be a standard time.
      const time = c.last_time.length === 10 ? c.last_time + "T14:00:00" : c.last_time.replace(/([+-]\d\d)(\d\d)$/, "$1:$2");
      livePrices[q.symbol] = { at: Date.now(), price, time, change: prev ? price - prev : null, pct: prev ? (price / prev - 1) * 100 : null };
    });
  } catch (e) { console.warn("Could not load live prices", e); health.note("prices", false); return; }
  health.note("prices", true);
  applyPrices();
  const strip = document.querySelector("#home .ticker");
  if (tab === "home" && strip) strip.outerHTML = tickerStrip();
  else if (tab === "markets" && Date.now() - lastTouch > 15000) renderMarkets(true);      // not while someone is reading the chart
}

function applyPrices() {
  if (!DB.stocks) return;
  DB.stocks.quotes.forEach(q => {
    const p = livePrices[q.symbol];
    if (!p || p.at < Date.parse(DB.stocks.generated)) return;
    Object.assign(q, { price: p.price, change: p.change, pct: p.pct, time: p.time });
    const day = isoDay(new Date(p.time));
    if (q.high && p.price > q.high) { q.high = p.price; q.highDay = day; }
    if (q.low && p.price < q.low) { q.low = p.price; q.lowDay = day; }
  });
}

// "mood" in the watchlist holds the levels where calm turns nervous and nervous turns stressed (the VIX).
function moodOf(x) {
  if (!x.mood || x.price == null) return "";
  const word = x.price < x.mood[0] ? "calm" : x.price < x.mood[1] ? "nervous" : "stressed";
  return '<span class="mood ' + word + '">' + word + "</span>";
}

// The mood gauge stays put at the left and opens its own chart. The other choices take turns beside it.
function tickerStrip() {
  const all = marketPicks(), pin = all.find(x => x.mood), p = all.filter(x => x !== pin), size = pin ? PER_BATCH - 1 : PER_BATCH, batches = [];
  for (let i = 0; i < p.length; i += size) batches.push(p.slice(i, i + size));
  if (batchShown >= batches.length) batchShown = 0;
  const day = x => priceDay(x) && priceDay(x) !== quoteDate() ? ", " + esc(priceDay(x)) : "";
  const quote = x => '<span><span class="soft">' + esc(x.label) + day(x) + "</span><br>" + money(x) + " " + change(x) + "</span>";
  return '<div class="panel ticker num">' +
    (pin ? '<button class="pin" data-go="markets" data-quote="' + esc(pin.symbol) + '"><span><span class="soft">' + esc(pin.label) + day(pin) + "</span> " + change(pin) + "<br>" + money(pin) + " " + moodOf(pin) + "</span></button>" : "") +
    '<button class="turns" data-go="markets">' + (!DB.stocks ? "<span>Prices have not loaded yet</span>" : !all.length ? "<span>Choose what to show here</span>" :
    '<span class="batches">' + batches.map((b, i) => '<span class="batch' + (i === batchShown ? " on" : "") + '" style="grid-template-columns:repeat(' + size + ',1fr)">' + b.map(quote).join("") + "</span>").join("") + "</span>") +
    '<span class="soft more">' + esc(DB.stocks ? asOf(DB.stocks.quotes.find(q => priceDay(q) === quoteDate())) : "") + "<br>Charts ›</span></button></div>";
}

function fadeMarkets() {
  const all = document.querySelectorAll("#home .batch");
  if (tab !== "home" || all.length < 2) return;
  batchShown = (batchShown + 1) % all.length;
  all.forEach((el, i) => el.classList.toggle("on", i === batchShown));
}

function toggleMarket(symbol) {
  const on = marketPicks().map(x => x.symbol);
  localStorage.setItem("markets", JSON.stringify(on.includes(symbol) ? on.filter(s => s !== symbol) : on.concat(symbol)));
  renderMarkets();
}

const DAILY_NOTE = "Mutual funds get one price a day, after the market closes. Until then you see the last closing price.";
let marketPick = null, span = "30";      // symbol and time range on the chart

function marketSeries(symbol) {
  const h = DB.history && DB.history[symbol];
  if (!h) return [];
  const now = isoDay(new Date());      // Bitcoin's day changes at midnight in London, so its latest can be dated tomorrow
  const rows = h.days.map((d, i) => ({ d: d > now ? now : d, v: h.close[i] }));
  // End the line at the price on screen.
  const q = DB.stocks.quotes.find(x => x.symbol === symbol), last = rows[rows.length - 1];
  if (q && q.price != null && q.time && last) {
    const d = isoDay(new Date(q.time));
    if (d > last.d) rows.push({ d, v: q.price }); else if (d === last.d) last.v = q.price;
  }
  if (span === "365") return rows;
  const from = new Date(); from.setDate(from.getDate() - 30);
  return rows.filter(r => r.d >= isoDay(from));
}

// One line, a few round-number gridlines and dates. Touch or drag to read any day.
const CH = { w: 696, h: 340, l: 6, r: 78, t: 14, b: 34 };
function priceChart(x, rows) {
  if (rows.length < 2) return '<p class="nochart soft">Price history has not loaded yet</p>';
  const lo = Math.min(...rows.map(r => r.v)), hi = Math.max(...rows.map(r => r.v)), room = (hi - lo || hi * .01) * .08;
  const a = lo - room, b = hi + room, right = CH.w - CH.r, bottom = CH.h - CH.b;
  const X = i => CH.l + i / (rows.length - 1) * (right - CH.l), Y = v => bottom - (v - a) / (b - a) * (bottom - CH.t);
  const raw = (b - a) / 4, p = Math.pow(10, Math.floor(Math.log10(raw))), step = [1, 2, 2.5, 5, 10].map(m => m * p).find(m => m >= raw);
  let s = "";
  const places = step >= 1 ? 0 : step >= .1 ? 1 : 2;
  for (let v = Math.ceil(a / step) * step; v <= b; v += step)
    s += '<path class="grid" d="M' + CH.l + " " + Y(v).toFixed(1) + "H" + right + '"/><text x="' + (right + 10) + '" y="' + (Y(v) + 6).toFixed(1) + '">' + v.toLocaleString("en-US", { minimumFractionDigits: places, maximumFractionDigits: places }) + "</text>";
  [0, 1, 2, 3].forEach(k => {
    const i = Math.round(k / 3 * (rows.length - 1)), when = span === "365" ? fromDay(rows[i].d).toLocaleDateString("en-US", { month: "short", year: "numeric" }) : shortDate(rows[i].d);
    s += '<text y="' + (CH.h - 8) + '" x="' + X(i) + '" text-anchor="' + (k === 0 ? "start" : k === 3 ? "end" : "middle") + '">' + when + "</text>";
  });
  const d = rows.map((r, i) => (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(r.v).toFixed(1)).join(""), n = rows.length - 1;
  s += '<path class="line" d="' + d + '"/><circle class="end" cx="' + X(n) + '" cy="' + Y(rows[n].v) + '" r="6"/><g id="cross" visibility="hidden"><path d="M0 ' + CH.t + "V" + bottom + '"/><circle r="7"/></g>';
  priceChart.at = px => { const i = Math.max(0, Math.min(n, Math.round((px - CH.l) / (right - CH.l) * n))); return { row: rows[i], x: X(i), y: Y(rows[i].v) }; };
  return '<svg id="pricechart" width="' + CH.w + '" height="' + CH.h + '" role="img" aria-label="Price of ' + esc(x.label) + '">' + s + "</svg>";
}

function readChart(e) {
  const svg = $("pricechart"), c = $("cross");
  if (!svg || !e.target.closest || e.target.closest("#pricechart") !== svg) return;
  const p = priceChart.at(e.clientX - svg.getBoundingClientRect().left), x = DB.stocks.quotes.find(q => q.symbol === marketPick);
  c.setAttribute("visibility", "visible");
  c.firstChild.setAttribute("transform", "translate(" + p.x + " 0)");
  c.lastChild.setAttribute("cx", p.x); c.lastChild.setAttribute("cy", p.y);
  $("chartread").innerHTML = "<b>" + plainPrice(x, p.row.v) + "</b> on " + esc(shortDate(p.row.d)) + (span === "365" ? ", " + p.row.d.slice(0, 4) : "");
}
document.addEventListener("pointerdown", readChart);
document.addEventListener("pointermove", readChart);

function homeCount(on) {
  const pin = DB.stocks.quotes.some(q => q.mood && on.includes(q.symbol)), n = on.length - (pin ? 1 : 0), size = pin ? PER_BATCH - 1 : PER_BATCH;
  return n + (pin ? " chosen besides the VIX" : " chosen") + (n > size ? ", shown " + size + " at a time" : "");
}

// stay: leave the list where it is scrolled, even if the chosen stock is out of view.
function renderMarkets(stay) {
  if (reorder.busy()) return;
  const el = $("markets");
  if (!DB.stocks) { el.innerHTML = '<div class="panel">Prices have not loaded yet</div>'; return; }
  const quotes = marketList(), on = marketPicks().map(q => q.symbol);
  const x = quotes.find(q => q.symbol === marketPick) || quotes[0], rows = marketSeries(x.symbol), is = on.includes(x.symbol);
  marketPick = x.symbol;
  const move = rows.length > 1 ? unitOf(x) === "%" ? x.price - rows[0].v : (x.price / rows[0].v - 1) * 100 : null, where = x.high > x.low ? Math.max(0, Math.min(100, (x.price - x.low) / (x.high - x.low) * 100)) : 50;
  const end = (label, v, d) => '<div><span class="soft">' + label + "</span><b>" + plainPrice(x, v) + '</b><span class="soft">' + esc(shortDate(d)) + ", " + d.slice(0, 4) + "</span></div>";
  const old = el.querySelector(".mklist"), top = old ? old.scrollTop : 0;
  el.innerHTML = '<div class="panel list mklist num">' + quotes.map(q => '<button data-quote="' + esc(q.symbol) + '"' + (q === x ? " aria-current" : "") + "><span>" + esc(q.label) + "<small>" + (on.includes(q.symbol) ? q.daily ? "On Home, priced daily" : "On Home" : q.daily ? "Priced daily" : "&nbsp;") +
      '</small></span><span class="val">' + money(q) + "<small>" + change(q) + "</small></span></button>").join("") + '<p class="soft">Hold a name, then drag to move it</p></div><div class="panel mkdetail num"><div class="mktop"><div><h1>' + esc(x.label) + '</h1><p class="soft">' + esc(x.name) + '</p></div><div class="mkprice"><b>' + money(x) + "</b><span>" + (x.mood ? moodOf(x) + " " : "") + change(x) + ' <span class="soft">' + esc(asOf(x)) + "</span></span></div></div>" + (x.note || x.daily ? '<p class="mknote">' + esc(x.note || DAILY_NOTE) + "</p>" : "") +
    '<div class="mkbar"><button data-span="30"' + (span === "30" ? " aria-current" : "") + '>30 days</button><button data-span="365"' + (span === "365" ? " aria-current" : "") + '>1 year</button><p id="chartread">' +
      (move == null ? "" : plainMove(x, moved(move, unitOf(x) === "%" ? " pts" : "%")) + (span === "30" ? " over 30 days" : " over 1 year")) + "</p></div>" + priceChart(x, rows) +
    (x.high ? '<div class="range52">' + end("1-year low", x.low, x.lowDay) + '<div class="track"><i style="left:' + where.toFixed(1) + '%"></i><p class="soft">' + (x.price >= x.high ? "At its 1-year high" : (unitOf(x) === "%" ? (x.high - x.price).toFixed(2) + " pts" : ((1 - x.price / x.high) * 100).toFixed(1) + "%") + " below the high") + "</p></div>" + end("1-year high", x.high, x.highDay) + "</div>" : "") +
    '<button class="mkhome" role="switch" aria-checked="' + is + '" data-market="' + esc(x.symbol) + '"' + "><i></i><span>Show on Home<small>" + (x.mood ? is ? "Always showing" : "Stays on the strip when on" : homeCount(on)) + "</small></span></button></div>";
  el.querySelector(".mklist").scrollTop = top;
  const on1 = el.querySelector(".mklist [aria-current]");
  if (on1 && !stay) on1.scrollIntoView({ block: "nearest" });
}
