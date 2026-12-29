"use strict";
const OUTLOOK = "outlook";
const NOT_OPENING = ["Maverick"];     // same as the scraper's report page; update each season
let resortPick = null;    // null = 5-day chart, OUTLOOK = snow forecast by area, otherwise a resort name
let resortTab = "conditions";
let areaPick = null, officePick = null;      // a mountain area, and the forecast office whose full discussion is open

function mayBeOld(r) {
  const day = DB.snow.reports.date;
  return !!r.report && (!!r.report.stale || (!!day && (Date.now() - fromDay(day)) / 864e5 > 2));
}
const OLD = '<span class="old">may be old</span>';

function snowList() {
  const item = (key, name, sub, val) => '<button data-resort="' + esc(key) + '"' + (key === (resortPick || "") ? " aria-current" : "") + "><span>" + esc(name) +
    "<small>" + sub + '</small></span><span class="val num">' + val + "</span></button>";
  return item("", "5-day new snow", "All resorts", "") + item(OUTLOOK, "Where it’s going to snow", "Forecast by mountain area", "") + DB.snow.resorts.map(r => {
    const f = r.forecast, p = r.report;
    const sub = r.miles + " miles" + (p && p.new24 != null ? ", " + reported(p.new24) + " new" : "") + (mayBeOld(r) ? ", " + OLD : "");
    return item(r.name, r.name, sub, f ? inches(f.s7) + "<small>next 7 days</small>" : "");
  }).join("");
}

// Same order as the scraper's report page: today first. The colors are the user's pick, purple to ice, spaced so that
// neighboring days are easy to tell apart: purple, indigo, deep blue, sky blue, ice.
// Colors and reports are stored oldest first, so the chart reads them backward.
const DAY_INK = ["#101a16", "#101a16", "#fff", "#fff", "#101a16"], CHART_PX = 384;

function snowChart() {
  const days = DB.snow.reports.days || [];
  if (!days.length) return "<h1>5-day new snow</h1><p>Resort reports have not loaded yet</p>";
  const rows = DB.snow.resorts.map(r => {
    const v = r.recent || [];
    return { r, v, total: v.reduce((sum, x) => sum + (x || 0), 0), last: v[v.length - 1] || 0, any: v.some(x => x != null) };
  });
  const snowy = rows.filter(x => x.total > 0).sort((a, b) => b.last - a.last || b.total - a.total), dry = rows.filter(x => !x.total);
  const max = Math.max(10, ...snowy.map(x => x.total));
  const row = (x, bar, end) => '<button data-resort="' + esc(x.r.name) + '"><span>' + esc(x.r.name) + '</span><span class="stack">' + bar + '</span><b>' + end + "</b></button>";
  const seg = (v, i) => {
    const px = (v || 0) / max * CHART_PX, label = String(+v.toFixed(1));
    return '<i class="d' + i + '" style="width:' + px.toFixed(1) + "px;color:" + DAY_INK[i] + '">' + (px >= label.length * 9 + 5 ? label : "") + "</i>";
  };
  return '<div class="charthead"><h1>5-day new snow</h1><div class="key">' + days.map((d, i) => '<span><i class="d' + i + '"></i>' + esc(weekday(d)) + "</span>").reverse().join("") + "</div></div>" +
    '<div class="snowrows num">' + snowy.map(x => row(x, x.v.map((v, i) => v ? seg(v, i) : "").reverse().join(""), +x.total.toFixed(1) + "″")).join("") +
    dry.map(x => row(x, '<span class="soft">' + (x.any ? "No new snow" : NOT_OPENING.includes(x.r.name) ? "Not opening this season" : "No reports") + "</span>", x.any ? "0″" : "–")).join("") + "</div>";
}

function bars(days) {
  const max = Math.max(4, ...days.map(d => d.snow || 0));
  return '<div class="bars num">' + days.map(d => "<div>" + inches(d.snow) + '<i style="height:' + Math.round((d.snow || 0) / max * 90) + 'px"></i>' +
    weekday(d.date) + (d.hi != null ? '<br><span class="soft">' + deg(d.hi) + " " + deg(d.lo) + "</span>" : "") + "</div>").join("") + "</div>";
}

const fact = (label, val) => "<div><b class='num'>" + val + "</b><span>" + esc(label) + "</span></div>";

