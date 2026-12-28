"use strict";
let events = null;        // decrypted calendar events, or null when the calendar is off or locked

function tickClock() {
  const d = new Date(), el = $("clock");
  if (!el) return;
  el.innerHTML = (d.getHours() % 12 || 12) + ":" + pad(d.getMinutes()) + "<small>" + (d.getHours() < 12 ? "AM" : "PM") + "</small>";
  $("date").textContent = d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
}

function weatherCard() {
  const w = DB.weather;
  let right = '<div class="cond soft">Weather has not loaded yet</div>', days = "";
  if (w) {
    const n = w.now, a = w.alerts[0];
    const wind = n.wind == null ? "" : n.wind < 3 ? ", calm" : ", wind " + n.wind + (n.gust ? " to " + n.gust : "") + " mph";
    const old = hoursOld(w.generated) > 3 ? '<div class="alert">As of ' + esc(weekday(isoDay(new Date(w.generated))) + " " + timeOf(w.generated)) + "</div>" : "";
    right = '<div class="temp num">' + wxIcon(n.text, n.isDay) + deg(n.temp) + '</div><div class="cond">' + esc(n.text + wind) +
      (a ? '<div class="alert">' + esc(a.event) + (w.alerts.length > 1 ? " +" + (w.alerts.length - 1) : "") + "</div>" : "") + old + "</div>";
    const today = isoDay(new Date());
    days = w.days.filter(d => d.date >= today).map(d => '<div><span>' + weekday(d.date) + "</span>" + wxIcon(d.text, true) +
      '<span class="num"><b>' + deg(d.hi) + '</b> <span class="soft">' + deg(d.lo) + '</span></span><span class="soft num">' +
      (d.pop >= 15 ? d.pop + "%" : "&nbsp;") + "</span></div>").join("");
  }
  return '<div class="panel nowcard"><div class="nowtop"><div><div id="clock" class="num"></div><div id="date"></div></div><div>' +
    right + '</div></div><div class="days">' + days + "</div></div>";
}

function phenologyCard() {
  const p = DB.phenology || {}, d = new Date(), key = pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  const keys = Object.keys(p).sort();
  // With no entry for today, show the most recent earlier one and say which day it is from.
  const use = p[key] ? key : keys.filter(k => k < key).pop() || keys[keys.length - 1];
  if (!use) return '<div class="panel pheno"><h2>Montana today</h2><p>Add notes to data/phenology.json</p></div>';
  const note = typeof p[use] === "string" ? { note: p[use] } : p[use];
  const foot = [use !== key ? "From " + shortDate("2024-" + use) : "", note.sample ? "Sample note" : ""].filter(Boolean).join(". ");
  return '<div class="panel pheno"><h2>Montana today</h2><p>' + esc(note.note) + "</p><small>" + esc(foot) + "</small></div>";
}

function snowCard() {
  const s = DB.snow;
  if (!s) return '<div class="panel snowcard"><h2>Snow</h2><p>Snow data has not loaded yet</p></div>';
  const live = s.resorts.some(r => r.report);
  let list = s.resorts.slice();
  if (live) list = list.filter(r => r.report).sort((a, b) => (b.report.new24 || 0) - (a.report.new24 || 0) || a.miles - b.miles);
  const rows = list.slice(0, 4).map(r => "<tr><td>" + esc(r.name) + "</td>" +
    (live ? "<td>" + inches(r.report.new24) + "</td><td>" + inches(r.report.base_depth) + "</td>"
          : "<td>" + inches(r.snotel && r.snotel.depth) + "</td>") +
    "<td>" + inches(r.forecast && r.forecast.s7) + "</td></tr>").join("");
  const b = s.outlook.biggest;
  return '<button class="panel snowcard" data-go="snow"><h2>Where it’s going to snow <span>All resorts ›</span></h2><div class="head">' + esc(s.outlook.headline) + "</div>" +
    (b ? '<div class="soft">Biggest 7-day total: ' + esc(b.name) + ", about " + inches(b.s7) + "</div>" : "") +
    '<table class="rows num"><tr><th>' + (live ? "Resort reports, " + esc(shortDate(s.reports.date)) : "Nearest resorts") + "</th>" +
    (live ? "<th>24-hour</th><th>Base</th>" : "<th>SNOTEL depth</th>") + "<th>Next 7 days</th></tr>" + rows + "</table></button>";
}

function sideCard() {
  if (events) {
    const now = Date.now(), up = events.filter(e => (e.allDay ? fromDay(e.end).getTime() - 432e5 : new Date(e.end).getTime()) > now).slice(0, 6);
    return '<div class="panel"><h2>Coming up</h2><div class="eventlist">' + (up.map(e => '<div><span class="soft">' +
      (fromDay(e.start) - Date.now() < 6 * 864e5 ? weekday(e.start) : shortDate(e.start)) + (e.allDay ? "" : " " + timeOf(e.start).replace(":00", "")) + "</span><span>" + esc(e.title) + "</span></div>").join("") ||
      "<p>Nothing in the next two weeks</p>") + "</div></div>";
  }
  const b = DB.birds && DB.birds[dayIndex(DB.birds.length)];
  if (!b) return '<div class="panel"></div>';
  const ph = photosFor(b)[0];
  return '<button class="panel teaser" data-go="birds">' + (ph ? '<img alt="" src="' + esc(ph.url) + '">' : "") +
    '<div><span class="soft">Bird of the day</span><strong>' + esc(b.name) + "</strong></div></button>";
}

function tickerStrip() {
  const s = DB.stocks;
  const q = s ? s.quotes.map(x => '<span class="num"><b>' + esc(x.symbol) + "</b>" + (x.price == null ? "–" : "$" + x.price.toFixed(2)) +
    (x.pct == null ? "" : ' <span class="' + (x.pct < 0 ? "down" : "up") + '">' + (x.pct < 0 ? "−" : "+") + Math.abs(x.pct).toFixed(2) + "%</span>") + "</span>").join("") : "Prices have not loaded yet";
  const last = s && s.quotes.map(x => x.time).filter(Boolean).sort().pop();
  return '<div class="panel ticker">' + q + (last ? '<span class="soft stamp">Prices from ' + esc(shortDate(isoDay(new Date(last)))) + "</span>" : "") + "</div>";
}

function renderHome() {
  $("home").innerHTML = weatherCard() + phenologyCard() + snowCard() + sideCard() + tickerStrip();
  tickClock();
}

// The calendar file is encrypted. The key is given to the frame once, in the address after "#k=",
// and kept only in this browser. The part after "#" is never sent to the web server.
async function unlockCalendar() {
  const m = location.hash.match(/k=([\w-]+)/);
  if (m) { localStorage.setItem("calendarKey", m[1]); history.replaceState(null, "", location.pathname + location.search); }
  const c = DB.calendar, k = localStorage.getItem("calendarKey");
  events = null;
  if (!c || c.status !== "encrypted" || !k) return;
  const bytes = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), x => x.charCodeAt(0));
  try {
    const key = await crypto.subtle.importKey("raw", bytes(k), "AES-GCM", false, ["decrypt"]);
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(c.iv) }, key, bytes(c.data));
    events = JSON.parse(new TextDecoder().decode(plain));
  } catch (e) { console.warn("Calendar could not be unlocked"); }
}
