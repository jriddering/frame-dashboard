// Shared helpers. Plain scripts, no build step.
"use strict";
const DB = {};            // latest copy of each data file, by name
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
const inches = v => v == null ? "–" : v > 0 && v < 0.5 ? "<½″" : Math.round(v) + "″";
const deg = v => v == null ? "–" : Math.round(v) + "°";
const pad = n => String(n).padStart(2, "0");
const isoDay = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const fromDay = s => new Date(s.slice(0, 10) + "T12:00:00");
const weekday = (s, style) => s.slice(0, 10) === isoDay(new Date()) ? "Today" : fromDay(s).toLocaleDateString("en-US", { weekday: style || "short" });
const shortDate = s => fromDay(s).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const timeOf = d => new Date(d).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
const hoursOld = iso => (Date.now() - new Date(iso)) / 36e5;

// Simple weather icons drawn from the forecast wording.
function wxIcon(text, day) {
  const t = (text || "").toLowerCase();
  const cloud = '<path d="M7 18h10a4 4 0 0 0 .4-8A6 6 0 0 0 6 10.500 3.800 3.800 0 0 0 7 18z"/>';
  const high = '<path d="M7 14h10a3.600 3.600 0 0 0 .3-7.200A5.500 5.500 0 0 0 6.500 7.500 3.300 3.300 0 0 0 7 14z"/>';
  const sun = '<g class="sun"><circle cx="12" cy="12" r="4.500"/><path d="M12 3v1.500M12 19.500V21M3 12h1.500M19.500 12H21M5.600 5.600l1 1M17.400 17.400l1 1M5.600 18.400l1-1M17.400 6.600l1-1"/></g>';
  const moon = '<path class="sun" d="M19 14.500A7.500 7.500 0 0 1 9.500 5a7.500 7.500 0 1 0 9.500 9.500z"/>';
  const flakes = '<path class="ice" d="M8 17.500v3M6.700 19h2.600M15 17.500v3M13.700 19h2.600"/>';
  const drops = '<path class="ice" d="M8.500 17l-1 3M12.500 17l-1 3M16.500 17l-1 3"/>';
  let g;
  if (/thunder/.test(t)) g = high + '<path class="sun" d="M12.500 15l-2 3h3l-2 3"/>';
  else if (/snow|flurr|sleet|wintry|blizzard/.test(t)) g = high + flakes;
  else if (/rain|shower|drizzle/.test(t)) g = high + drops;
  else if (/fog|haze|smoke|mist/.test(t)) g = '<path d="M4 8h16M6 12h12M4 16h16"/>';
  else if (/partly|mostly (sunny|clear)|few clouds/.test(t)) g = '<g transform="translate(6 -4) scale(.75)">' + (day ? sun : moon) + '</g><path fill="#19231e" d="M7 20h9a3.600 3.600 0 0 0 .3-7.200A5.300 5.300 0 0 0 6.200 13.500 3.300 3.300 0 0 0 7 20z"/>';
  else if (/sunny|clear|fair|frost/.test(t)) g = day ? sun : moon;
  else g = cloud;
  return '<svg class="wx" viewBox="0 0 24 24">' + g + "</svg>";
}
