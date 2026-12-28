"use strict";
let resortPick = null;    // resort name, or null for the area outlook

function snowList() {
  const s = DB.snow;
  const item = (name, sub, val, on) => '<button data-resort="' + esc(name) + '"' + (on ? " aria-current" : "") + "><span>" + esc(name || "Where it’s going to snow") +
    "<small>" + esc(sub) + '</small></span><span class="val num">' + val + "</span></button>";
  return item("", "Forecast by mountain area", "", !resortPick) + s.resorts.map(r => {
    const f = r.forecast, sub = r.miles + " miles away" + (r.report && r.report.new24 != null ? ", " + inches(r.report.new24) + " new" : "");
    return item(r.name, sub, f ? inches(f.s7) + "<small>next 7 days</small>" : "", resortPick === r.name);
  }).join("");
}

function bars(days) {
  const max = Math.max(4, ...days.map(d => d.snow || 0));
  return '<div class="bars num">' + days.map(d => "<div>" + inches(d.snow) + '<i style="height:' + Math.round((d.snow || 0) / max * 90) + 'px"></i>' +
    weekday(d.date) + (d.hi != null ? '<br><span class="soft">' + deg(d.hi) + " " + deg(d.lo) + "</span>" : "") + "</div>").join("") + "</div>";
}

const fact = (label, val) => "<div><b class='num'>" + val + "</b><span>" + esc(label) + "</span></div>";

function outlookDetail() {
  const o = DB.snow.outlook;
  const table = list => '<table class="rows num"><tr><th></th><th>Next 3 days</th><th>Next 7 days</th></tr>' + list.map(a =>
    "<tr><td>" + esc(a.name) + "</td><td>" + inches(a.s3) + "</td><td>" + inches(a.s7) + "</td></tr>").join("") + "</table>";
  return "<h1>" + esc(o.headline) + "</h1><h2>Near Missoula</h2>" + table(o.areas.filter(a => a.near)) +
    "<h2>Farther out</h2>" + table(o.areas.filter(a => !a.near)) +
    '<p class="soft" style="margin-top:14px;font-size:17px">Typical mountain snowfall in each area, from National Weather Service forecasts via Snowline.</p>';
}

function resortDetail(r) {
  const p = r.report, f = r.forecast, t = r.snotel, a = r.avalanche, st = DB.snow.reports;
  let h = "<h1>" + esc(r.name) + "</h1><div class='soft'>" + r.miles + " miles from Missoula, straight line</div>";
  if (p) {
    const old = st.date && (Date.now() - fromDay(st.date)) / 864e5 > 2;
    h += "<h2>Resort report" + (st.date ? ", " + esc(shortDate(st.date)) : "") + (old || p.stale ? ' <span class="alert">(may be old)</span>' : "") + '</h2><div class="facts">' +
      fact("New in 24 hours", inches(p.new24)) + fact("Overnight", inches(p.snow_overnight)) + fact("Base", inches(p.base_depth)) + fact("Summit", inches(p.summit_depth)) + "</div>";
    const extra = [["Lifts open", p.lifts_open], ["Runs open", p.runs_open], ["Surface", p.conditions_surface]].filter(x => x[1]);
    if (extra.length) h += '<p style="margin-top:10px">' + extra.map(x => '<span class="soft">' + x[0] + ":</span> " + esc(x[1])).join("&emsp;") + "</p>";
    if (p.comments) h += '<p style="margin-top:8px">' + esc(p.comments) + "</p>";
  } else {
    h += "<h2>Resort report</h2><p>" + (st.status === "off" ? "Not connected yet" : "No report available") + "</p>";
  }
  if (f) h += "<h2>Snow forecast for " + esc(f.point) + (f.elev ? " (" + f.elev.toLocaleString("en-US") + " ft)" : "") + "</h2>" + bars(f.days);
  if (t || r.modeled != null) {
    h += "<h2>Snow on the ground</h2><div class='facts'>" + (t ? fact("SNOTEL depth", inches(t.depth)) +
      fact("1-day change", t.d24 == null ? "–" : (t.d24 > 0 ? "+" : t.d24 < 0 ? "−" : "") + Math.abs(t.d24) + "″") +
      fact("Water vs. normal", t.swe != null && t.sweMed ? Math.round(t.swe / t.sweMed * 100) + "%" : "–") : "") +
      (r.modeled != null ? fact("NOAA modeled depth", inches(r.modeled)) : "") + "</div>" +
      (t ? '<p class="soft" style="font-size:17px;margin-top:4px">SNOTEL site: ' + esc(t.name) + ", " + (t.away < 1 ? "under 1" : Math.round(t.away)) + " mi away" + (t.date ? ", " + esc(shortDate(t.date)) : "") + "</p>" : "");
  }
  if (a) h += '<h2>Backcountry avalanche danger</h2><p><span class="level l' + Number(a.level) + '">' + esc(a.danger) + "</span> " + esc(a.zone) + "</p>";
  return h;
}

function renderSnow() {
  const el = $("snow");
  if (!DB.snow) { el.innerHTML = '<div class="panel">Snow data has not loaded yet</div>'; return; }
  const old = el.querySelector(".list"), top = old ? old.scrollTop : 0;
  const r = DB.snow.resorts.find(x => x.name === resortPick);
  el.innerHTML = '<div class="panel list">' + snowList() + '</div><div class="panel detail">' + (r ? resortDetail(r) : outlookDetail()) + "</div>";
  el.querySelector(".list").scrollTop = top;
}
