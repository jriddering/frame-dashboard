"use strict";
let events = null;        // decrypted calendar events, or null when the calendar is off or locked

function tickClock() {
  const d = new Date(), el = $("clock");
  if (!el) return;
  el.innerHTML = (d.getHours() % 12 || 12) + ":" + pad(d.getMinutes()) + "<small>" + (d.getHours() < 12 ? "AM" : "PM") + "</small>";
  $("date").textContent = d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
}

// One column for each day, on Home and on the Weather page.
function dayCells(days, count) {
  const today = isoDay(new Date());
  return days.filter(d => d.date >= today).slice(0, count).map(d => d.hi == null && d.date === today
    // Once the day's high has passed, only tonight's low is left to show.
    ? "<div><span>Tonight</span>" + wxIcon(d.text, false) + '<span class="num"><span class="soft">Low</span> <b>' + deg(d.lo) + '</b></span><span class="soft num">' + (d.pop >= 15 ? d.pop + "%" : "&nbsp;") + "</span></div>"
    : "<div><span>" + weekday(d.date) + "</span>" + wxIcon(d.text, true) +
        '<span class="num"><b>' + deg(d.hi) + '</b> <span class="soft">' + deg(d.lo) + '</span></span><span class="soft num">' +
        (d.pop >= 15 ? d.pop + "%" : "&nbsp;") + "</span></div>").join("");
}