const back = (attr, label) => '<button class="back" ' + attr + ">‹ " + esc(label) + "</button>";

function outlookDetail() {
  if (officePick) return officeDetail();
  if (areaPick) return areaDetail();
  const o = DB.snow.outlook;
  const table = list => '<div class="arearows num"><div class="soft"><span></span><span>Next 3 days</span><span>Next 7 days</span><span></span></div>' + list.map(a =>
    '<button data-area="' + esc(a.name) + '"><span>' + esc(a.name) + "</span><span>" + inches(a.s3) + "</span><span>" + inches(a.s7) + '</span><span class="soft">›</span></button>').join("") + "</div>";
  return "<h1>" + esc(o.headline) + "</h1><h2>Near Missoula</h2>" + table(o.areas.filter(a => a.near)) +
    "<h2>Farther out</h2>" + table(o.areas.filter(a => !a.near)) +
    '<p class="soft" style="margin-top:14px;font-size:17px">Typical mountain snowfall in each area, from National Weather Service forecasts via Snowline.</p>';
}

// Forecasters' key points, warnings, avalanche danger, daily snow and every place in one mountain area.
function areaDetail() {
  const o = DB.snow.outlook.areas.find(a => a.name === areaPick), all = DB.areas, a = all && all.areas[areaPick];
  let h = back('data-area=""', "All areas") + "<h1>" + esc(areaPick) + "</h1>";
  if (!a) return h + '<p class="line">Details for this area have not loaded yet</p>';
  h += a.alerts.filter(w => new Date(w.ends) > Date.now()).map(w => '<p class="alert line">' + esc(w.event) + " until " + esc(issuedAt(w.ends)) + ", " + esc(w.where) + "</p>").join("");
  a.offices.forEach(id => {
    const f = all.offices[id];
    if (!f || !(f.bullets.length || f.sections.length)) return;
    h += '<div class="says office"><h2>' + esc(f.office) + " forecasters" + (f.issued ? ", " + esc(issuedAt(f.issued)) : "") + "</h2>" + f.bullets.map(b => '<p class="point">' + esc(b) + "</p>").join("") +
      (f.sections.length ? '<button class="more" data-office="' + esc(id) + '">Full ' + esc(f.office) + " discussion ›</button>" : "") + "</div>";
  });
  if (o && o.days.length) h += "<h2>Typical mountain snow by day</h2>" + bars(o.days);
  if (a.avalanche.length) h += "<h2>Backcountry avalanche danger</h2>" + a.avalanche.map(z => '<p class="line"><span class="level l' + Number(z.level) + '">' + esc(z.danger) + "</span> " + esc(z.zone) + "</p>").join("");
  const group = (kind, title, note) => {
    const list = a.places.filter(p => p.kind === kind);
    return !list.length ? "" : "<h2>" + title + '</h2><table class="rows places num"><tr><th>' + note + "</th><th>Depth</th><th>3 days</th><th>7 days</th>" + (kind === "peak" ? "" : "<th>Season</th>") + "</tr>" + list.map(p =>
      "<tr><td>" + esc(p.name) + (p.elev ? " <small>" + feet(p.elev) + "</small>" : "") + "</td><td>" + (p.ground == null ? "–" : (p.about ? "~" : "") + inches(p.ground)) + "</td><td>" + inches(p.s3) + "</td><td>" + inches(p.s7) + "</td>" +
      (kind === "peak" ? "" : "<td>" + known(p.season, "%") + "</td>") + "</tr>").join("") + "</table>";
  };
  return h + group("peak", "Passes and ski areas", "~ is modeled depth") + group("snotel", "SNOTEL sites", "Season is snow water vs. median") + group("town", "Towns", "Season is snowfall vs. normal");
}

function officeDetail() {
  const f = DB.areas && DB.areas.offices[officePick];
  return '<div class="fulltalk">' + back('data-office=""', areaPick || "Area") + "<h1>" + esc(f ? f.office : "") + " forecast discussion</h1>" +
    (f && f.sections.length ? '<p class="soft">National Weather Service, ' + esc(issuedAt(f.issued)) + "</p>" + discussionText(f) : "<p>The discussion has not loaded yet</p>") + "</div>";
}

