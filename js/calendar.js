"use strict";
const MONTHS_BACK = 1, MONTHS_AHEAD = 6;      // how far the data goes; scripts/cal.py has the same numbers
const CAL_API = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
const CAL_MS = 2 * 60 * 1000;                 // how often to ask Google for changes
// Google's own event colors, by its number for each
const EVENT_COLORS = { 1: "#7986cb", 2: "#33b679", 3: "#8e24aa", 4: "#e67c73", 5: "#f6bf26", 6: "#f4511e", 7: "#039be5", 8: "#616161", 9: "#3f51b5", 10: "#0b8043", 11: "#d50000" };
let liveEvents = null;                        // straight from Google; the encrypted file is the fallback
let monthStep = 0, dayPick = null;            // months from this one, and the open day

const clock = d => timeOf(d).replace(":00", "");
const addDays = (s, n) => { const d = fromDay(s); d.setDate(d.getDate() + n); return isoDay(d); };
// An event's last day. All-day events, and ones ending at midnight, stop the day before their end.
function lastDay(e) {
  const a = e.start.slice(0, 10), b = e.end.slice(0, 10);
  return b > a && (e.allDay || e.end.slice(11, 16) === "00:00") ? addDays(b, -1) : b;
}
const onDay = day => (events || []).filter(e => e.start.slice(0, 10) <= day && lastDay(e) >= day)
  .sort((a, b) => (isBar(b) - isBar(a)) || (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
const isBar = e => e.allDay || lastDay(e) > e.start.slice(0, 10);      // drawn as a filled bar, as Google does

// Events straight from Google carry their color. The fallback file has none, so those are matched by title from a list kept on the frame (see README).
function readColors() { try { return JSON.parse(localStorage.getItem("eventColors")) || []; } catch (e) { return []; } }
function hue(e) {
  if (e.color) return e.color;
  const rule = readColors().find(r => e.title.toLowerCase().includes(r.match.toLowerCase()));
  return rule && /^#[0-9a-f]{6}$/i.test(rule.color) ? rule.color : "";
}
// Dark or light text, whichever reads better on the color.
function barStyle(e) {
  const c = hue(e);
  if (!c) return "";
  const [r, g, b] = [1, 3, 5].map(i => Math.pow(parseInt(c.slice(i, i + 2), 16) / 255, 2.2));
  return ' style="background:' + c + ";color:" + (.2126 * r + .7152 * g + .0722 * b > .18 ? "#0f1613" : "#fff") + '"';
}
const dot = e => liveEvents || readColors().length ? '<em style="background:' + (hue(e) || "var(--lilac)") + '"></em>' : "";

function dayCell(day, month, room) {
  const list = onDay(day), shown = list.length > room ? list.slice(0, room - 1) : list, t = isoDay(new Date());
  return '<button class="day' + (day.slice(0, 7) === month ? "" : " other") + (day === t ? " today" : "") + '" data-day="' + day + '" aria-label="' +
    esc(fromDay(day).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }) + ", " + list.length + (list.length === 1 ? " entry" : " entries")) + '"><b class="num">' + Number(day.slice(8)) + "</b>" +
    shown.map(e => '<span class="' + (isBar(e) ? "bar" : "timed") + '"' + (isBar(e) ? barStyle(e) : "") + ">" + (isBar(e) ? "" : dot(e) + "<i>" + clock(e.start).replace(" ", "").replace("M", "").toLowerCase() + "</i> ") + esc(e.title) + "</span>").join("") +
    (shown.length < list.length ? '<span class="more">+' + (list.length - shown.length) + " more</span>" : "") + "</button>";
}

