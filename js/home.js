"use strict";
let events = null;        // decrypted calendar events, or null when the calendar is off or locked

function tickClock() {
  const d = new Date(), el = $("clock");
  if (!el) return;
  el.innerHTML = (d.getHours() % 12 || 12) + ":" + pad(d.getMinutes()) + "<small>" + (d.getHours() < 12 ? "AM" : "PM") + "</small>";
  $("date").textContent = d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
}

// The clock stays put while the weather beside it fades between places.
function weatherCard() {
  const w = DB.weather;
  const layer = (p, i) => {
    const n = p.now, a = p.alerts[0], today = isoDay(new Date());
    const wind = n.wind == null ? "" : n.wind < 3 ? ", calm" : ", wind " + n.wind + (n.gust > n.wind ? " to " + n.gust : "") + " mph";
    const old = hoursOld(w.generated) > 3;
    const note = old ? "Last updated " + weekday(isoDay(new Date(w.generated))) + " " + timeOf(w.generated)
      : n.observed ? "Measured at the airport, " + timeOf(n.time) : "Forecast for this hour";
    return '<div class="place' + (i === placePick ? " on" : "") + '"><div class="temp num"><span>' + esc(p.name) + "</span>" + wxIcon(n.text, n.isDay) + deg(n.temp) +
      '</div><div class="cond">' + esc(n.text + wind) + (a ? '<div class="alert">' + esc(a.event) + (p.alerts.length > 1 ? " +" + (p.alerts.length - 1) : "") + "</div>"
        : '<div class="' + (old ? "alert" : "soft") + '">' + esc(note) + "</div>") + '</div><div class="days">' +
      p.days.filter(d => d.date >= today).slice(0, 5).map(d => d.hi == null && d.date === today
        // Once the day's high has passed, only tonight's low is left to show.
        ? "<div><span>Tonight</span>" + wxIcon(d.text, false) + '<span class="num"><span class="soft">Low</span> <b>' + deg(d.lo) + '</b></span><span class="soft num">' + (d.pop >= 15 ? d.pop + "%" : "&nbsp;") + "</span></div>"
        : "<div><span>" + weekday(d.date) + "</span>" + wxIcon(d.text, true) +
        '<span class="num"><b>' + deg(d.hi) + '</b> <span class="soft">' + deg(d.lo) + '</span></span><span class="soft num">' +
        (d.pop >= 15 ? d.pop + "%" : "&nbsp;") + "</span></div>").join("") + "</div></div>";
  };
  return '<button class="panel nowcard" data-go="weather"><div class="clockbox"><div id="clock" class="num"></div><div id="date"></div></div>' +
    (w ? w.places.map(layer).join("") : '<div class="cond soft">Weather has not loaded yet</div>') + "</button>";
}

function fadeWeather() {
  const layers = document.querySelectorAll("#home .place");
  if (tab !== "home" || layers.length < 2) return;
  placePick = (placePick + 1) % layers.length;
  layers.forEach((el, i) => el.classList.toggle("on", i === placePick));
}

// Naturalist notes live only on the frame (see README); this page never publishes them.
function readNotes() { try { return JSON.parse(localStorage.getItem("notes")) || {}; } catch (e) { return {}; } }
async function importNotes() {
  if (!/; wv\)/.test(navigator.userAgent)) return;      // only the frame ever receives notes
  try {
    const r = await fetch("http://127.0.0.1:8771/notes.json");
    const notes = await r.json();
    if (Object.keys(notes).length) localStorage.setItem("notes", JSON.stringify(notes));
  } catch (e) { /* normal: nothing is being sent */ }
}
function notesCard() {
  const p = readNotes(), key = isoDay(new Date()).slice(5), keys = Object.keys(p).sort();
  if (!keys.length) return '<div class="panel pheno"><h2>Montana today</h2><p>Daily notes have not been loaded on this screen</p></div>';
  // A date without a note shows the most recent one and says which day it is from.
  const use = p[key] ? key : keys.filter(k => k < key).pop() || keys[keys.length - 1];
  return '<div class="panel pheno"><h2>Montana today' + (use === key ? "" : " <small>from " + esc(shortDate("2024-" + use)) + "</small>") + "</h2><p>" + esc(p[use]) + "</p></div>";
}