const facts = list => '<div class="facts three">' + list.map(x => fact(x[0], x[1])).join("") + "</div>";
const lines = list => list.filter(x => x[1]).map(x => '<p class="line"><span class="soft">' + x[0] + ":</span> " + esc(x[1]) + "</p>").join("");
const reported = n => n == null ? "–" : +n.toFixed(1) + "″";      // reported amounts, not rounded to whole inches
const feet = n => n == null ? "–" : n.toLocaleString("en-US") + " ft";
const known = (n, unit) => n == null ? "–" : n + unit;
const tenths = n => n == null ? "–" : n.toFixed(1) + "″";

function conditionsTab(r) {
  const p = r.report;
  if (!p) return '<p class="line">' + (NOT_OPENING.includes(r.name) ? "Not opening this season" : DB.snow.reports.status === "off" ? "Resort reports are not connected yet" : "No report available") + "</p>";
  return facts([["Overnight", reported(p.snow_overnight)], ["24 hours", reported(p.new24)], ["48 hours", reported(p.new48)],
    ["Base", reported(p.base_depth)], ["Summit", reported(p.summit_depth)], ["Status", esc(p.status || "–")]]) +
    lines([["Lifts open", p.lifts_open], ["Runs open", p.runs_open], ["Surface", p.conditions_surface]]) +
    (p.comments ? '<p class="says">' + esc(p.comments) + "</p>" : "");
}

function snowType(inchesNew, water) {     // the scraper's labels, from inches of snow per inch of water
  if (!(inchesNew > 0) || !(water > 0)) return "–";
  const x = inchesNew / water;
  return x > 20 ? "Blower" : x > 15 ? "Light powder" : x > 10 ? "Powder" : x > 7 ? "Heavy powder" : "Wet snow";
}

// Snow water from October through June: this season over last season and the median.
function seasonChart(t) {
  const all = DB.season, d = all && all.stations[t.triplet];
  if (!d) return "";
  const W = 644, H = 278, L = 44, R = 10, T = 12, B = 30, DAYS = 272;
  const top = Math.max(5, ...[d.now, d.last, d.median].flat().filter(v => v != null), d.end[1]);
  const step = [2, 5, 10, 20].find(s => top / s <= 5) || 40, max = Math.ceil(top / step) * step;
  const X = n => L + n / DAYS * (W - L - R), Y = v => H - B - v / max * (H - B - T);
  const path = (cls, pts) => '<path class="' + cls + '" d="' + pts.map((p, i) => (i ? "L" : "M") + X(p[0]).toFixed(1) + " " + Y(p[1]).toFixed(1)).join("") + '"/>';
  const points = list => list.map((v, i) => [i * all.step, v]).filter(p => p[1] != null);
  let s = "";
  for (let v = 0; v <= max; v += step) s += '<path class="grid" d="M' + L + " " + Y(v) + "H" + (W - R) + '"/><text x="' + (L - 8) + '" y="' + (Y(v) + 6) + '" text-anchor="end">' + v + "″</text>";
  [["Oct", 0], ["Dec", 61], ["Feb", 123], ["Apr", 182], ["Jun", 243]].forEach(m => { s += '<text x="' + X(m[1]) + '" y="' + (H - 6) + '">' + m[0] + "</text>"; });
  s += path("median", points(d.median)) + path("before", points(d.last)) + path("now", points(d.now).filter(p => p[0] < d.end[0]).concat([d.end])) +
    '<circle class="end" cx="' + X(d.end[0]) + '" cy="' + Y(d.end[1]) + '" r="6"/>';
  return '<div class="charthead seasonhead"><h2>Snow water this season</h2><div class="key"><span><i class="now"></i>This season</span><span><i class="before"></i>Last season</span><span><i class="median"></i>Median</span></div></div>' +
    '<svg class="season num" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Snow water this season, last season and median">' + s + "</svg>";
}

