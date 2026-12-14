// drag.js (FE-2): drag and drop with Pointer Events (mouse, touch, pen), tap-to-wear,
// drag-off-to-remove and keyboard activation for the tray. See docs/CONTRACT.md.
//
//   import { initDrag } from "./drag.js";
//   const drag = initDrag({ stage, tray, outfit, items });   // later: drag.destroy()
//
// Events dispatched on `document` (FE-3's fx.js listens):
//   dressup:pick    {itemId}                 a drag started (from the tray or off the doll)
//   dressup:drop    {itemId, onDoll, x, y}   a drag ended (x, y = client px of the finger)
//   dressup:dragout {category}               a worn item was dragged off the doll and removed
//
// Classes this module toggles (FE-1 may style them, nothing depends on them):
//   #stage.drop-target-active   while a dragged item is over the doll
//   html.is-dragging            while any drag is in progress (e.g. cursor: grabbing)
//   .worn-item.is-drag-source   the worn item being dragged off (also hidden inline)
//   .drag-ghost                 the floating copy that follows the finger (on <body>)

export const DRAG_THRESHOLD_PX = 8;     // movement before a press becomes a drag
export const TAP_MAX_MS = Infinity;     // any press that never moved is a tap (little ones press and hold)
export const DOLL_HIT_GROW = 0.15;      // doll hit area grows by 15% (toddlers are imprecise)
export const MIN_GHOST_PX = 56;         // never make the ghost smaller than this
const LIFT_SCALE = 1.1;
const FLY_MS = 280;
const BACK_MS = 320;
const PUFF_MS = 260;
const FADE_MS = 120;                    // reduced motion
const DOLL_VIEWBOX = [0, 0, 300, 600];
const SVG_NS = "http://www.w3.org/2000/svg";
const STYLE_ID = "drag-js-defaults";

// ---------------------------------------------------------------- pure helpers

/** True when (x, y) is inside rect ({left, top, width, height} or {left,top,right,bottom}) grown by pad px on every side. */
export function isInsideRect(x, y, rect, pad = 0) {
  if (!rect) return false;
  const right = rect.right ?? rect.left + rect.width;
  const bottom = rect.bottom ?? rect.top + rect.height;
  return x >= rect.left - pad && x <= right + pad && y >= rect.top - pad && y <= bottom + pad;
}

/** Grow a rect by `frac` of its size in total (half on each side). Returns {left, top, width, height, right, bottom}. */
export function expandRect(rect, frac = DOLL_HIT_GROW) {
  // accept {left, top, width, height} and {left, top, right, bottom}
  if (!(rect.width >= 0) && Number.isFinite(rect.right)) rect = { ...rect, width: rect.right - rect.left };
  if (!(rect.height >= 0) && Number.isFinite(rect.bottom)) rect = { ...rect, height: rect.bottom - rect.top };
  const dx = (rect.width * frac) / 2;
  const dy = (rect.height * frac) / 2;
  const left = rect.left - dx;
  const top = rect.top - dy;
  const width = rect.width + 2 * dx;
  const height = rect.height + 2 * dy;
  return { left, top, width, height, right: left + width, bottom: top + height };
}

/**
 * Map a box [x, y, w, h] in the doll's user units to screen (client) px using an SVG CTM
 * ({a, b, c, d, e, f}, as from svg.getScreenCTM()). Assumes no rotation (b = c = 0 in practice).
 */
export function thumbToScreenRect(thumb, ctm) {
  const [x, y, w, h] = thumb;
  const { a = 1, b = 0, c = 0, d = 1, e = 0, f = 0 } = ctm || {};
  const left = a * x + c * y + e;
  const top = b * x + d * y + f;
  const width = Math.abs(w * a);
  const height = Math.abs(h * d);
  return { left, top, width, height, right: left + width, bottom: top + height };
}

/** Pixels per doll unit from a CTM (uniform scale assumed, falls back to 1). */
export function pxPerUnit(ctm) {
  const s = ctm ? Math.hypot(ctm.a, ctm.b) : 0;
  return s > 0 && Number.isFinite(s) ? s : 1;
}

/** Ghost size in px for an item thumb at a given doll scale, never smaller than minPx on its long side. */
export function ghostSize(thumb, scale, minPx = MIN_GHOST_PX) {
  let w = thumb[2] * scale;
  let h = thumb[3] * scale;
  const long = Math.max(w, h);
  if (long > 0 && long < minPx) { const k = minPx / long; w *= k; h *= k; }
  return { width: w, height: h };
}

