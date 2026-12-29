"use strict";
// Hold a row in the stock list until it lifts, then drag it to a new place. A quick swipe still scrolls and a tap still opens the chart.
const reorder = (() => {
  const HOLD_MS = 450, SLOP = 10, EDGE = 80;      // px a finger may wander while holding; px from the list's ends where it scrolls itself
  let held = null, drag = null;
  const box = $("markets");

  function letGo() { if (held) clearTimeout(held.timer); held = null; }

  function lift() {
    const { row, list, y, top } = held;
    held = null;
    if (!row.isConnected || Math.abs(list.scrollTop - top) > 2) return;
    const rows = [...list.querySelectorAll("button")], at = rows.map(r => ({ top: r.offsetTop, h: r.offsetHeight })), from = rows.indexOf(row);
    const step = from + 1 < rows.length ? at[from + 1].top - at[from].top : at[from].top - at[from - 1].top;
    drag = { row, list, rows, at, from, to: from, step, startY: y, y, scroll: list.scrollTop, moved: false };
    list.classList.add("sorting");
    row.classList.add("lifted");
    requestAnimationFrame(follow);
  }

  // Every frame, not only when the finger moves: the list keeps scrolling while the row is held at an end.
  function follow() {
    if (!drag) return;
    const { list } = drag, b = list.getBoundingClientRect();
    if (drag.moved) {
      const up = b.top + EDGE - drag.y, down = drag.y - (b.bottom - EDGE);
      if (up > 0) list.scrollTop -= Math.min(up, EDGE) / 6;
      else if (down > 0) list.scrollTop += Math.min(down, EDGE) / 6;
    }
    place();
    requestAnimationFrame(follow);
  }

  // Puts the held row under the finger and slides the others out of its way.
  function place() {
    const { row, list, rows, at, from, step } = drag, last = at[at.length - 1];
    const want = drag.y - drag.startY + list.scrollTop - drag.scroll;
    const by = Math.max(at[0].top - at[from].top, Math.min(last.top + last.h - at[from].top - at[from].h, want));
    const top = at[from].top + by, bottom = top + at[from].h, middle = i => at[i].top + at[i].h / 2;
    let to = from;
    while (to + 1 < rows.length && bottom > middle(to + 1)) to++;
    if (to === from) while (to > 0 && top < middle(to - 1)) to--;
    drag.to = to;
    rows.forEach((r, i) => {
      if (r !== row) r.style.transform = i > from && i <= to ? "translateY(" + -step + "px)" : i < from && i >= to ? "translateY(" + step + "px)" : "";
    });
    row.style.transform = "translateY(" + by + "px)";
  }

  function drop(keep) {
    place();
    const d = drag;
    drag = null;
    if (keep && d.to !== d.from) {
      const order = d.rows.map(r => r.dataset.quote);
      order.splice(d.to, 0, order.splice(d.from, 1)[0]);
      saveMarketOrder(order);
    } else if (keep && !d.moved) marketPick = d.row.dataset.quote;      // a slow tap
    renderMarkets(true);
  }

  box.addEventListener("touchstart", e => {
    letGo();
    if (drag) return;
    const row = e.touches.length === 1 && e.target.closest(".mklist button"), t = e.touches[0];
    if (!row || row.parentNode.querySelectorAll("button").length < 2) return;
    const list = row.parentNode;
    held = { row, list, x: t.clientX, y: t.clientY, top: list.scrollTop, timer: setTimeout(lift, HOLD_MS) };
  }, { passive: true });
  box.addEventListener("touchmove", e => {
    const t = e.touches[0];
    if (held && Math.hypot(t.clientX - held.x, t.clientY - held.y) > SLOP) letGo();
    if (!drag) return;
    e.preventDefault();      // or the list would scroll under the finger
    drag.y = t.clientY;
    if (Math.abs(drag.y - drag.startY) > SLOP) drag.moved = true;
  }, { passive: false });
  box.addEventListener("touchend", e => { letGo(); if (drag) { e.preventDefault(); drop(true); } });      // no tap after a drop
  box.addEventListener("touchcancel", () => { letGo(); if (drag) drop(false); });
  return { busy: () => !!drag };
})();