function snotelTab(r) {
  const t = r.report && r.report.station, s = r.snotel;
  if (t) {
    const seen = /^(\d{4}-\d\d-\d\d)(?: (\d\d):(\d\d))?/.exec(t.observed || "");
    const at = seen ? shortDate(seen[1]) + (seen[2] ? ", " + (+seen[2] % 12 || 12) + ":" + seen[3] + (+seen[2] < 12 ? " AM" : " PM") : "") : "";
    return '<h2>' + esc(t.name) + (t.elev ? ", " + feet(t.elev) : "") + "</h2>" + (at ? '<p class="soft line">Observed ' + esc(at) + "</p>" : "") +
      facts([["24-hour snow", reported(t.new)], ["Total depth", reported(t.depth)], ["Snow water", tenths(t.swe)],
        ["Snow type", snowType(t.new, t.sweNew)], ["Temperature", t.temp == null ? "–" : deg(t.temp)], ["Water vs. median", esc(t.median || "–")]]) + seasonChart(t);
  }
  if (s) return "<h2>" + esc(s.name) + ", " + Math.round(s.away) + " miles away</h2>" + facts([["Total depth", inches(s.depth)], ["Snow water", tenths(s.swe)],
    ["Water vs. median", s.swe != null && s.sweMed ? Math.round(s.swe / s.sweMed * 100) + "%" : "–"]]);
  return '<p class="line">No SNOTEL station nearby</p>';
}

function forecastTab(r) {
  const n = r.report && r.report.next48, f = r.forecast, a = r.avalanche;
  let h = "";
  if (n) {
    const wind = n.windMax == null ? known(n.windMin, " mph") : (n.windMin != null && n.windMin !== n.windMax ? n.windMin + "–" : "") + n.windMax + " mph";
    h += "<h2>Next 48 hours, as of the morning report</h2>" + facts([["Snow", reported(n.snow) + (n.water > 0 ? " <small>" + n.water + "″ water</small>" : "")],
      ["High / low", (n.hi == null ? "–" : deg(n.hi)) + " / " + (n.lo == null ? "–" : deg(n.lo))], ["Chance of precipitation", known(n.chance, "%")],
      ["Snow level", feet(n.level)], ["Wind", wind], ["Gusts", known(n.gust, " mph")]]) + lines([["Forecast", n.words]]);
  }
  if (f) h += "<h2>Next 7 days at " + esc(f.point) + (f.elev ? ", " + feet(f.elev) : "") + "</h2>" + bars(f.days);
  if (a) h += '<h2>Backcountry avalanche danger</h2><p><span class="level l' + Number(a.level) + '">' + esc(a.danger) + "</span> " + esc(a.zone) + "</p>";
  return h || '<p class="line">No U.S. forecast for this resort</p>';
}

const RESORT_TABS = { conditions: ["Conditions", conditionsTab], snotel: ["SNOTEL", snotelTab], forecast: ["Forecast", forecastTab] };

function resortDetail(r) {
  const p = r.report, day = p && /^\d{4}-\d\d-\d\d/.exec(p.last_updated || "");
  return "<h1>" + esc(r.name) + '</h1><div class="soft">' + r.miles + " driving miles from Missoula" + (day ? ". Reported " + esc(shortDate(day[0])) : "") + (mayBeOld(r) ? ", " + OLD : "") + "</div>" +
    '<div class="tabs">' + Object.keys(RESORT_TABS).map(k => '<button data-resort-tab="' + k + '"' + (k === resortTab ? " aria-current" : "") + ">" + RESORT_TABS[k][0] + "</button>").join("") + "</div>" +
    RESORT_TABS[resortTab][1](r);
}

let snowShown = "", snowView = "";
function renderSnow() {
  const el = $("snow");
  if (!DB.snow) { el.innerHTML = '<div class="panel">Snow data has not loaded yet</div>'; snowShown = ""; return; }
  const r = DB.snow.resorts.find(x => x.name === resortPick);
  // Nothing new to show: leave the page alone, so scrolling and the season chart are not reset.
  const view = [resortPick, resortTab, areaPick, officePick].join("|"), what = [view, DB.snow.generated, DB.areas && DB.areas.generated, DB.season && DB.season.generated, isoDay(new Date())].join("|");
  if (el.firstChild && what === snowShown) return;
  snowShown = what;
  const old = el.querySelector(".list"), top = old ? old.scrollTop : 0, was = el.querySelector(".detail"), down = was && view === snowView ? was.scrollTop : 0;
  snowView = view;
  el.innerHTML = '<div class="panel list">' + snowList() + '</div><div class="panel detail">' + (r ? resortDetail(r) : resortPick === OUTLOOK ? outlookDetail() : snowChart()) + "</div>";
  el.querySelector(".list").scrollTop = top;
  el.querySelector(".detail").scrollTop = down;      // new data keeps your place; a new page starts at the top
  const on = el.querySelector(".list [aria-current]");
  if (on) on.scrollIntoView({ block: "nearest" });
}
