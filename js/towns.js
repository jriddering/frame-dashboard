"use strict";
// Extra towns, chosen on the frame and kept in this browser. They show on the Weather page only.
const TOWN_SEARCH = "https://geocoding-api.open-meteo.com/v1/search?count=100&language=en&countryCode=US&name=";
const TOWN_FRESH_MS = 15 * 60 * 1000, MOST_TOWNS = 8, TOWN_RESULTS = 6;
const towns = { live: {}, tried: {}, pick: null, query: "", found: null, note: "", timer: 0 };

function readTowns() { try { return JSON.parse(localStorage.getItem("towns")) || []; } catch (e) { return []; } }
const saveTowns = list => localStorage.setItem("towns", JSON.stringify(list));
const townPane = () => ["towns", "addtown", "town"].includes(wxPane);
const redrawTowns = () => { if (tab === "weather" && townPane()) renderWeather(); };

// Only while someone is looking, and never more often than every 15 minutes for each town that loaded.
function loadTowns() {
  readTowns().forEach(async t => {
    const have = towns.live[t.id];
    if (towns.tried[t.id] === "busy" || (have && Date.now() - Date.parse(have.updated) < TOWN_FRESH_MS)) return;
    towns.tried[t.id] = "busy";
    try { towns.live[t.id] = await nws.town(t); towns.tried[t.id] = ""; } catch (e) { towns.tried[t.id] = "failed"; }
    redrawTowns();
    if (wxPane === "talk" && towns.pick === t.id && tab === "weather") renderWeather();
  });
}

// The keys have no punctuation, so St. Louis and Coeur d'Alene match without it.
const plainName = s => s.toLowerCase().replace(/[.'’]/g, "").replace(/-/g, " ");
// Montana first, then the biggest places.
async function searchTowns() {
  const q = towns.query.trim();
  towns.found = null;
  towns.note = q.length < 3 ? "Type at least three letters" : "Searching";
  redrawTowns();
  if (q.length < 3) return;
  try {
    const r = await fetch(TOWN_SEARCH + encodeURIComponent(q), { signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(r.status);
    const got = (await r.json()).results || [];
    if (q !== towns.query.trim()) return;      // more letters were typed meanwhile
    const home = x => x.admin1 === "Montana" ? 1 : 0;
    towns.found = got.filter(x => /^PPL/.test(x.feature_code) && plainName(x.name).startsWith(plainName(q)))
      .sort((a, b) => home(b) - home(a) || (b.population || 0) - (a.population || 0)).slice(0, TOWN_RESULTS)
      .map(x => ({ id: String(x.id), name: x.name, state: x.admin1 || "", county: x.admin2 || "", at: Number(x.latitude.toFixed(4)) + "," + Number(x.longitude.toFixed(4)) }));
    towns.note = towns.found.length ? "" : "No town starts with that";
  } catch (e) { if (q === towns.query.trim()) towns.note = "Could not search right now. Check the Wi-Fi."; }
  redrawTowns();
}
function typeTown(key) {
  towns.query = key === "back" ? towns.query.slice(0, -1) : (towns.query + (key === "space" ? " " : key)).replace(/^ | (?= )/g, "").slice(0, 24);
  clearTimeout(towns.timer);
  towns.timer = setTimeout(searchTowns, 350);
  towns.found = null;
  towns.note = "";
  renderWeather();
}
function addTown(id) {
  const t = (towns.found || []).find(x => x.id === id), list = readTowns();
  if (!t) return;
  if (!list.some(x => x.id === id)) saveTowns(list.concat(t));
  towns.pick = id;
  openTowns("town");
}
function removeTown(id) {
  saveTowns(readTowns().filter(t => t.id !== id));
  openTowns("towns");
}
function openTowns(pane) {
  wxPane = pane;
  if (pane !== "town") towns.pick = null;
  if (pane === "addtown") { towns.query = ""; towns.found = null; towns.note = "Type the first letters of a town"; }
  renderWeather();
  loadTowns();
}

function townsPanel() {
  const list = readTowns();
  return '<div class="panel townlist"><header><h1>Towns</h1>' + (list.length < MOST_TOWNS ? '<button data-pane="addtown">Add a town</button>' : '<span class="soft">Remove one to add another</span>') + "</header><div>" +
    (list.map(t => {
      const w = towns.live[t.id], d = w && w.days.find(x => x.date === w.hours[0].t.slice(0, 10)), a = w && nws.current(w.alerts)[0];
      return '<div class="townrow"><button data-town="' + esc(t.id) + '"><span>' + esc(t.name) + '<small class="' + (a ? "alert" : "soft") + '">' + esc(a ? a.event : t.state) + "</small></span>" +
        (w ? wxIcon(w.now.text, w.now.isDay) + '<b class="num">' + deg(w.now.temp) + '</b><span class="say">' + esc(w.now.text) + '</span><span class="num soft">' + (d ? (d.hi == null ? "" : "High " + deg(d.hi) + ", ") + (d.hi == null ? "Low " : "low ") + deg(d.lo) : "") + "</span>"
          : '<span class="soft wide">' + (towns.tried[t.id] === "failed" ? "Could not get the forecast. Open this page again to retry." : "Loading") + "</span>") +
        '</button><button class="drop" data-droptown="' + esc(t.id) + '" aria-label="Remove ' + esc(t.name) + '">Remove</button></div>';
    }).join("") || '<p class="soft none">No towns added yet</p>') + "</div></div>";
}
function addTownPanel() {
  const keys = ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"], shown = towns.query.replace(/(^|[ -])[a-z]/g, m => m.toUpperCase());
  return '<div class="panel addtown"><header><h1>' + (towns.query ? esc(shown) : '<span class="soft">Add a town</span>') + '</h1><button data-pane="towns">Cancel</button></header><div class="found">' +
    (towns.found && towns.found.length ? towns.found.map(t => '<button data-addtown="' + esc(t.id) + '">' + esc(t.name) + '<small class="soft">' + esc([t.county, t.state].filter(Boolean).join(", ")) + "</small></button>").join("") : '<p class="soft">' + esc(towns.note) + "</p>") +
    '</div><div class="keys">' + keys.map((row, i) => "<div>" + row.split("").map(k => '<button data-key="' + k.toLowerCase() + '">' + k + "</button>").join("") + (i === 2 ? '<button class="long" data-key="space">Space</button><button class="long" data-key="back">Delete</button>' : "") + "</div>").join("") + "</div></div>";
}