// Missoula's own snow outlook, in words.
function townSnow() {
  const w = DB.weather && DB.weather.places.find(p => p.id === "missoula");
  if (!w) return "Forecast has not loaded yet";
  const days = w.days.filter(d => d.date >= isoDay(new Date())), total = days.reduce((s, d) => s + (d.snow || 0), 0);
  const first = days.find(d => d.snow >= .1), maybe = days.find(d => /snow|flurr|wintry/i.test(d.text));
  const day = d => weekday(d.date, "long").replace("Today", "today");
  if (total >= .1) return "About " + inches(total) + " this week, starting " + day(first);
  if (maybe) return "Flurries possible " + day(maybe) + ", no buildup";
  return "No snow in the 7-day forecast";
}
function snowCard() {
  const s = DB.snow;
  if (!s) return '<div class="panel snowcard"><h2>Snow</h2><p>Snow data has not loaded yet</p></div>';
  const live = s.resorts.some(r => r.report), o = s.outlook, b = o.biggest, n = o.next;
  let list = s.resorts.slice();
  if (live) list = list.filter(r => r.report).sort((a, c) => (c.report.new24 || 0) - (a.report.new24 || 0) || a.miles - c.miles);
  const line = (k, v) => '<div class="fact"><span class="soft">' + k + "</span><span>" + esc(v) + "</span></div>";
  return '<button class="panel snowcard" data-go="snow"><h2>Snow in the next 7 days <span>All resorts ›</span></h2>' +
    line("Missoula", townSnow()) +
    line("Mountains nearby", n ? weekday(n.date, "long") + ", 1″ or more in " + n.areas + (n.areas === 1 ? " area" : " areas") : "No big days in the forecast") +
    line("Most snow", b ? b.name + ", about " + inches(b.s7) : "Nowhere gets more than an inch") +
    '<div class="hills num">' + list.slice(0, 4).map(r => "<div><span>" + esc(r.name) + "</span><b>" + inches(live ? r.report.new24 : r.forecast && r.forecast.s7) + '</b><span class="soft">' +
      (live ? "new, " + inches(r.report.base_depth) + " base" : (r.snotel ? inches(r.snotel.depth) + " deep now" : "")) + "</span></div>").join("") + "</div></button>";
}

function birdTeaser() {
  if (!DB.birds || !DB.birds.length) return '<div class="panel teaser"></div>';
  const b = DB.birds[currentIndex("birds")], ph = photosFor(b)[0];
  return '<button class="panel teaser" data-go="birds">' + (ph ? '<img alt="" src="' + esc(ph.url) + '">' : "") +
    '<div><span class="soft">Bird of the day</span><strong>' + esc(b.name) + "</strong><p>" + esc(b.marks[0]) + '</p><p class="soft">' + esc(birdOdds(b)) + "</p></div></button>";
}

function eventsCard() {
  if (!events) return "";
  const now = Date.now(), up = events.filter(e => (e.allDay ? fromDay(e.end).getTime() - 432e5 : new Date(e.end).getTime()) > now).slice(0, 3);
  return '<div class="panel"><h2>Coming up</h2><div class="eventlist">' + (up.map(e => '<div><span class="soft">' +
    (fromDay(e.start) - now < 6 * 864e5 ? weekday(e.start) : shortDate(e.start)) + (e.allDay ? "" : " " + timeOf(e.start).replace(":00", "")) + "</span><span>" + esc(e.title) + "</span></div>").join("") ||
    "<p>Nothing in the next two weeks</p>") + "</div></div>";
}

function renderHome() {
  $("home").innerHTML = '<div class="col">' + weatherCard() + skyCard() + snowCard() + '</div><div class="col">' + notesCard() + eventsCard() + birdTeaser() + "</div>" + tickerStrip();
  tickClock();
  const p = document.querySelector(".pheno p");          // long notes step down a little so the bird keeps its space
  for (let size = 20; size >= 17 && p.offsetHeight > 170; size--) p.style.fontSize = size + "px";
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
