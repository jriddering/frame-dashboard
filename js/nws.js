"use strict";
// Weather and alerts straight from the National Weather Service, so they stay current when GitHub is late.
// Makes the same rows as scripts/weather.py, whose file stays as the fallback. The points must match PLACES there.
const nws = (() => {
  const API = "https://api.weather.gov";
  const PLACES = [
    { id: "turah", name: "Turah", at: "46.8236,-113.8296", station: null },
    { id: "missoula", name: "Missoula", at: "46.8721,-113.994", station: "KMSO" }];
  const HOURS = 72, DAYS = 7, MAX_OBS_AGE_HOURS = 2.5, HOUR = 36e5;
  const COMPASS = "N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW".split(" ");
  const live = {};                 // newest good copy of each place, by id
  let alerts = null;               // null until the Weather Service has answered once

  async function get(path) {
    const r = await fetch(path.startsWith("http") ? path : API + path, { signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error(r.status + " " + path);
    return r.json();
  }
  const val = (o, k) => o[k] && o[k].value != null ? o[k].value : null;
  const round = (n, places) => n == null ? null : Number(n.toFixed(places || 0));
  const mph = kmh => kmh == null ? null : Math.round(kmh * 0.621371);

  // Grid layer -> Map of hour to value. Totals (rain, snow) are spread evenly over their period.
  function byHour(layer, spread) {
    const out = new Map();
    ((layer && layer.values) || []).forEach(v => {
      if (v.value == null) return;
      const [start, dur] = v.validTime.split("/"), m = dur.match(/P(?:(\d+)D)?(?:T(?:(\d+)H)?)?/);
      const n = Math.max(1, (m[1] || 0) * 24 + Number(m[2] || 0)), t = Date.parse(start);
      for (let i = 0; i < n; i++) out.set(t + i * HOUR, spread ? v.value / n : v.value);
    });
    return out;
  }
  function hourly(periods, grid) {
    const gust = byHour(grid.windGust), wet = byHour(grid.quantitativePrecipitation, true), snow = byHour(grid.snowfallAmount, true);
    return periods.filter(p => Date.parse(p.startTime) + HOUR > Date.now()).slice(0, HOURS).map(p => {
      const t = Date.parse(p.startTime), speeds = (p.windSpeed || "").match(/\d+/g);
      return { t: p.startTime, temp: p.temperature, rh: val(p, "relativeHumidity"), dir: p.windDirection, wind: speeds ? Math.max(...speeds) : null,
        gust: mph(gust.get(t)), pop: val(p, "probabilityOfPrecipitation"), wet: wet.has(t) ? round(wet.get(t) / 25.4, 3) : null,
        snow: snow.has(t) ? round(snow.get(t) / 25.4, 2) : null, text: p.shortForecast, day: p.isDaytime };
    });
  }
  function daily(periods, grid) {
    const days = {}, snow = {};
    byHour(grid.snowfallAmount, true).forEach((mm, t) => { const d = isoDay(new Date(t)); snow[d] = (snow[d] || 0) + mm / 25.4; });
    periods.forEach(p => {
      // A night period that starts after midnight belongs to the evening before; skip it.
      if (!p.isDaytime && Number(p.startTime.slice(11, 13)) < 12) return;
      const date = p.startTime.slice(0, 10), d = days[date] = days[date] || { date, hi: null, lo: null, text: null, pop: null };
      const pop = val(p, "probabilityOfPrecipitation");
      if (pop != null) d.pop = Math.max(d.pop || 0, pop);
      if (p.isDaytime) { d.hi = p.temperature; d.text = p.shortForecast; } else { d.lo = p.temperature; d.text = d.text || p.shortForecast; }
    });
    return Object.keys(days).sort().slice(0, DAYS).map(k => ({ ...days[k], snow: k in snow ? round(snow[k], 1) : null }));
  }
  async function observation(station) {
    if (!station) return null;
    try {
      const o = (await get("/stations/" + station + "/observations/latest")).properties, c = val(o, "temperature"), from = val(o, "windDirection");
      if (c == null || hoursOld(o.timestamp) > MAX_OBS_AGE_HOURS) return null;
      return { temp: Math.round(c * 9 / 5 + 32), text: o.textDescription, rh: round(val(o, "relativeHumidity")), wind: mph(val(o, "windSpeed")),
        gust: mph(val(o, "windGust")), dir: from == null ? null : COMPASS[Math.round(from / 22.5) % 16], time: o.timestamp, observed: true };
    } catch (e) { return null; }
  }
  async function place(p) {
    const at = (await get("/points/" + p.at)).properties;
    const [days, hours, grid, obs] = await Promise.all([get(at.forecast), get(at.forecastHourly), get(at.forecastGridData), observation(p.station)]);
    const g = grid.properties, rows = hourly(hours.properties.periods, g), h = rows[0];
    if (!h) throw new Error("no current hours for " + p.name);
    const now = obs ? { ...obs, text: obs.text || h.text } : { temp: h.temp, text: h.text, rh: h.rh, wind: h.wind, gust: h.gust, dir: h.dir, time: h.t, observed: false };
    return { id: p.id, name: p.name, wfo: at.gridId, updated: new Date().toISOString(), elev: Math.round(val(g, "elevation") * 3.28084), now: { ...now, isDay: h.day },
      days: daily(days.properties.periods, g), hours: rows };
  }

  const KEEP = ["event", "sent", "onset", "ends", "expires", "senderName", "description", "instruction"];
  const alertRow = (place, a) => ({ place, ...Object.fromEntries(KEEP.map(k => [k, a[k]])) });
  async function loadAlerts() {
    try {
      const got = await Promise.all(PLACES.map(async p => (await get("/alerts/active?point=" + p.at)).features.filter(f => f.properties.status === "Actual")
        .map(f => alertRow(p.name, f.properties))));
      const next = got.flat(), changed = JSON.stringify(next) !== JSON.stringify(alerts);
      alerts = next;
      health.note("alerts", true);
      return changed;
    } catch (e) { console.warn("Could not check alerts", e); health.note("alerts", false); return false; }      // keep the last answer
  }
  async function loadPlaces() {
    const done = await Promise.all(PLACES.map(async p => {
      try { live[p.id] = await place(p); return true; } catch (e) { console.warn("Could not load weather for " + p.name, e); return false; }
    }));
    return done.some(Boolean);
  }
  // A town added on the frame, with any alerts there.
  async function town(t) {
    const [w, a] = await Promise.all([place({ id: t.id, name: t.name, at: t.at, station: null }), get("/alerts/active?point=" + t.at).catch(() => ({ features: [] }))]);
    return { ...w, alerts: a.features.map(f => f.properties).filter(p => p.status === "Actual").map(p => alertRow(t.name, p)) };
  }
  // Put whichever copy of each place is newer on screen.
  function apply() {
    const w = DB.weather || (Object.keys(live).length === PLACES.length ? DB.weather = { places: PLACES.map(p => live[p.id]) } : null);
    if (w) w.places = w.places.map(p => live[p.id] && live[p.id].updated > (p.updated || new Date(w.generated).toISOString()) ? live[p.id] : p);
  }
  // Alerts still in effect or on the way, worst first. The same alert for both places is one row.
  // Turah and Missoula's, unless given an added town's.
  function current(own) {
    const all = own || alerts || (DB.weather ? DB.weather.places.flatMap(p => (p.alerts || []).map(a => ({ place: p.name, ...a }))) : []), rows = [];
    all.forEach(a => {
      const end = a.ends || a.expires;
      if (end && Date.parse(end) <= Date.now()) return;
      const same = rows.find(r => r.event === a.event && r.description === a.description && (r.ends || r.expires) === end);
      if (same) { if (!same.places.includes(a.place)) same.places.push(a.place); return; }
      rows.push({ ...a, places: [a.place], level: /warning$/i.test(a.event) ? "warning" : /watch$/i.test(a.event) ? "watch" : "advisory" });
    });
    const rank = r => ["warning", "watch", "advisory"].indexOf(r.level);
    return rows.sort((a, b) => rank(a) - rank(b) || Date.parse(a.onset || a.sent) - Date.parse(b.onset || b.sent));
  }
  return { loadAlerts, loadPlaces, town, apply, current };
})();

// ---- how alerts look
const ALERT_ICON = '<svg viewBox="0 0 24 24"><path d="M12 3.500 22 20.500H2zM12 10v5M12 17.700v.1"/></svg>';
const alertTime = iso => { const d = weekday(isoDay(new Date(iso))).replace("Today", "today"); return d + " " + timeOf(iso).replace(":00", ""); };
function alertWhen(a) {
  const start = a.onset && Date.parse(a.onset) > Date.now(), end = a.ends || a.expires;
  return (start ? "Starts " + alertTime(a.onset) : "") + (end ? (start ? ", until " : "Until ") + alertTime(end) : start ? "" : "Until further notice");
}
const alertPlaces = a => a.places.join(" and ");

function alertBanner() {
  const list = nws.current(), a = list[0];
  if (!a) return "";
  return '<button class="wxalert ' + a.level + '" data-pane="alerts">' + ALERT_ICON + "<span><b>" + esc(a.event) + "</b><small>" +
    esc(alertPlaces(a) + ". " + alertWhen(a)) + "</small></span><span>" + (list.length > 1 ? "+" + (list.length - 1) + " more" : "Read") + " ›</span></button>";
}

// The Weather Service's own wording. "* WHAT...text" becomes a heading with text under it.
function alertText(text) {
  return String(text || "").replace(/\r/g, "").split(/\n\s*\n|\n(?=\s*[-*] )/).map(part => {
    const t = part.replace(/\s+/g, " ").trim(), head = t.match(/^\* ([A-Z][A-Z /,&'-]+?)\.\.\.(.*)$/);
    if (!t) return "";
    if (head) return "<h2>" + esc(head[1][0] + head[1].slice(1).toLowerCase()) + "</h2><p>" + esc(head[2]) + "</p>";
    if (/^[-*] /.test(t)) return '<p class="point">' + esc(t.slice(2)) + "</p>";
    return "<p>" + esc(t.replace(/^\.\.\.|\.\.\.$/g, "").replace(/^\.(?=\w)/, "")) + "</p>";
  }).join("");
}
function alertsPanel(list, back) {
  return '<div class="panel talk"><div>' + back + (list.length ? list.map(a => '<article class="' + a.level + '"><h1>' + ALERT_ICON + esc(a.event) + "</h1><p><b>" + esc(alertWhen(a)) + '</b></p><p class="soft">' +
    esc(alertPlaces(a) + (a.sent ? ". " + (a.senderName || "National Weather Service") + ", issued " + issuedAt(a.sent) : "")) + "</p>" + alertText(a.description) +
    (a.instruction ? "<h2>What to do</h2>" + alertText(a.instruction) : "") + "</article>").join("") : "<p>No weather alerts for Turah or Missoula right now</p>") + "</div></div>";
}