function dayPanel(day) {
  const list = onDay(day), when = e => {
    const a = e.start.slice(0, 10), b = lastDay(e);
    if (e.allDay) return a === b ? "All day" : shortDate(a) + " to " + shortDate(b);
    if (a !== b) return shortDate(a) + ", " + clock(e.start) + " to " + shortDate(b) + ", " + clock(e.end);
    return e.start === e.end ? clock(e.start) : clock(e.start) + " to " + clock(e.end);
  };
  return '<button class="shade" data-day="" aria-label="Close"></button><div class="daybox" role="dialog"><header><button data-day="' + addDays(day, -1) + '" aria-label="Previous day">‹</button><h1>' +
    esc(fromDay(day).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })) + '</h1><button data-day="' + addDays(day, 1) + '" aria-label="Next day">›</button></header><div class="entries">' +
    (list.map(e => '<div><span class="soft">' + esc(when(e)) + "</span><p>" + dot(e) + esc(e.title) + (e.place ? '<small class="soft">' + esc(e.place) + "</small>" : "") + "</p></div>").join("") || '<p class="none soft">Nothing on this day</p>') +
    '</div><button class="close" data-day="">Close</button></div>';
}

function renderCalendar() {
  const el = $("calendar");
  if (!events) { el.innerHTML = '<div class="panel">The calendar is not connected on this screen</div>'; return; }
  const now = new Date(), first = new Date(now.getFullYear(), now.getMonth() + monthStep, 1, 12), month = isoDay(first).slice(0, 7);
  const lead = first.getDay(), weeks = Math.ceil((lead + new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()) / 7);
  const start = addDays(isoDay(first), -lead), room = weeks > 5 ? 3 : 4, cells = [];
  for (let i = 0; i < weeks * 7; i++) cells.push(dayCell(addDays(start, i), month, room));
  el.innerHTML = '<header class="monthbar"><h1>' + first.toLocaleDateString("en-US", { month: "long", year: "numeric" }) + "</h1>" +
    (monthStep ? '<button data-month="0">Today</button>' : "") +
    '<button data-month="-1" aria-label="Previous month"' + (monthStep <= -MONTHS_BACK ? " disabled" : "") + '>‹</button><button data-month="1" aria-label="Next month"' + (monthStep >= MONTHS_AHEAD ? " disabled" : "") + ">›</button></header>" +
    '<div class="weekdays soft">' + ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(d => "<span>" + d + "</span>").join("") + '</div><div class="month" style="grid-template-rows:repeat(' + weeks + ',1fr)">' + cells.join("") + "</div>" +
    (dayPick ? dayPanel(dayPick) : "");
}

// Makes the same rows as scripts/cal.py, plus the color.
function eventRow(x) {
  const row = { title: x.summary || "Busy", start: x.start.dateTime || x.start.date, end: x.end.dateTime || x.end.date, allDay: !x.start.dateTime };
  if (x.location) row.place = x.location;
  if (EVENT_COLORS[x.colorId]) row.color = EVENT_COLORS[x.colorId];
  return row;
}
async function loadCalendar() {
  if (loadCalendar.busy || !readGoogleKey()) return;
  loadCalendar.busy = true;
  try {
    await googleToken();
    if (/calendar/.test(googlePass.scope)) {
      const now = new Date(), month = n => new Date(now.getFullYear(), now.getMonth() + n, 1).toISOString();
      const items = await googlePages(CAL_API + "?" + new URLSearchParams({ singleEvents: true, orderBy: "startTime", maxResults: 2500, timeZone: "America/Denver", timeMin: month(-MONTHS_BACK), timeMax: month(MONTHS_AHEAD + 1),
        fields: "nextPageToken,items(summary,location,start,end,status,colorId,eventType)" }));
      const key = e => e.start.slice(0, 10) + (e.allDay ? 0 : 1) + e.start;
      const rows = items.filter(x => x.status !== "cancelled" && x.eventType !== "workingLocation" && x.start && x.end).map(eventRow)
        .sort((a, b) => key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : a.title < b.title ? -1 : a.title > b.title ? 1 : 0);
      const changed = JSON.stringify(rows) !== JSON.stringify(liveEvents);
      events = liveEvents = rows;
      health.note("calendar", true);
      if (changed && (tab === "home" || tab === "calendar")) RENDER[tab]();
    }
  } catch (e) { console.warn("Could not load the calendar from Google", e.message); health.note("calendar", false, e.message); }      // keep the last copy
  loadCalendar.busy = false;
}
