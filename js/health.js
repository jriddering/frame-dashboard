"use strict";
// One place that knows what is out of date. Home shows a single notice, and tapping it opens the list.
// A source counts as in trouble only when its latest try failed and its last good one is older than its limit, so a hiccup never shows.
const health = (() => {
  const MIN = 60 * 1000, OFFLINE_MS = 10 * MIN, ALERTS_LATE_MS = 15 * MIN, LATE_MS = 30 * MIN;
  const WEATHER_HOURS = 3, SNOW_HOURS = 6, FORECAST_HOURS = 18, REPORT_DAYS = 2, SKI_MONTHS = [12, 1, 2, 3];
  const began = Date.now(), good = {}, bad = {};      // time of each source's last success, and why its latest try failed

  function note(name, ok, why) {
    if (ok) { good[name] = Date.now(); delete bad[name]; } else bad[name] = why || "failed";
  }
  const last = name => good[name] || began;
  const late = (name, ms) => !!bad[name] && Date.now() - last(name) > ms;

  function list() {
    const rows = [], any = Math.max(began, ...Object.values(good)), add = (title, since, text, many) => rows.push({ title, since, text, many });
    if (bad.files && bad.alerts && Date.now() - any > OFFLINE_MS)
      return [{ offline: true, title: "No internet connection", since: any, text: "Everything on this screen is from before then. Check the Wi-Fi and the router. This goes away by itself once the connection is back." }];
    if (late("alerts", ALERTS_LATE_MS)) add("Weather alerts", last("alerts"), "The Weather Service is not answering, so a new alert would not show here. Check weather.gov if the weather looks bad.", true);
    const w = DB.weather, made = w && Math.min(...w.places.map(p => Date.parse(p.updated || w.generated)));
    if (w && hoursOld(made) > WEATHER_HOURS) add("Weather forecast", made, "The Weather Service is not answering. The last forecast stays on screen.");
    if (bad.calendar === "signin" || bad.todo === "signin") add("Calendar and to-do list", Math.min(last("calendar"), last("todo")), "Google needs you to sign in again. Run the Google setup on the laptop.", true), rows[rows.length - 1].head = "Google needs a sign-in";
    else {
      if (late("calendar", LATE_MS)) add("Calendar", last("calendar"), "Google Calendar is not answering. New or changed events will not show yet.");
      if (late("todo", LATE_MS)) add("To-do list", last("todo"), "Google Tasks is not answering. Changes from your phone will not show yet.");
    }
    if (late("prices", LATE_MS) && DB.stocks) add("Stock prices", Math.max(good.prices || 0, Date.parse(DB.stocks.generated)), "The price service is not answering. Slower backup prices are showing.", true);
    const s = DB.snow;
    if (s) {
      const oldest = Math.min(Date.parse(s.generated), DB.areas ? Date.parse(DB.areas.generated) : Infinity);
      if (hoursOld(oldest) > SNOW_HOURS) add("Snow info", oldest, "This covers snow, avalanche danger and resorts. The regular updates on GitHub have stopped or are running late. Check the job on cron-job.org.");
      else if (hoursOld(s.snowline) > FORECAST_HOURS) add("Snow forecast", Date.parse(s.snowline), "The mountain forecast has not been rebuilt. Resort reports are still updating.");
      const day = s.reports.date;
      if (SKI_MONTHS.includes(new Date().getMonth() + 1) && day && (Date.now() - fromDay(day)) / 864e5 > REPORT_DAYS) add("Resort reports", fromDay(day).getTime(), "No new resort reports have come in. Check the snow report scraper.", true);
    }
    return rows;
  }
  // True when the notice should be redrawn.
  let shown = "";
  function changed() {
    const now = JSON.stringify(list()), was = shown;
    shown = now;
    return now !== was;
  }
  return { note, list, changed };
})();

const HEALTH_ICON = '<svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 0 1-14.300 4.900M4 12a8 8 0 0 1 14.300-4.900M18.500 3.500v4h-4M5.500 20.500v-4h4M12 8.500v4M12 15.500v.1"/></svg>';
const NAMES_FIT = 34;      // letters across the notice
const sinceWhen = t => { const d = isoDay(new Date(t)); return d === isoDay(new Date()) ? timeOf(t) : weekday(d) + ", " + shortDate(d) + ", " + timeOf(t); };

function healthNote() {
  const rows = health.list(), r = rows[0];
  if (!r) return "";
  const title = r.offline ? r.title : rows.length > 1 ? rows.length + " things are out of date" : r.head || r.title + (r.many ? " are" : " is") + " out of date";
  const names = rows.map((x, i) => i ? x.title[0].toLowerCase() + x.title.slice(1) : x.title).join(", ");
  const small = r.offline ? "Nothing new since " + sinceWhen(r.since) : rows.length > 1 ? (names.length <= NAMES_FIT ? names : r.title + " and " + (rows.length - 1) + " more") : "Last updated " + sinceWhen(r.since);
  return '<button class="wxalert late" data-go="health">' + HEALTH_ICON + "<span><b>" + esc(title) + "</b><small>" + esc(small) + "</small></span><span>Details ›</span></button>";
}

function renderHealth() {
  const rows = health.list();
  $("health").innerHTML = '<div class="panel talk"><div><button class="backto" data-tab="home">‹ Home</button>' + (rows.length ? "<h1>" + (rows[0].offline ? "No internet connection" : "What is out of date") + "</h1>" +
    rows.map(r => (r.offline ? "" : "<h2>" + esc(r.title) + "</h2>") + '<p class="alert">Last updated ' + esc(sinceWhen(r.since)) + "</p><p>" + esc(r.text) + "</p>").join("") + (rows[0].offline ? "" : '<p class="soft">Everything else is up to date.</p>')
    : "<h1>Everything is up to date</h1>") + "</div></div>";
}
