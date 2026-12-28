"use strict";
const pick = { birds: null, trees: null };     // chosen index, or null for today's species
const shot = { birds: 0, trees: 0 };           // which photo is showing

// Same species all day, moving to the next one at local midnight.
function dayIndex(n) {
  const d = new Date();
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5) % n;
}
// Birds follow data/bird_days.json, which picks ones that are common near Missoula at that time of year.
function currentIndex(kind) {
  const list = DB[kind];
  if (kind !== "birds") return dayIndex(list.length);
  const i = list.findIndex(b => b.name === (DB.bird_days || {})[isoDay(new Date()).slice(5)]);
  return i < 0 ? dayIndex(list.length) : i;
}
const birdOdds = b => b.ranks ? "No. " + b.ranks[new Date().getMonth()] + " most-reported bird near Missoula in " + new Date().toLocaleDateString("en-US", { month: "long" }) : "";
const mapFor = item => DB.maps && DB.maps.species[item.scientific];

// World maps are cropped to the Americas so Montana stays large enough to see.
function rangeMap(m) {
  const H = 600, W = 600, w = H * m.ratio, wide = m.ratio > 1.7;
  const pos = wide ? Math.max(0, Math.min(100, (.21 * w - W / 2) / (w - W) * 100)) : 50;
  return '<div class="range"><img alt="Range map" style="object-fit:' + (wide ? "cover;object-position:" + pos.toFixed(0) + "% 50%" : "contain") + '" src="' + esc(m.url) + '"><div class="key">' +
    (m.legend.length ? m.legend.map(l => '<span><i style="background:' + esc(l.color) + '"></i>' + esc(l.label) + "</span>").join("") : "<span>Shaded areas show where it is found</span>") + "</div></div>";
}
const photosFor = item => ((DB.photos && DB.photos.species[item.scientific]) || { photos: [] }).photos;

function renderSpecies(kind) {
  const list = DB[kind], el = $(kind);
  if (!list || !list.length) { el.innerHTML = '<div class="panel">Species list has not loaded yet</div>'; return; }
  const today = currentIndex(kind), i = pick[kind] == null ? today : pick[kind], s = list[i], ph = photosFor(s), map = mapFor(s);
  const onMap = shot[kind] === "map" && map, n = Math.min(Number(shot[kind]) || 0, Math.max(0, ph.length - 1));
  const part = (t, v) => v ? "<h2>" + t + "</h2><p>" + esc(v) + "</p>" : "";
  const body = kind === "birds"
    ? "<h2>How to tell</h2><ul>" + s.marks.map(m => "<li>" + esc(m) + "</li>").join("") + "</ul>" + part("Where", s.habitat) + part("When", s.season) + part("Your odds", birdOdds(s))
    : part("Bark", s.bark) + part(s.type === "conifer" ? "Needles" : "Leaves", s.leaves) + part(s.type === "conifer" ? "Cones" : "Fruit", s.fruit) + part("Where it grows", s.habitat);
  el.innerHTML = '<div class="species"><div class="photo">' + (ph.length ? (onMap ? rangeMap(map) : '<img class="big" alt="' + esc(s.name) + '" src="' + esc(ph[n].url) + '">') +
    (ph.length > 1 || map ? '<div class="thumbs">' + ph.map((p, j) => '<button data-shot="' + j + '"' + (j === n && !onMap ? " aria-current" : "") + ' aria-label="Photo ' + (j + 1) + '"><img alt="" src="' + esc(p.thumb) + '"></button>').join("") + (map ? '<button class="mapbtn" data-shot="map"' + (onMap ? " aria-current" : "") + ">Range map</button>" : "") + "</div>" : "") +
    '<div class="credit">' + esc(onMap ? map.credit : ph[n].credit + ", via iNaturalist") + "</div>" : "") + '</div><div class="info"><div class="soft">' +
    (i === today ? (kind === "birds" ? "Bird of the day" : "Tree of the day") : (i + 1) + " of " + list.length) + "</div><h1>" + esc(s.name) + '</h1><div class="sci">' + esc(s.scientific) +
    '</div><div class="body">' + body + '</div><div class="controls"><button data-step="-1">Previous</button><button data-step="r">Random</button><button data-step="1">Next</button></div></div></div>';
}

function stepSpecies(kind, step) {
  const n = DB[kind].length, i = pick[kind] == null ? currentIndex(kind) : pick[kind];
  pick[kind] = step === "r" ? (i + 1 + Math.floor(Math.random() * (n - 1))) % n : (i + Number(step) + n) % n;
  shot[kind] = 0;
  renderSpecies(kind);
}
