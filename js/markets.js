"use strict";
const MAX_PICKS = 5;      // how many fit across the Home strip

function marketPicks() {
  const q = DB.stocks ? DB.stocks.quotes : [];
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem("markets")); } catch (e) { /* unreadable: use the defaults */ }
  const use = Array.isArray(saved) ? q.filter(x => saved.includes(x.symbol)) : q.filter(x => x.show);
  return use.slice(0, MAX_PICKS);
}
const money = x => x.price == null ? "–" : (x.symbol[0] === "^" ? "" : "$") + x.price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const change = x => x.pct == null ? "" : '<span class="' + (x.pct < 0 ? "down" : "up") + '">' + (x.pct < 0 ? "−" : "+") + Math.abs(x.pct).toFixed(2) + "%</span>";
const quoteDate = () => { const t = DB.stocks && DB.stocks.quotes.map(x => x.time).filter(Boolean).sort().pop(); return t ? shortDate(isoDay(new Date(t))) : ""; };

function tickerStrip() {
  const p = marketPicks();
  return '<button class="panel ticker num" data-go="markets">' + (!DB.stocks ? "<span>Prices have not loaded yet</span>" : p.length ? p.map(x =>
    '<span><span class="soft">' + esc(x.label) + "</span><br>" + money(x) + " " + change(x) + "</span>").join("") : "<span>Choose what to show here</span>") +
    '<span class="soft more">' + esc(quoteDate()) + "<br>Edit ›</span></button>";
}

function toggleMarket(symbol) {
  const on = marketPicks().map(x => x.symbol);
  if (on.includes(symbol)) localStorage.setItem("markets", JSON.stringify(on.filter(s => s !== symbol)));
  else if (on.length < MAX_PICKS) localStorage.setItem("markets", JSON.stringify(on.concat(symbol)));
  renderMarkets();
}

function renderMarkets() {
  const el = $("markets"), on = marketPicks().map(x => x.symbol), full = on.length >= MAX_PICKS;
  if (!DB.stocks) { el.innerHTML = '<div class="panel">Prices have not loaded yet</div>'; return; }
  el.innerHTML = '<div class="mkhead"><div><h1>Markets</h1><p class="soft">' + (full ? "Five are showing on Home. Turn one off to add another." : "Tap to choose up to five for Home. " + on.length + " chosen.") +
    " Prices from " + esc(quoteDate()) + '.</p></div><button data-tab="home">Done</button></div><div class="mkgrid num">' + DB.stocks.quotes.map(x => {
    const is = on.includes(x.symbol);
    return '<button class="panel" role="switch" aria-checked="' + is + '" data-market="' + esc(x.symbol) + '"' + (!is && full ? " disabled" : "") + '><i></i><span><b>' + esc(x.label) + '</b><small>' + esc(x.name) +
      '</small></span><span class="val">' + money(x) + "<small>" + change(x) + "</small></span></button>";
  }).join("") + "</div>";
}
