"use strict";
const pick = { birds: null, trees: null };     // chosen index, or null for today's species
const shot = { birds: 0, trees: 0 };           // which photo is showing

// Same species all day, moving to the next one at local midnight.
function dayIndex(n) {
  const d = new Date();
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5) % n;
}
// ISO week number, so the bird changes on Monday.
function isoWeek(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  return Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7);
}
// Birds stay for a week, following data/bird_weeks.json; trees change daily.
function currentIndex(kind) {
  const list = DB[kind];
  if (kind !== "birds") return dayIndex(list.length);
  const week = isoWeek(new Date()), i = list.findIndex(b => b.name === (DB.bird_weeks || [])[week - 1]);
  return i < 0 ? week % list.length : i;
}
const photosFor = item => ((DB.photos && DB.photos.species[item.scientific]) || { photos: [] }).photos;

function renderSpecies(kind) {
  const list = DB[kind], el = $(kind);
  if (!list || !list.length) { el.innerHTML = '<div class="panel">Species list has not loaded yet</div>'; return; }
  const today = currentIndex(kind), i = pick[kind] == null ? today : pick[kind], s = list[i], ph = photosFor(s);
  const n = Math.min(shot[kind], Math.max(0, ph.length - 1));
  const part = (t, v) => v ? "<h2>" + t + "</h2><p>" + esc(v) + "</p>" : "";
  const body = kind === "birds"
    ? "<h2>How to tell</h2><ul>" + s.marks.map(m => "<li>" + esc(m) + "</li>").join("") + "</ul>" + part("Where", s.habitat) + part("When", s.season)
    : part("Bark", s.bark) + part(s.type === "conifer" ? "Needles" : "Leaves", s.leaves) + part(s.type === "conifer" ? "Cones" : "Fruit", s.fruit) + part("Where it grows", s.habitat);
  el.innerHTML = '<div class="species"><div class="photo">' + (ph.length ? '<img class="big" alt="' + esc(s.name) + '" src="' + esc(ph[n].url) + '">' +
    (ph.length > 1 ? '<div class="thumbs">' + ph.map((p, j) => '<button data-shot="' + j + '"' + (j === n ? " aria-current" : "") + ' aria-label="Photo ' + (j + 1) + '"><img alt="" src="' + esc(p.thumb) + '"></button>').join("") + "</div>" : "") +
    '<div class="credit">' + esc(ph[n].credit) + ", via iNaturalist</div>" : "") + '</div><div class="info"><div class="soft">' +
    (i === today ? (kind === "birds" ? "Bird of the week" : "Tree of the day") : (i + 1) + " of " + list.length) + "</div><h1>" + esc(s.name) + '</h1><div class="sci">' + esc(s.scientific) +
    '</div><div class="body">' + body + '</div><div class="controls"><button data-step="-1">Previous</button><button data-step="r">Random</button><button data-step="1">Next</button></div></div></div>';
}

function stepSpecies(kind, step) {
  const n = DB[kind].length, i = pick[kind] == null ? currentIndex(kind) : pick[kind];
  pick[kind] = step === "r" ? (i + 1 + Math.floor(Math.random() * (n - 1))) % n : (i + Number(step) + n) % n;
  shot[kind] = 0;
  renderSpecies(kind);
}