// The clock stays put while the weather beside it fades between places.
function weatherCard() {
  const w = DB.weather;
  const layer = (p, i) => {
    const n = p.now;
    const wind = n.wind == null ? "" : n.wind < 3 ? ", calm" : ", wind " + n.wind + (n.gust > n.wind ? " to " + n.gust : "") + " mph";
    const old = hoursOld(p.updated || w.generated) > 3;
    const note = old ? "Last updated " + weekday(isoDay(new Date(p.updated || w.generated))).replace("Today", "today") + " " + timeOf(p.updated || w.generated)
      : n.observed ? "Measured at the airport, " + timeOf(n.time) : "Forecast for this hour";
    return '<div class="place' + (i === placePick ? " on" : "") + '"><div class="temp num"><span>' + esc(p.name) + "</span>" + wxIcon(n.text, n.isDay) + deg(n.temp) +
      '</div><div class="cond"><div class="say">' + esc(n.text + wind) + '</div><div class="' + (old ? "alert" : "soft") + '">' + esc(note) + '</div></div><div class="days">' +
      dayCells(p.days, 5) + "</div></div>";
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
    const get = async name => (await fetch("http://127.0.0.1:8771/" + name + ".json")).json();
    const notes = await get("notes");
    if (Object.keys(notes).length) localStorage.setItem("notes", JSON.stringify(notes));
    localStorage.setItem("eventColors", JSON.stringify(await get("colors")));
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
  if (total >= .1) return "About " + inches(total) + ", starting " + day(first);
  if (maybe) return "Flurries " + day(maybe) + ", no buildup";
  return "None in the forecast";
}
// A short summary. Resorts and mountain areas are on the Snow page.
function snowCard() {
  const s = DB.snow;
  if (!s) return '<div class="panel snowcard"><h2>Snow</h2><p>Snow data has not loaded yet</p></div>';
  const b = s.outlook.biggest, n = s.outlook.next;
  const line = (k, v) => '<div class="fact"><span class="soft">' + k + "</span><span>" + esc(v) + "</span></div>";
  return '<button class="panel snowcard" data-go="snow"><h2>Snow in the next 7 days <span>Resorts ›</span></h2>' +
    line("Missoula", townSnow()) +
    line("Nearby", n ? weekday(n.date, "long") + ", 1″ or more in " + n.areas + (n.areas === 1 ? " area" : " areas") : "No big days in the forecast") +
    line("Most", b ? inches(b.s7) + ", " + b.name : "Nowhere gets more than an inch") + "</button>";
}

function birdTeaser() {
  if (!DB.birds || !DB.birds.length) return '<div class="panel teaser"></div>';
  const b = DB.birds[currentIndex("birds")], ph = photosFor(b)[0];
  return '<button class="panel teaser" data-go="birds">' + (ph ? '<img alt="" src="' + esc(ph.url) + '">' : "") +
    '<div><span class="soft">Bird of the day</span><strong>' + esc(b.name) + "</strong><p>" + esc(b.marks[0]) + '</p><p class="soft">' + esc(birdOdds(b)) + "</p></div></button>";
}

// Calendar rows, soonest first. Birthdays on the same day share one row.
const BIRTHDAY = /\b(birthday|b-?day)\b/i;
function agenda() {
  const now = Date.now(), day0 = isoDay(new Date()), until = new Date(), rows = [], shared = {};
  until.setDate(until.getDate() + 14);
  events.forEach(e => {
    if ((e.allDay ? fromDay(e.end).getTime() - 432e5 : new Date(e.end).getTime()) <= now) return;
    const first = e.start.slice(0, 10);
    if (first > isoDay(until)) return;
    const day = first < day0 ? day0 : first;      // something already under way counts as today
    if (BIRTHDAY.test(e.title)) {
      const name = e.title.replace(/\bhappy\b/i, "").replace(/(['’]s)?\s*\b(birthday|b-?day)\b/i, "").replace(/^[\s:!,-]+|[\s:!,-]+$/g, "") || e.title;
      if (!shared[day]) rows.push(shared[day] = { day, names: [], when: "" });
      if (!shared[day].names.some(x => x.toLowerCase() === name.toLowerCase())) shared[day].names.push(name);
      return;
    }
    const last = lastDay(e);
    rows.push({ day, title: e.title, color: e.color, when: e.allDay || first < day0 ? (last > day ? "to " + shortDate(last) : "") : timeOf(e.start).replace(":00", "") });
  });
  rows.forEach(r => { if (r.names) r.title = r.names.length === 1 && BIRTHDAY.test(r.names[0]) ? r.names[0] : (r.names.length > 1 ? "Birthdays: " : "Birthday: ") + r.names.join(", "); });
  return rows.sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : 0);
}
// The date shows once for each day.
const eventRows = rows => rows.map((r, i) => '<div class="event' + (i && rows[i - 1].day === r.day ? " same" : "") + '"><span class="soft">' +
  (i && rows[i - 1].day === r.day ? "" : weekday(r.day) + ", " + shortDate(r.day)) + "</span><span>" + dot(r) + esc(r.title) + '</span><span class="soft">' + esc(r.when) + "</span></div>").join("");

const HOME_EVENTS = 5, EVENTS_BY_ALERT = 3;      // an alert takes the room of two rows
function eventsCard() {
  if (!events) return '<div class="panel events"><h2>Coming up</h2><p class="soft">The calendar is not connected on this screen</p></div>';
  const rows = agenda();
  return '<button class="panel events" data-go="calendar"><h2>Coming up <span>Full month ›</span></h2>' +
    (eventRows(rows.slice(0, nws.current().length ? EVENTS_BY_ALERT : HOME_EVENTS)) || "<p>Nothing in the next two weeks</p>") + "</button>";
}
function renderHome() {
  $("home").innerHTML = '<div class="col">' + weatherCard() + alertBanner() + skyCard() + eventsCard() + '</div><div class="col">' + healthNote() + notesCard() + snowCard() + birdTeaser() + "</div>" + tickerStrip();
  tickClock();
  document.querySelectorAll("#home .cond").forEach(el => el.classList.toggle("tight", el.offsetHeight > 56));      // three lines would cross the forecast row
  const p = document.querySelector(".pheno p");          // long notes step down a little so the bird keeps its space
  for (let size = 20; size >= 17 && p.offsetHeight > 170; size--) p.style.fontSize = size + "px";
}

// The fallback for loadCalendar in calendar.js. The calendar file is encrypted. The key is given to the frame once, in the address after "#k=",
// and kept only in this browser. The part after "#" is never sent to the web server.
async function unlockCalendar() {
  const m = location.hash.match(/k=([\w-]+)/);
  if (m) { localStorage.setItem("calendarKey", m[1]); history.replaceState(null, "", location.pathname + location.search); }
  const c = DB.calendar, k = localStorage.getItem("calendarKey");
  if (liveEvents) { events = liveEvents; return; }
  if (!c || c.status !== "encrypted" || !k) return;
  const bytes = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), x => x.charCodeAt(0));
  try {
    const key = await crypto.subtle.importKey("raw", bytes(k), "AES-GCM", false, ["decrypt"]);
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(c.iv) }, key, bytes(c.data));
    events = liveEvents || JSON.parse(new TextDecoder().decode(plain));
  } catch (e) { console.warn("Calendar could not be unlocked"); }
}
