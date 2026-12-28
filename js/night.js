"use strict";
// The screen goes dark in the evening and stays dark until someone taps it, so it stays off on days nobody is in.
const DARK_AT = 18.5;                      // 6:30 PM, in hours
const DAY_FROM = 4;                        // from 4 AM, one tap keeps the screen on until DARK_AT
const EVENING_MS = 10 * 60 * 1000;         // a tap after DARK_AT keeps it on this long after the last touch

function shouldBeDark(now, touched, wokenDay) {
  const h = now.getHours() + now.getMinutes() / 60;
  if (h >= DAY_FROM && h < DARK_AT) return wokenDay !== isoDay(now);
  return !touched || now - touched > EVENING_MS;
}

let realTouch = 0;                         // last touch since the page loaded
document.addEventListener("pointerdown", () => {
  const now = new Date(), h = now.getHours() + now.getMinutes() / 60;
  realTouch = Date.now();
  if (h >= DAY_FROM && h < DARK_AT) localStorage.setItem("wokenDay", isoDay(now));   // kept through reloads
}, { capture: true, passive: true });

function checkNight() {
  const dark = shouldBeDark(new Date(), realTouch, localStorage.getItem("wokenDay")), el = $("night");
  if (dark === !el.hidden) return;
  el.hidden = !dark;
  if (dark && tab !== "home") goHome();
  if (!dark) loadData();
}
// Wait a moment before lifting the cover, so the waking tap does not also press what is underneath.
["pointerup", "pointercancel"].forEach(t => $("night").addEventListener(t, () => setTimeout(checkNight, 300)));
