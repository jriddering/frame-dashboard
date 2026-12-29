"use strict";
let placePick = 0;        // which place is showing, shared by the Home card and this tab
let wxPane = "";          // "talk" (forecast discussion) "alerts", "towns" or "addtown" when one shows in place of the charts; "town" for an added town's charts

// Charts and the hourly grid are one drawing, so every value lines up under its hour.
const COL = 46, HEAD = 48, ROW = 29;
const CHARTS = [
  { label: "Temperature", unit: "°", h: 112 }, { label: "Precipitation", unit: "%", h: 74 },
  { label: "Humidity", unit: "%", h: 82 }, { label: "Wind", unit: " mph", h: 92 }];
const amount = (v, places) => v == null ? "–" : v === 0 ? "0" : v < Math.pow(10, -places) / 2 ? "T" : v.toFixed(places).replace(/^0/, "");
const GRID = [
  ["Temp", h => deg(h.temp)], ["Humidity", h => h.rh == null ? "–" : h.rh + "%"], ["Wind from", h => h.dir || "–"],
  ["Wind", h => h.wind == null ? "–" : h.wind], ["Gust", h => h.gust == null ? "–" : h.gust],
  ["Chance", h => h.pop == null ? "–" : h.pop + "%"], ["Water, in", h => amount(h.wet, 2)], ["Snow, in", h => amount(h.snow, 1)]];

function meteogram(hours) {
  const w = hours.length * COL, bottom = HEAD + CHARTS.reduce((s, c) => s + c.h, 0), total = bottom + GRID.length * ROW;
  const x = i => i * COL + COL / 2;
  let s = "", ranges = [];
  hours.forEach((h, i) => { if (!h.day) s += '<rect x="' + i * COL + '" y="24" width="' + COL + '" height="' + (total - 24) + '" fill="#0f1613"/>'; });
  hours.forEach((h, i) => {
    const hr = Number(h.t.slice(11, 13));
    if (i === 0 || hr === 0) s += '<text class="dayname" x="' + (i * COL + 8) + '" y="18">' + weekday(h.t, "long") + "</text>";
    if (hr === 0 && i) s += '<path d="M' + i * COL + " 0V" + total + '" stroke="#f0b43c" stroke-opacity=".5"/>';
    s += '<text class="dim" x="' + x(i) + '" y="42">' + (hr % 12 || 12) + (hr < 12 ? "a" : "p") + "</text>";
  });
  // One line; a missing hour breaks it instead of being drawn as zero.
  const line = (key, y, color, dash) => {
    let d = "", pen = false;
    hours.forEach((h, i) => { if (h[key] == null) { pen = false; return; } d += (pen ? "L" : "M") + x(i) + " " + y(h[key]).toFixed(1); pen = true; });
    return '<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="3"' + (dash ? ' stroke-dasharray="6 6"' : "") + "/>";
  };
  const span = keys => { const v = hours.flatMap(h => keys.map(k => h[k])).filter(n => n != null); return v.length ? [Math.min(...v), Math.max(...v)] : [0, 1]; };
  let top = HEAD;
  CHARTS.forEach((c, n) => {
    const scale = (lo, hi) => v => top + c.h - 12 - (v - lo) / Math.max(1, hi - lo) * (c.h - 26);
    s += '<path d="M0 ' + top + "H" + w + '" stroke="#35463d"/>';
    let r;
    if (n === 0) {
      r = span(["temp"]);
      const y = scale(r[0], r[1]);
      if (r[0] < 32 && r[1] > 32) s += '<path d="M0 ' + y(32) + "H" + w + '" stroke="#a9dcee" stroke-opacity=".6" stroke-dasharray="3 5"/>';
      s += line("temp", y, "#f0b43c");
    } else if (n === 1) {
      r = span(["pop"]);
      hours.forEach((h, i) => { const b = (h.pop || 0) / 100 * (c.h - 14); if (b) s += '<rect x="' + (i * COL + 5) + '" y="' + (top + c.h - b) + '" width="' + (COL - 10) + '" height="' + b + '" rx="3" fill="#a9dcee" fill-opacity="' + (h.snow > 0 ? 1 : .6) + '"/>'; });
    } else if (n === 2) {
      r = span(["rh"]);
      s += line("rh", scale(0, 100), "#9bdc9b");
    } else {
      r = span(["wind", "gust"]);
      const y = scale(0, Math.max(15, r[1]));
      s += line("gust", y, "#ff9a76", true) + line("wind", y, "#f3eee1");
    }
    ranges.push(r[0] === r[1] ? r[0] + c.unit : r[0] + " to " + r[1] + c.unit);
    top += c.h;
  });
  GRID.forEach(([, f], n) => {
    const y = bottom + n * ROW;
    s += '<path d="M0 ' + y + "H" + w + '" stroke="#35463d"/>' + hours.map((h, i) => '<text x="' + x(i) + '" y="' + (y + 21) + '"' + (f(h) === "0" || f(h) === "0%" ? ' class="dim"' : "") + ">" + esc(f(h)) + "</text>").join("");
  });
  const labels = '<div style="height:' + HEAD + 'px"></div>' + CHARTS.map((c, n) => '<div style="height:' + c.h + 'px">' + c.label + "<small>" + (n === 3 ? "gusts dashed" : ranges[n]) + "</small></div>").join("") +
    GRID.map(g => '<div style="height:' + ROW + 'px">' + g[0] + "</div>").join("");
  return '<div class="mlabels">' + labels + '</div><div class="mscroll"><svg width="' + w + '" height="' + total + '">' + s + "</svg></div>";
}

