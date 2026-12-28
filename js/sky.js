"use strict";
// Sun and moon for Missoula, worked out on the frame itself so they never depend on the network.
const SKY = { lat: 46.8721, lon: -113.9940 };
const RAD = Math.PI / 180;

// Sunrise and sunset (NOAA method): the sun's upper edge at the horizon, with normal refraction.
function sunTimes(date) {
  const noon = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), 12) - SKY.lon / 15 * 36e5;
  const event = sign => {
    let t = noon;
    for (let k = 0; k < 3; k++) {
      const c = (t / 864e5 + 2440587.5 - 2451545) / 36525;
      const L = 280.46646 + c * 36000.76983, M = (357.52911 + c * 35999.05029) * RAD, e = .016708634 - c * .000042037;
      const C = (1.914602 - c * .004817) * Math.sin(M) + .019993 * Math.sin(2 * M) + .000289 * Math.sin(3 * M);
      const lam = (L + C - .00569 - .00478 * Math.sin((125.04 - 1934.136 * c) * RAD)) * RAD;
      const eps = (23.439291 - .0130042 * c + .00256 * Math.cos((125.04 - 1934.136 * c) * RAD)) * RAD;
      const dec = Math.asin(Math.sin(eps) * Math.sin(lam)), y = Math.tan(eps / 2) ** 2, L2 = 2 * L * RAD;
      const eot = 4 / RAD * (y * Math.sin(L2) - 2 * e * Math.sin(M) + 4 * e * y * Math.sin(M) * Math.cos(L2) - y * y / 2 * Math.sin(2 * L2) - 1.25 * e * e * Math.sin(2 * M));
      const ha = Math.acos(Math.cos(90.833 * RAD) / (Math.cos(SKY.lat * RAD) * Math.cos(dec)) - Math.tan(SKY.lat * RAD) * Math.tan(dec)) / RAD;
      t = noon + (sign * ha * 4 - eot) * 6e4;
    }
    return t;
  };
  return { rise: event(-1), set: event(1) };
}

// Angle from new moon (0) through full (180), with the main lunar terms.
function moonAngle(t) {
  const d = t / 864e5 + 2440587.5 - 2451545, D = (297.85 + 12.19074912 * d) * RAD, M = (357.529 + .98560028 * d) * RAD,
    N = (134.963 + 13.06499295 * d) * RAD, F = (93.272 + 13.22935024 * d) * RAD;
  const a = D / RAD + 6.289 * Math.sin(N) + 1.274 * Math.sin(2 * D - N) + .658 * Math.sin(2 * D) + .214 * Math.sin(2 * N) - .186 * Math.sin(M) - .114 * Math.sin(2 * F)
    - 1.915 * Math.sin(M) - .02 * Math.sin(2 * M);
  return ((a % 360) + 360) % 360;
}
function moon(date) {
  const at = h => moonAngle(new Date(date.getFullYear(), date.getMonth(), date.getDate(), h).getTime());
  const start = at(0), end = at(24), now = moonAngle(date.getTime());
  // A main phase is named on the calendar day it happens.
  const main = [["New moon", 0], ["First quarter", 90], ["Full moon", 180], ["Last quarter", 270]].find(([, a]) => a ? start < a && end >= a : end < start);
  const name = main ? main[0] : now < 90 ? "Waxing crescent" : now < 180 ? "Waxing gibbous" : now < 270 ? "Waning gibbous" : "Waning crescent";
  return { name, angle: now, lit: Math.round((1 - Math.cos(now * RAD)) * 50) };
}
function moonIcon(angle) {
  const r = 20, right = angle < 180, k = Math.cos(angle * RAD), rx = Math.abs(k) * r;
  // Lit edge on one side, then the curved shadow line back up.
  const path = "M24 4A20 20 0 0 " + (right ? 1 : 0) + " 24 44A" + rx.toFixed(1) + " 20 0 0 " + ((k > 0) === right ? 0 : 1) + " 24 4z";
  return '<svg class="moon" viewBox="0 0 48 48"><circle cx="24" cy="24" r="' + r + '"/><path d="' + path + '"/></svg>';
}

function skyCard() {
  const d = new Date(), s = sunTimes(d), y = sunTimes(new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1)), m = moon(d);
  const min = Math.round((s.set - s.rise) / 6e4), diff = Math.round((s.set - s.rise - y.set + y.rise) / 1000), a = Math.abs(diff);
  const change = a < 5 ? "Daylight" : "Daylight " + (diff > 0 ? "+" : "−") + (a < 60 ? a + " sec" : Math.floor(a / 60) + " min" + (a % 60 ? " " + a % 60 + " s" : ""));
  const sun = up => '<svg class="wx" viewBox="0 0 24 24"><g class="sun"><path d="M6.500 17a5.500 5.500 0 0 1 11 0M3 17h1.500M19.500 17H21M5.600 10.600l1.100 1.100M18.400 10.600l-1.100 1.100"/></g><path d="M3 21h18M12 ' + (up ? "8V2.500M9.500 5L12 2.500 14.500 5" : "2.500V8M9.500 5.500L12 8l2.500-2.500") + '"/></svg>';
  const cell = (icon, label, value) => "<div>" + icon + '<p><span class="soft">' + label + "</span><b>" + value + "</b></p></div>";
  return '<div class="panel sky num">' + cell(sun(true), "Sunrise", timeOf(s.rise + 3e4)) + cell(sun(false), "Sunset", timeOf(s.set + 3e4)) +
    cell("", change, Math.floor(min / 60) + " h " + min % 60 + " min") + cell(moonIcon(m.angle), m.lit + "% lit", m.name) + "</div>";
}
