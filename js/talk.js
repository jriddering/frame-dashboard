"use strict";
// Each forecast office's discussion, straight from the Weather Service and turned from teletype text into titled sections.
// Reads the same way as scripts/discussion.py, whose Missoula copy is the fallback.
const talk = (() => {
  const HOME_OFFICE = "MSO", FRESH_MS = 15 * 60 * 1000, RETRY_MS = 45 * 1000;
  const STATES = Object.fromEntries("AL Alabama,AK Alaska,AZ Arizona,AR Arkansas,CA California,CO Colorado,CT Connecticut,DE Delaware,FL Florida,GA Georgia,HI Hawaii,ID Idaho,IL Illinois,IN Indiana,IA Iowa,KS Kansas,KY Kentucky,LA Louisiana,ME Maine,MD Maryland,MA Massachusetts,MI Michigan,MN Minnesota,MS Mississippi,MO Missouri,MT Montana,NE Nebraska,NV Nevada,NH New Hampshire,NJ New Jersey,NM New Mexico,NY New York,NC North Carolina,ND North Dakota,OH Ohio,OK Oklahoma,OR Oregon,PA Pennsylvania,RI Rhode Island,SC South Carolina,SD South Dakota,TN Tennessee,TX Texas,UT Utah,VT Vermont,VA Virginia,WA Washington,WV West Virginia,WI Wisconsin,WY Wyoming".split(",").map(s => [s.slice(0, 2), s.slice(3)]));
  const live = {}, tried = {}, failed = {};
  const capital = s => s[0].toUpperCase() + s.slice(1).toLowerCase();
  // "mid- level" was split by the line width.
  const tidy = lines => lines.join(" ").replace(/\s+/g, " ").trim().replace(/(\w)- (?!to\b|and\b|or\b)(?=\w)/g, "$1-");

  function blocks(text) {
    const out = [];
    text.split(/\n\s*\n/).forEach(para => {
      const parts = [];
      para.split("\n").forEach(line => {
        const bullet = line.match(/^\s*[-*]\s+(.*)/), state = line.match(/^([A-Z]{2})\.\.\.(.*)/);
        if (bullet) parts.push(["li", [bullet[1]]]);
        else if (state && STATES[state[1]]) parts.push(["p", [STATES[state[1]] + ": " + state[2]]]);
        else if (line.trim()) { if (!parts.length) parts.push(["p", []]); parts[parts.length - 1][1].push(line); }
      });
      parts.forEach(([kind, lines]) => {
        const t = tidy(lines);
        if (!t) return;
        if (kind === "p" && /^[A-Z][A-Z /&,'-]{3,60}:?$/.test(t)) out.push(["h", capital(t.replace(/:+$/, ""))]);
        else out.push([kind, t]);
      });
    });
    return out;
  }
  // "SHORT TERM /TONIGHT THROUGH TUESDAY/" -> "Short term, tonight through Tuesday"
  const name = title => capital(title.trim().replace(/\s*[/(]([^/()]{8,})[/)]\s*$/, ", $1")).replace(/\b\d\dz\b/g, z => z.toUpperCase())
    .replace(/\b(mon|tues|wednes|thurs|fri|satur|sun)day\b/g, capital);
  function parse(text) {
    const body = text.replace(/\r/g, "").split(/^\$\$/m)[0], found = [...body.matchAll(/^\.([A-Z][^.\n]*)\.\.\./gm)], out = [];
    found.forEach((m, i) => {
      const part = body.slice(m.index + m[0].length, i + 1 < found.length ? found[i + 1].index : body.length).replace(/^&&\s*$/gm, "");
      const title = m[1].includes("WARNINGS") ? "Watches, warnings and advisories" : name(m[1]), rows = blocks(part);
      if (rows.length && !title.startsWith("Preliminary point")) out.push({ title, rows });      // a table of codes, unreadable as text
    });
    return out;
  }

  async function load(wfo) {
    if (Date.now() - (tried[wfo] || 0) < (failed[wfo] ? RETRY_MS : FRESH_MS)) return;
    tried[wfo] = Date.now();
    try {
      const r = await fetch("https://api.weather.gov/products/types/AFD/locations/" + wfo + "/latest", { signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error(r.status);
      const p = await r.json(), sections = parse(p.productText), office = p.productText.match(/^National Weather Service (.+)$/m);
      if (!sections.length) throw new Error("no sections");
      live[wfo] = { issued: p.issuanceTime, office: office ? office[1].replace(/ [A-Z]{2}\b/g, "").trim() : "", sections };
      failed[wfo] = false;
    } catch (e) { failed[wfo] = true; console.warn("Could not load the " + wfo + " discussion", e); }
    if (tab === "weather" && wxPane === "talk") renderWeather();
  }
  // The newer of the live and saved copies, for the Missoula office.
  function newest(wfo) {
    const saved = wfo === HOME_OFFICE && DB.weather && DB.weather.discussion, got = live[wfo];
    return got && (!saved || Date.parse(got.issued) >= Date.parse(saved.issued)) ? got : saved ? { office: "Missoula", ...saved } : null;
  }
  return { HOME_OFFICE, load, newest, failed, parse };
})();

const discussionText = d => d.sections.map(s => "<h2>" + esc(s.title) + "</h2>" +
  s.rows.map(([kind, text]) => kind === "li" ? '<p class="point">' + esc(text) + "</p>" : kind === "h" ? "<h3>" + esc(text) + "</h3>" : "<p>" + esc(text) + "</p>").join("")).join("");
const issuedAt = iso => weekday(isoDay(new Date(iso)), "long").replace("Today", "today") + " at " + timeOf(iso);

// town: the added town being looked at, if any. wfo: the office that forecasts for it, once known.
function discussionPanel(town, wfo) {
  const d = wfo && talk.newest(wfo), back = town ? '<button class="backto" data-town="' + esc(town.id) + '">‹ ' + esc(town.name) + " forecast</button>" : "";
  if (wfo) talk.load(wfo);
  if (!d) return '<div class="panel talk"><div>' + back + "<p>" + ((wfo ? talk.failed[wfo] : towns.tried[town.id] === "failed") ? "Could not load the discussion. Trying again every minute." : "Loading the discussion") + "</p></div></div>";
  const old = hoursOld(d.issued) > 24;
  return '<div class="panel talk"><div>' + back + '<h1>Forecast discussion</h1><p class="' + (old ? "alert" : "soft") + '">National Weather Service' + (d.office ? " " + esc(d.office) : "") + ", " +
    esc(issuedAt(d.issued)) + "</p>" + discussionText(d) + "</div></div>";
}