const discussionText = d => d.sections.map(s => "<h2>" + esc(s.title) + "</h2>" +
  s.rows.map(([kind, text]) => kind === "li" ? '<p class="point">' + esc(text) + "</p>" : kind === "h" ? "<h3>" + esc(text) + "</h3>" : "<p>" + esc(text) + "</p>").join("")).join("");
const issuedAt = iso => weekday(isoDay(new Date(iso)), "long").replace("Today", "today") + " at " + timeOf(iso);

function discussionPanel(d) {
  if (!d) return '<div class="panel talk"><p>The forecast discussion has not loaded yet</p></div>';
  const old = hoursOld(d.issued) > 24;
  return '<div class="panel talk"><div><h1>Forecast discussion</h1><p class="' + (old ? "alert" : "soft") + '">National Weather Service Missoula, ' +
    esc(issuedAt(d.issued)) + "</p>" + discussionText(d) + "</div></div>";
}

function renderWeather() {
  const el = $("weather"), w = DB.weather;
  if (!w) { el.innerHTML = '<div class="panel">Weather has not loaded yet</div>'; return; }
  const old = el.querySelector(".mscroll"), left = old ? old.scrollLeft : 0, was = el.querySelector(".talk"), top = was ? was.scrollTop : 0;
  const added = wxPane === "town" && towns.live[towns.pick], here = readTowns().find(t => t.id === towns.pick);
  if (wxPane === "town" && !here) wxPane = "towns";
  const p = added || w.places[placePick], n = p.now, warned = nws.current(), made = p.updated || w.generated;
  // Drop hours that have passed since the data was made.
  const hours = p.hours.filter(h => new Date(h.t).getTime() + 36e5 > Date.now());
  const wind = n.wind == null ? "" : n.wind < 3 ? "Calm" : "Wind " + (n.dir ? n.dir + " " : "") + n.wind + (n.gust > n.wind ? " to " + n.gust : "") + " mph";
  const stale = hoursOld(made) > 3;
  el.innerHTML = '<div class="wxhead">' + w.places.map((q, i) => '<button data-place="' + i + '"' + (i === placePick && !wxPane ? " aria-current" : "") + ">" + esc(q.name) + "</button>").join("") +
    '<button data-pane="towns"' + (townPane() ? " aria-current" : "") + ">Towns</button>" +
    '<button data-pane="talk"' + (wxPane === "talk" ? " aria-current" : "") + ">Discussion</button>" +
    (warned.length || wxPane === "alerts" ? '<button data-pane="alerts" class="' + (warned.length ? warned[0].level : "") + '"' + (wxPane === "alerts" ? " aria-current" : "") + ">Alerts" + (warned.length > 1 ? " (" + warned.length + ")" : "") + "</button>" : "") +
    (wxPane === "town" && !added ? "" : '<div class="wxnow"><div style="text-align:right">' + (added ? '<span class="townname">' + esc(p.name) + "</span>" : esc(n.text)) +
    '<div class="' + (stale ? "alert" : "soft") + '">' + (stale ? "Last updated " + esc(weekday(isoDay(new Date(made))).replace("Today", "today") + " " + timeOf(made))
      : added ? esc(n.text) : n.observed ? "At the airport, " + timeOf(n.time) : "Forecast for this hour") + "</div></div>" +
    wxIcon(n.text, n.isDay) + '<b class="num">' + deg(n.temp) + "</b><div>" + esc(wind) + '<div class="soft">' + (n.rh == null ? "" : "Humidity " + n.rh + "%") + "</div></div></div>") + "</div>" +
    (wxPane === "alerts" ? alertsPanel() : wxPane === "talk" ? discussionPanel(w.discussion) : wxPane === "towns" ? townsPanel() : wxPane === "addtown" ? addTownPanel() :
      wxPane === "town" && !added ? '<div class="panel">' + (towns.tried[towns.pick] === "failed" ? "Could not get a forecast for " : "Loading the forecast for ") + esc(here.name) + "</div>" : '<div class="panel meteo">' + (hours.length ? meteogram(hours) : "The hourly forecast is out of date") + "</div>");
  const sc = el.querySelector(".mscroll");
  if (sc) sc.scrollLeft = left;
  if (el.querySelector(".talk")) el.querySelector(".talk").scrollTop = top;
}
