"use strict";
const MONTHS_BACK = 1, MONTHS_AHEAD = 6;      // how far the data goes; scripts/cal.py has the same numbers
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

// Google's calendar address leaves out event colors, so they are matched by title. The list lives only on the frame (see README).
function readColors() { try { return JSON.parse(localStorage.getItem("eventColors")) || []; } catch (e) { return []; } }
function hue(e) {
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
const dot = e => readColors().length ? '<em style="background:' + (hue(e) || "var(--lilac)") + '"></em>' : "";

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
