"use strict";
const FILES = ["weather", "snow", "season", "areas", "stocks", "history", "calendar", "birds", "bird_days", "trees", "photos", "maps"];
const REFRESH_MS = 5 * 60 * 1000;      // re-read the data files
const ALERTS_MS = 3 * 60 * 1000;       // ask the Weather Service about warnings
const IDLE_MS = 2 * 60 * 1000;         // go back to Home after no touches
const READING_MS = 5 * 60 * 1000;      // the same, for the to-do list and the long reads
const FADE_MS = 10 * 1000;              // time each place stays on the Home weather card, and each batch in the price strip
const RELOAD_HOUR = 3;                 // once a night, load any new version of the page itself
let tab = "home", lastTouch = Date.now(), lastLoad = 0, today = isoDay(new Date());
const started = Date.now();

const RENDER = { home: renderHome, weather: renderWeather, todo: renderTodo, snow: renderSnow, markets: renderMarkets, health: renderHealth, calendar: renderCalendar, birds: () => renderSpecies("birds"), trees: () => renderSpecies("trees") };

function show(name) {
  tab = name;
  document.querySelectorAll(".view").forEach(v => { v.hidden = v.id !== name; });
  document.querySelectorAll("#rail button").forEach(b => b.toggleAttribute("aria-current", b.dataset.tab === name));
  RENDER[name]();
}

// A file that fails to load keeps its previous copy on screen.
async function loadData() {
  lastLoad = Date.now();
  let changed = false, reached = false;
  await Promise.all(FILES.map(async f => {
    try {
      const r = await fetch("data/" + f + ".json", { cache: "no-cache" });
      if (!r.ok) throw new Error(r.status);
      const text = await r.text();
      reached = true;
      if (text !== loadData.seen[f]) { DB[f] = JSON.parse(text); loadData.seen[f] = text; changed = true; }
    } catch (e) { console.warn("Could not load " + f, e); }
  }));
  health.note("files", reached);
  await importNotes();
  importGoogleKey().then(() => { loadTodo(); loadCalendar(); });
  const own = localStorage.getItem("notes") + localStorage.getItem("eventColors");
  if (readNotes.last !== own) { readNotes.last = own; changed = true; }
  nws.apply();
  applyPrices();
  await unlockCalendar();
  if (changed || !loadData.done) RENDER[tab](true);
  loadData.done = true;
  loadLive();
}
loadData.seen = {};

// Not awaited by loadData: the saved copy shows at once and the live one replaces it a moment later.
async function loadLive() {
  const redraw = () => { if (tab === "home" || tab === "weather") RENDER[tab](); };
  loadPrices();
  nws.loadAlerts().then(changed => { if (changed) redraw(); });
  if (await nws.loadPlaces()) { nws.apply(); redraw(); }
}

const idleLimit = () => tab === "todo" || (tab === "weather" && (wxPane === "talk" || wxPane === "alerts")) ? READING_MS : IDLE_MS;

function goHome() {
  pick.birds = pick.trees = resortPick = areaPick = officePick = marketPick = dayPick = null;
  todo.pick = null;
  todo.open = {};
  monthStep = 0;
  wxPane = "";
  towns.pick = null;
  span = "30";
  $("weather").innerHTML = "";
  shot.birds = shot.trees = 0;
  $("snow").innerHTML = "";
  show("home");
}

document.addEventListener("click", e => {
  const b = e.target.closest("button");
  if (!b) return;
  const d = b.dataset;
  if (d.tab === "home" && tab === "home") loadData();     // tapping Home while on Home refreshes it
  else if (d.tab) {
    if (tab !== d.tab) { todo.ticked = {}; todo.open = {}; }
    show(d.tab);
    if (d.tab === "todo") loadTodo();
  }
  else if (d.task) tickTask(d.task);
  else if (d.fold) { todo.open[d.fold] = !todo.open[d.fold]; renderTodo(); }
  else if (d.tasklist) { todo.pick = d.tasklist; renderTodo(); }
  else if (d.go) { if (d.quote) marketPick = d.quote; show(d.go); }
  else if (d.pane === "towns" || d.pane === "addtown") openTowns(d.pane);
  else if (d.town) { towns.pick = d.town; $("weather").innerHTML = ""; openTowns("town"); }
  else if (d.droptown) removeTown(d.droptown);
  else if (d.addtown) addTown(d.addtown);
  else if (d.key) typeTown(d.key);
  else if (d.pane) { if (tab === "home") towns.pick = null; if (wxPane !== d.pane) $("weather").innerHTML = ""; wxPane = d.pane; show("weather"); }
  else if (d.place) { wxPane = ""; towns.pick = null; placePick = Number(d.place); renderWeather(); }
  else if (d.resort !== undefined) { resortPick = d.resort || null; areaPick = officePick = null; resortTab = "conditions"; renderSnow(); }
  else if (d.area !== undefined) { areaPick = d.area || null; officePick = null; renderSnow(); }
  else if (d.office !== undefined) { officePick = d.office || null; renderSnow(); }
  else if (d.resortTab) { resortTab = d.resortTab; renderSnow(); }
  else if (d.step) stepSpecies(tab, d.step);
  else if (d.market) toggleMarket(d.market);
  else if (d.quote) { marketPick = d.quote; renderMarkets(); }
  else if (d.month) { monthStep = d.month === "0" ? 0 : monthStep + Number(d.month); renderCalendar(); }
  else if (d.day !== undefined) { dayPick = d.day || null; renderCalendar(); }
  else if (d.span) { span = d.span; renderMarkets(); }
  else if (d.shot) { shot[tab] = d.shot; renderSpecies(tab); }
});
// Not "scroll": a page that redraws itself puts its scroll position back, which would count as a touch.
["pointerdown", "touchmove", "wheel"].forEach(t => document.addEventListener(t, () => { lastTouch = Date.now(); }, { capture: true, passive: true }));
document.addEventListener("contextmenu", e => e.preventDefault());

async function nightlyReload() {
  try { if ((await fetch("index.html", { cache: "no-cache" })).ok) location.reload(); } catch (e) { /* offline: stay as we are */ }
}

setInterval(() => {
  const now = new Date();
  tickClock();
  checkNight();
  if (health.changed() && (tab === "home" || tab === "health")) RENDER[tab]();
  if (tab !== "home" && now - lastTouch > idleLimit()) goHome();
  if (now - lastLoad > REFRESH_MS) loadData();
  if (isoDay(now) !== today) { today = isoDay(now); goHome(); }
  if (now.getHours() === RELOAD_HOUR && now - started > 2 * 36e5 && now - lastTouch > READING_MS && now.getMinutes() === 10 && now.getSeconds() < 5) nightlyReload();
}, 5000);

setInterval(async () => { if (await nws.loadAlerts() && (tab === "home" || tab === "weather")) RENDER[tab](); }, ALERTS_MS);
setInterval(loadPrices, PRICES_MS);
setInterval(loadCalendar, CAL_MS);
setInterval(() => { if (tab !== "weather") return; if (towns.pick || townPane()) loadTowns(); if (wxPane === "talk") renderWeather(); }, TODO_MS);
setInterval(() => { if (tab === "todo") loadTodo(); }, TODO_MS);
setInterval(() => { fadeWeather(); fadeMarkets(); }, FADE_MS);
show("home");
checkNight();
loadData();