/** True once the pointer moved further than threshold px from where it went down. */
export function passedThreshold(x0, y0, x, y, threshold = DRAG_THRESHOLD_PX) {
  return Math.hypot(x - x0, y - y0) > threshold;
}

/** Ghost transform: centre at (cx, cy) for a w x h box, with rotation (deg) and scale. */
export function ghostTransform(cx, cy, w, h, rotate = 0, scale = 1) {
  return `translate3d(${(cx - w / 2).toFixed(2)}px, ${(cy - h / 2).toFixed(2)}px, 0) rotate(${rotate.toFixed(2)}deg) scale(${scale.toFixed(4)})`;
}

// ---------------------------------------------------------------- main

export function initDrag({ stage, tray, outfit, items = [] } = {}) {
  if (!stage || !tray || !outfit) throw new Error("initDrag needs stage, tray and outfit");
  const doc = stage.ownerDocument || document;
  const win = doc.defaultView || window;
  const byId = new Map(items.map((it) => [it.id, it]));
  const ghosts = new Set();          // every ghost element alive (dragging or animating out)
  const timers = new Set();
  const ac = new AbortController();  // one signal removes every listener in destroy()
  const on = (target, type, fn, opts = {}) => target.addEventListener(type, fn, { ...opts, signal: ac.signal });
  let g = null;                      // the active gesture, or null
  let destroyed = false;

  injectDefaultStyles(doc);

  const reducedMotion = () => !!win.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const dollSvg = () => stage.querySelector("#doll") || stage.querySelector("svg");
  const dollCtm = () => { try { return dollSvg()?.getScreenCTM() || null; } catch { return null; } };
  const emit = (name, detail) => doc.dispatchEvent(new CustomEvent(name, { detail }));

  function dollHitRect() {
    const ctm = dollCtm();
    let r = null;
    if (ctm) r = thumbToScreenRect(viewBoxOf(dollSvg()), ctm);
    if (!r || !(r.width > 0)) r = dollSvg()?.getBoundingClientRect() || stage.getBoundingClientRect();
    return expandRect(r, DOLL_HIT_GROW);
  }

  // Taking a worn item off should only need a fling past the doll herself, not past the whole padded stage.
  function dollBodyRect() {
    const body = dollSvg()?.querySelector("#doll-body");
    const r = body?.getBoundingClientRect();
    return r && r.width > 0 ? expandRect(r, 0.05) : dollHitRect();
  }

  function overDoll(x, y) {
    const r = g?.kind === "worn" ? dollBodyRect() : dollHitRect();
    if (isInsideRect(x, y, r)) return true;
    // the ghost is lifted above a finger: let its centre count too
    return !!g?.ghost && isInsideRect(x + g.offX, y + g.offY, r);
  }

  // ------------------------------------------------------------ pointer handling

  function onPointerDown(e, kind) {
    if (destroyed || g) return;                       // one pointer at a time
    if (e.isPrimary === false && e.pointerType !== "mouse") return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const sel = kind === "tray" ? ".item[data-item-id]" : ".worn-item[data-item-id]";
    const el = e.target.closest?.(sel);
    const root = kind === "tray" ? tray : stage;
    if (!el || !root.contains(el)) return;
    const itemId = el.getAttribute("data-item-id");
    const item = byId.get(itemId);
    if (!item) return;
    e.preventDefault();                               // no text selection, no native drag, no focus steal
    try { el.setPointerCapture(e.pointerId); } catch { /* element may be detached */ }
    g = {
      kind, el, item, itemId,
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t0: performance.now(),
      dragging: false, ghost: null, w: 0, h: 0, offX: 0, offY: 0,
      tilt: 0, lastX: e.clientX, raf: 0, over: false,
    };
  }

  function onPointerMove(e) {
    if (!g || e.pointerId !== g.pointerId) return;
    g.x = e.clientX; g.y = e.clientY;
    if (!g.dragging) {
      if (!passedThreshold(g.x0, g.y0, g.x, g.y)) return;
      // A finger swipe along the tray's own scroll direction scrolls the tray instead of dragging.
      if (g.kind === "tray" && g.pointerType !== "mouse" && isTrayScrollSwipe(g)) {
        try { g.el.releasePointerCapture?.(g.pointerId); } catch { /* ignore */ }
        g = null;
        return;
      }
      startDrag();
    }
    if (e.cancelable) e.preventDefault();
    scheduleFrame();
  }

  function isTrayScrollSwipe(gesture) {
    const dx = Math.abs(gesture.x - gesture.x0), dy = Math.abs(gesture.y - gesture.y0);
    const ta = win.getComputedStyle?.(gesture.el).touchAction || "";
    if (/pan-x/.test(ta) && tray.scrollWidth > tray.clientWidth + 2) return dx > dy;
    if (/pan-y/.test(ta) && tray.scrollHeight > tray.clientHeight + 2) return dy > dx;
    return false;
  }

  function onPointerUp(e) {
    if (!g || e.pointerId !== g.pointerId) return;
    g.x = e.clientX; g.y = e.clientY;
    if (e.cancelable) e.preventDefault();
    const gesture = g;
    if (!gesture.dragging) {
      endGesture();
      if (performance.now() - gesture.t0 <= TAP_MAX_MS) tap(gesture);
      return;
    }
    finishDrag(gesture, overDoll(gesture.x, gesture.y));
  }

  function onCancel(e) {
    if (!g || (e && e.pointerId !== undefined && e.pointerId !== g.pointerId)) return;
    cancelGesture();
  }

  function onLostCapture(e) {
    if (!g || e.pointerId !== g.pointerId) return;
    // If the pressed element was re-rendered away, keep going: move/up still reach window.
    if (!g.el.isConnected) return;
    // pointerup also causes lostpointercapture, but by then g is already null.
    cancelGesture();
  }

  function tap(gesture) {
    if (gesture.kind === "tray") outfit.toggle(gesture.itemId);
    else outfit.remove(categoryOf(gesture));
  }

  function categoryOf(gesture) {
    return gesture.item?.category || gesture.el.closest?.(".slot")?.getAttribute("data-slot");
  }

  // ------------------------------------------------------------ drag lifecycle

  function startDrag() {
    g.dragging = true;
    const ctm = dollCtm();
    const scale = pxPerUnit(ctm);
    const thumb = validThumb(g.item.thumb);
    const { width, height } = ghostSize(thumb, scale);
    g.w = width; g.h = height;
    if (g.kind === "worn") {
      // start exactly over the worn item so nothing jumps
      const r = ctm ? thumbToScreenRect(thumb, ctm) : g.el.getBoundingClientRect();
      g.offX = r.left + r.width / 2 - g.x0;
      g.offY = r.top + r.height / 2 - g.y0;
      g.el.classList.add("is-drag-source");
      g.prevOpacity = g.el.style.opacity;
      g.el.style.opacity = "0";
    } else {
      g.offX = 0;
      // lift the ghost above a finger so the child can see it
      g.offY = g.pointerType === "mouse" ? 0 : -Math.min(g.h * 0.3, 60);
    }
    g.ghost = makeGhost(g.item, thumb, g.w, g.h);
    g.ghost.style.transform = ghostTransform(g.x0 + g.offX, g.y0 + g.offY, g.w, g.h, 0, 1);
    doc.documentElement.classList.add("is-dragging");
    emit("dressup:pick", { itemId: g.itemId });
  }

  function scheduleFrame() {
    if (!g || g.raf) return;
    g.raf = win.requestAnimationFrame(frame);
  }

  function frame() {
    if (!g) return;
    g.raf = 0;
    if (!g.ghost) return;
    const rm = reducedMotion();
    const vx = g.x - g.lastX;
    g.lastX = g.x;
    const target = rm ? 0 : clamp(-4 + vx * 0.6, -10, 10);   // gentle tilt that follows the motion
    g.tilt += (target - g.tilt) * 0.35;
    g.ghost.style.transform = ghostTransform(g.x + g.offX, g.y + g.offY, g.w, g.h, g.tilt, LIFT_SCALE);
    setOver(overDoll(g.x, g.y));
    if (Math.abs(target - g.tilt) > 0.2) scheduleFrame();      // settle the tilt when the finger rests
  }

  function setOver(over) {
    if (!g || g.over === over) return;
    g.over = over;
    stage.classList.toggle("drop-target-active", over);
  }

  function finishDrag(gesture, onDoll) {
    const { ghost, itemId, kind, x, y } = gesture;
    const cx = x + gesture.offX, cy = y + gesture.offY;
    endGesture({ keepGhost: true });
    const category = categoryOf(gesture);
    if (kind === "tray") {
      if (onDoll) {
        outfit.wear(itemId);
        flyToDoll(ghost, gesture);
      } else {
        flyBack(ghost, gesture);
      }
    } else if (onDoll) {
      // dropped back on the doll: keep it, settle the ghost onto its spot
      flyToDoll(ghost, gesture);
    } else {
      // only take it off if it is still the item being worn (the outfit may have changed mid-drag)
      if (typeof outfit.isWorn !== "function" || outfit.isWorn(itemId)) outfit.remove(category);
      puff(ghost, gesture, cx, cy);
    }
    emit("dressup:drop", { itemId, onDoll, x, y });
    if (kind === "worn" && !onDoll) emit("dressup:dragout", { category });
  }

  function cancelGesture() {
    const gesture = g;
    if (!gesture) return;
    if (!gesture.dragging) { endGesture(); return; }
    endGesture({ keepGhost: true });
    // never lose anything on a cancel: tray items float home, worn items stay worn
    if (gesture.kind === "tray") flyBack(gesture.ghost, gesture);
    else flyToDoll(gesture.ghost, gesture);
  }

  /** Reset shared state. The ghost is removed unless keepGhost (then an exit animation owns it). */
  function endGesture({ keepGhost = false } = {}) {
    const gesture = g;
    if (!gesture) return;
    g = null;
    if (gesture.raf) win.cancelAnimationFrame(gesture.raf);
    try { if (gesture.el.hasPointerCapture?.(gesture.pointerId)) gesture.el.releasePointerCapture(gesture.pointerId); } catch { /* ignore */ }
    stage.classList.remove("drop-target-active");
    doc.documentElement.classList.remove("is-dragging");
    if (gesture.ghost && !keepGhost) removeGhost(gesture.ghost);
    if (gesture.kind === "worn" && gesture.dragging && !keepGhost) restoreSource(gesture);
  }

  function restoreSource(gesture) {
    gesture.el.classList.remove("is-drag-source");
    gesture.el.style.opacity = gesture.prevOpacity || "";
  }

  // ------------------------------------------------------------ ghost + exit animations

  function makeGhost(item, thumb, w, h) {
    const el = doc.createElement("div");
    el.className = "drag-ghost";
    el.setAttribute("aria-hidden", "true");
    el.dataset.itemId = item.id;
    Object.assign(el.style, {
      position: "fixed", left: "0", top: "0", width: `${w}px`, height: `${h}px`,
      pointerEvents: "none", zIndex: "10000", transformOrigin: "50% 50%", willChange: "transform, opacity",
      filter: "drop-shadow(0 10px 10px rgba(80, 40, 90, 0.28))", margin: "0", padding: "0",
      userSelect: "none", webkitUserSelect: "none",
    });
    const svg = doc.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", thumb.join(" "));
    svg.setAttribute("width", "100%");
    svg.setAttribute("height", "100%");
    svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    svg.setAttribute("overflow", "visible");
    svg.style.display = "block";
    svg.innerHTML = item.svg || "";
    el.appendChild(svg);
    doc.body.appendChild(el);
    ghosts.add(el);
    return el;
  }

  function removeGhost(el) {
    ghosts.delete(el);
    el.remove();
  }

  /** Animate el from its current transform to `to`, then call done. Always finishes (timer fallback). */
  function animateOut(el, to, opacity, ms, easing, done) {
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      timers.delete(timer);
      win.clearTimeout(timer);
      removeGhost(el);
      done?.();
    };
    const timer = win.setTimeout(finish, ms + 250);
    timers.add(timer);
    if (typeof el.animate !== "function" || ms <= 0) { finish(); return; }
    try {
      const a = el.animate(
        [{ transform: el.style.transform, opacity: 1 }, { transform: to, opacity }],
        { duration: ms, easing, fill: "forwards" },
      );
      a.onfinish = finish;
      a.oncancel = finish;
    } catch { finish(); }
  }

  function quickFade(el, done) {
    animateOut(el, el.style.transform, 0, FADE_MS, "linear", done);
  }

  function wornEl(itemId) {
    return stage.querySelector(`.worn-item[data-item-id="${cssEscape(itemId)}"]`);
  }

  function flyToDoll(ghost, gesture) {
    const { itemId, w, h } = gesture;
    // hide the freshly worn item until the ghost lands on it
    let landing = wornEl(itemId);
    if (landing === gesture.el) landing = null;       // a worn drag: restoreSource() handles it
    const prev = landing?.style.opacity || "";
    if (landing) landing.style.opacity = "0";
    const reveal = () => {
      if (gesture.kind === "worn") restoreSource(gesture);
      if (landing) landing.style.opacity = prev;
    };
    if (reducedMotion()) { reveal(); quickFade(ghost); return; }
    const ctm = dollCtm();
    const r = ctm ? thumbToScreenRect(validThumb(gesture.item.thumb), ctm) : null;
    if (!r) { reveal(); quickFade(ghost); return; }
    const s = r.width / w || 1;
    animateOut(ghost, ghostTransform(r.left + r.width / 2, r.top + r.height / 2, w, h, 0, s), 1,
      FLY_MS, "cubic-bezier(.2,.9,.3,1.2)", reveal);
  }

  function flyBack(ghost, gesture) {
    if (reducedMotion()) { quickFade(ghost); return; }
    const card = tray.querySelector(`.item[data-item-id="${cssEscape(gesture.itemId)}"]`);
    const r = card?.getBoundingClientRect();
    if (!r || !r.width) { quickFade(ghost); return; }
    const s = Math.min(r.width / gesture.w, r.height / gesture.h) * 0.8;
    animateOut(ghost, ghostTransform(r.left + r.width / 2, r.top + r.height / 2, gesture.w, gesture.h, 0, s), 0,
      BACK_MS, "cubic-bezier(.3,.7,.4,1)");
  }

  function puff(ghost, gesture, cx, cy) {
    // main.js normally re-renders the slot (removing the element); restore it in case it did not
    const done = () => restoreSource(gesture);
    if (reducedMotion()) { quickFade(ghost, done); return; }
    animateOut(ghost, ghostTransform(cx, cy, gesture.w, gesture.h, 0, 1.45), 0, PUFF_MS, "ease-out", done);
  }

  // ------------------------------------------------------------ keyboard + misc

  function onTrayClick(e) {
    // Only keyboard / assistive activation (detail === 0); pointer taps are handled on pointerup.
    if (e.detail !== 0) return;
    const el = e.target.closest?.(".item[data-item-id]");
    if (!el || !tray.contains(el) || !byId.has(el.getAttribute("data-item-id"))) return;
    outfit.toggle(el.getAttribute("data-item-id"));
  }

  const prevent = (e) => { if (e.cancelable) e.preventDefault(); };
  // Only block touch scrolling once a real drag has started, so a swipe on the tray can still scroll it.
  const preventWhileActive = (e) => { if (g?.dragging && e.cancelable) e.preventDefault(); };

  on(tray, "pointerdown", (e) => onPointerDown(e, "tray"));
  on(stage, "pointerdown", (e) => onPointerDown(e, "worn"));
  on(win, "pointermove", onPointerMove, { passive: false });
  on(win, "pointerup", onPointerUp, { passive: false });
  on(win, "pointercancel", onCancel);
  on(doc, "lostpointercapture", onLostCapture, { capture: true });
  on(win, "blur", () => cancelGesture());
  on(doc, "keydown", (e) => { if (e.key === "Escape" && g) { e.preventDefault(); cancelGesture(); } });
  on(doc, "visibilitychange", () => { if (doc.hidden) cancelGesture(); });
  on(doc, "touchmove", preventWhileActive, { passive: false });   // belt and braces against scrolling
  on(tray, "click", onTrayClick);
  for (const t of [stage, tray]) {
    on(t, "contextmenu", prevent);
    on(t, "dragstart", prevent);
    on(t, "selectstart", prevent);
  }
  on(win, "resize", () => { if (g?.dragging) scheduleFrame(); });

  return {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (g) { const gesture = g; endGesture(); if (gesture.kind === "worn" && gesture.dragging) restoreSource(gesture); }
      ac.abort();
      for (const t of timers) win.clearTimeout(t);
      timers.clear();
      for (const el of [...ghosts]) removeGhost(el);
      stage.classList.remove("drop-target-active");
      doc.getElementById(STYLE_ID)?.remove();
    },
  };
}

// ---------------------------------------------------------------- internals

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

function validThumb(t) {
  return Array.isArray(t) && t.length === 4 && t.every(Number.isFinite) && t[2] > 0 && t[3] > 0 ? t : DOLL_VIEWBOX;
}

function viewBoxOf(svg) {
  const vb = svg?.viewBox?.baseVal;
  return vb && vb.width > 0 ? [vb.x, vb.y, vb.width, vb.height] : DOLL_VIEWBOX;
}

function cssEscape(s) {
  return globalThis.CSS?.escape ? CSS.escape(s) : String(s).replace(/["\\]/g, "\\$&");
}

/** Zero-specificity defaults so touch drags never scroll; FE-1's CSS overrides them freely. */
function injectDefaultStyles(doc) {
  if (doc.getElementById(STYLE_ID)) return;
  const st = doc.createElement("style");
  st.id = STYLE_ID;
  st.textContent = `
:where(#stage), :where(#tray .item) { touch-action: none; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
:where(html.is-dragging), :where(html.is-dragging) * { cursor: grabbing; }`;
  doc.head.appendChild(st);
}

/** main.js checks this: drag.js already toggles tray items on keyboard activation (click with detail 0). */
export const handlesKeyboard = true;
