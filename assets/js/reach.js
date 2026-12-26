// Outreach reach map: a world map you can drag and zoom, with a pin for every team and event.
// Far out it shows our own simple land shapes; zoom in and a real street map (streets.js) fades in under the pins.
// Pins that would overlap merge into one numbered pin; tap it to zoom in on them.
// Used on the Outreach page, and by the website editor (with draggable pins).
// Pins live in assets/data/reach-pins.json: [{ id, k, name, place, date, lat, lon }]
//   k is "c" (team connect), "m" (team we mentored), "w" (workshop or visit) or "a" (app download)

export const KINDS = { c: "Team connect", m: "Team we mentored", w: "Workshop or visit", a: "App download" };
// Web Mercator, the projection every street map uses, so the land, the streets and the pins line up.
// 1000 units wide, latitude 84 to -58 (no Antarctica)
const W = 1000, LAT0 = 84, LAT1 = -58;
const mercY = (lat) => W * (0.5 - Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / (2 * Math.PI));
const TOP = mercY(LAT0), H = mercY(LAT1) - TOP;
// the part of the world that has to fit on screen when zoomed right out (the far north and south can be dragged to)
const VIEW_TOP = mercY(75) - TOP, VIEW_BOTTOM = mercY(-50) - TOP;
export const project = (lat, lon) => ({ x: (lon + 180) / 360 * W, y: mercY(Math.max(LAT1, Math.min(LAT0, lat))) - TOP });
const unproject = (x, y) => ({ lat: Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + TOP) / W))) * 180 / Math.PI, lon: x / W * 360 - 180 });
const NS = "http://www.w3.org/2000/svg";
const PIN = "M0 0C-1.6-5.2-9-9.8-9-17a9 9 0 1 1 18 0c0 7.2-7.4 11.8-9 17z";
const MERGE = 30; // merge pins closer than this many pixels
// street map zoom levels: 5 is a state, 10 a city, 14 a neighbourhood, 17 single buildings
const STREETS_LOAD = 3.4, STREETS_FROM = 4.4, STREETS_FULL = 5.4, STREETS_MAX = 17;

// fetch JSON, retrying a few times if the network hiccups
export function getJSON(url, tries = 4) {
  return fetch(url, { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .catch((err) => tries > 0 ? new Promise((res) => setTimeout(res, 700)).then(() => getJSON(url, tries - 1)) : Promise.reject(err));
}

// box: the .rm-map element (an <svg> with .rm-land-g and .rm-pins inside, plus .rm-controls and .rm-hint)
// options: pins, onSelect(pin | null, list?), draggable(pin) => bool, onDrag(pin, lat, lon)
export function createMap(box, opts = {}) {
  const svg = box.querySelector("svg");
  const landG = svg.querySelector(".rm-land-g");
  const pinG = svg.querySelector(".rm-pins");
  const hint = box.querySelector(".rm-hint");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let pins = [], pts = [];
  let cw = 1, ch = 1, base = 1, view = { k: 1, x: 0, y: 0 }; // screen = map * base * k + (x, y)
  let anim = null, selected = null, dragged = false, dragPin = null;

  // The street map sits under the pins. It loads the first time someone zooms in. If it can't load,
  // the map keeps working with the land shapes and stops zooming where they turn into a plain colour.
  let streets = null, streetState = "off"; // off, loading, on, failed
  const streetsEl = document.createElement("div");
  streetsEl.className = "rm-streets"; streetsEl.setAttribute("aria-hidden", "true");
  box.insertBefore(streetsEl, svg);
  const credit = document.createElement("p");
  credit.className = "rm-credit"; credit.hidden = true;
  credit.innerHTML = '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">&copy; OpenMapTiles</a> <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">&copy; OpenStreetMap</a>';
  box.insertBefore(credit, svg.nextSibling);
  const level = (k) => Math.log2(W * base * k / 512);       // our zoom to street map zoom level
  const scaleFor = (z) => 512 * 2 ** z / (W * base);        // and back
  const maxK = () => streetState === "failed" ? opts.fallbackZoom || 40 : scaleFor(STREETS_MAX);
  const centre = () => { const m = toMap(cw / 2, ch / 2), ll = unproject(m.x, m.y); return [ll.lon, ll.lat]; };
  async function loadStreets() {
    streetState = "loading";
    try {
      const mod = await import("./streets.js");
      streets = await mod.createStreets(streetsEl, centre(), level(view.k));
      streetState = "on"; draw();
    } catch (err) {
      console.warn("Street map unavailable, using the simple map.", err);
      streetsEl.replaceChildren(); streetState = "failed";
      if (view.k > maxK()) zoomAt(maxK() / view.k);
    }
  }
  function drawStreets() {
    const z = level(view.k);
    if (streetState === "off" && z > STREETS_LOAD) loadStreets();
    const show = streetState === "on" ? Math.max(0, Math.min(1, (z - STREETS_FROM) / (STREETS_FULL - STREETS_FROM))) : 0;
    streetsEl.style.opacity = show;
    streetsEl.style.visibility = show ? "visible" : "hidden";
    landG.style.opacity = 1 - show;
    landG.style.display = show === 1 ? "none" : "";
    credit.hidden = !show;
    if (show) { streets.jumpTo({ center: centre(), zoom: z }); streets.redraw(); } // redraw now, so streets and pins move together
  }

  // land outlines load when the map comes near the screen
  let landLoaded = false;
  const loadLand = () => {
    if (landLoaded) return; landLoaded = true;
    getJSON(box.dataset.land).then((land) => {
      for (const id of ["world", "india"]) {
        const p = document.createElementNS(NS, "path");
        p.setAttribute("class", "rm-land");
        p.setAttribute("d", land[id]);
        landG.appendChild(p);
      }
      box.classList.add("ready");
    }).catch(() => { landLoaded = false; });
  };
  new IntersectionObserver(([e]) => e.isIntersecting && loadLand(), { rootMargin: "600px" }).observe(box);

  function fit() {
    const r = box.getBoundingClientRect();
    cw = Math.max(1, r.width); ch = Math.max(1, r.height);
    svg.setAttribute("viewBox", `0 0 ${cw} ${ch}`);
    base = Math.min(cw / W, ch / (VIEW_BOTTOM - VIEW_TOP));
  }
  // keep the map on screen, and centred when it is smaller than the box
  function clamp(v) {
    const mw = W * base * v.k, mh = H * base * v.k;
    const c = (lo, hi, val) => Math.min(hi, Math.max(lo, val));
    v.x = mw <= cw ? (cw - mw) / 2 : c(cw - mw, 0, v.x);
    v.y = mh <= ch ? (ch - mh) / 2 : c(ch - mh, 0, v.y);
    return v;
  }
  const worldView = () => clamp({ k: 1, x: 0, y: ch / 2 - (VIEW_TOP + VIEW_BOTTOM) / 2 * base });
  const toScreen = (p) => [p.x * base * view.k + view.x, p.y * base * view.k + view.y];
  const toMap = (sx, sy) => ({ x: (sx - view.x) / (base * view.k), y: (sy - view.y) / (base * view.k) });

  function draw() {
    landG.setAttribute("transform", `translate(${view.x} ${view.y}) scale(${base * view.k})`);
    drawStreets();
    // group pins that would overlap at this zoom; a pin that can be dragged always stands alone
    const all = pts.map((p, i) => ({ p, i, s: toScreen(p) }));
    const groups = [];
    for (const a of all) {
      const solo = opts.draggable && opts.draggable(pins[a.i]);
      const g = !solo && groups.find((g) => !g.solo && Math.hypot(g.s[0] - a.s[0], g.s[1] - a.s[1]) < MERGE);
      if (g) { g.items.push(a); const n = g.items.length; g.s = [(g.s[0] * (n - 1) + a.s[0]) / n, (g.s[1] * (n - 1) + a.s[1]) / n]; }
      else groups.push({ s: a.s.slice(), items: [a], solo });
    }
    const focusKey = document.activeElement && pinG.contains(document.activeElement) ? document.activeElement.dataset.key : null;
    pinG.replaceChildren();
    // draw the draggable pin last so it sits on top
    groups.sort((a, b) => a.solo - b.solo);
    for (const g of groups) {
      const one = g.items.length === 1, pin = pins[g.items[0].i];
      const key = g.items.map((a) => pins[a.i].id).join("-");
      const el = document.createElementNS(NS, "g");
      el.setAttribute("class", one ? `rm-pin k-${pin.k}${selected === pin.id ? " on" : ""}${g.solo ? " drag" : ""}` : "rm-pin rm-group");
      el.setAttribute("transform", `translate(${g.s[0].toFixed(1)} ${g.s[1].toFixed(1)})`);
      el.setAttribute("tabindex", "0");
      el.setAttribute("role", "button");
      el.dataset.key = key;
      el.setAttribute("aria-label", one ? `${pin.name || "New pin"}, ${pin.place || ""}` : `${g.items.length} places close together. Zoom in`);
      el.innerHTML = `<circle class="rm-hit" cx="0" cy="-15" r="17"/><ellipse class="rm-shadow" cx="0" cy="0" rx="5" ry="2"/><path class="rm-head" d="${PIN}"/>` +
        (one ? `<circle class="rm-eye" cx="0" cy="-17" r="3.4"/>` : `<text x="0" y="-12.6" text-anchor="middle">${g.items.length}</text>`);
      // a numbered pin zooms in at least 4 times per tap; pins on the same spot are listed instead
      const act = () => {
        if (one) return select(pin.id);
        const members = g.items.map((a) => pins[a.i]);
        const at = g.items.map((a) => a.p);
        const spread = Math.max(...at.map((p) => Math.hypot(p.x - at[0].x, p.y - at[0].y)));
        // would they still overlap at full zoom?
        if (spread * base * maxK() < MERGE * 1.5) {
          selected = null; draw(); opts.onSelect && opts.onSelect(null, members);
          zoomTo(members, Math.max(view.k, Math.min(maxK(), scaleFor(11))), Math.max(view.k, scaleFor(11)));
        } else zoomTo(members, view.k * 4);
      };
      el.addEventListener("click", (e) => { e.stopPropagation(); if (!dragged) act(); });
      el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); act(); } });
      if (g.solo) el.addEventListener("pointerdown", (e) => { dragPin = pin; e.stopPropagation(); startPointer(e); });
      pinG.appendChild(el);
      if (key === focusKey) el.focus({ preventScroll: true });
    }
    box.classList.toggle("zoomed", view.k > 1.05);
  }

  function select(id, quiet) {
    selected = id;
    draw();
    if (!quiet && opts.onSelect) opts.onSelect(pins.find((p) => p.id === id) || null);
  }

  function go(target) {
    target = clamp(target);
    cancelAnimationFrame(anim);
    if (reduced) { view = target; draw(); return; }
    const from = { ...view }, t0 = performance.now();
    const lk0 = Math.log(from.k), lk1 = Math.log(target.k); // zoom evenly
    const dur = Math.min(1500, 420 + 110 * Math.abs(lk1 - lk0)); // longer trips take longer
    const zooming = Math.abs(lk1 - lk0) > 0.01;
    const step = (now) => {
      const t = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - t, 3);
      const k = Math.exp(lk0 + (lk1 - lk0) * e);
      const m = t === 1 ? 1 : zooming ? (k - from.k) / (target.k - from.k) : e; // head straight for the target while zooming
      view = { k: t === 1 ? target.k : k, x: from.x + (target.x - from.x) * m, y: from.y + (target.y - from.y) * m };
      draw();
      if (t < 1) anim = requestAnimationFrame(step);
    };
    anim = requestAnimationFrame(step);
  }
  // zoom by a factor, keeping the point (sx, sy) on the screen still
  function zoomAt(f, sx = cw / 2, sy = ch / 2, smooth = true) {
    const k = Math.min(maxK(), Math.max(1, view.k * f)), r = k / view.k;
    const t = { k, x: sx - (sx - view.x) * r, y: sy - (sy - view.y) * r };
    if (smooth) go(t); else { view = clamp(t); draw(); }
  }
  // fit a set of pins on screen, with room for the pins themselves
  function zoomTo(list, minK = 1, limit = maxK()) {
    const ps = list.map((p) => project(p.lat, p.lon));
    if (!ps.length) return go(worldView());
    const xs = ps.map((p) => p.x), ys = ps.map((p) => p.y);
    const w = Math.max(1e-6, Math.max(...xs) - Math.min(...xs)), h = Math.max(1e-6, Math.max(...ys) - Math.min(...ys));
    const pad = 90;
    const k = Math.min(limit, maxK(), Math.max(minK, Math.min((cw - pad * 2) / (w * base), (ch - pad * 2) / (h * base))));
    const mx = (Math.max(...xs) + Math.min(...xs)) / 2, my = (Math.max(...ys) + Math.min(...ys)) / 2;
    go({ k, x: cw / 2 - mx * base * k, y: ch / 2 + 10 - my * base * k });
  }

  // buttons
  box.querySelectorAll("[data-zoom]").forEach((b) => b.addEventListener("click", () => {
    const z = b.dataset.zoom;
    if (z === "in") zoomAt(3);
    else if (z === "out") zoomAt(1 / 3);
    else if (z === "world") go(worldView());
    else if (z === "india") zoomTo(pins.filter((p) => p.lon > 68 && p.lon < 98 && p.lat > 6 && p.lat < 37), 1, 60);
  }));

  // mouse and touch: drag to move (or drag a draggable pin), pinch or Ctrl + scroll to zoom
  const ptrs = new Map();
  let startDist = 0, startK = 1, last = null;
  const local = (e) => { const r = svg.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  function startPointer(e) {
    if (e.button !== 0) return;
    const p = local(e);
    ptrs.set(e.pointerId, p);
    dragged = false; last = p;
    if (ptrs.size === 2) {
      dragPin = null;
      const [a, b] = [...ptrs.values()];
      startDist = Math.hypot(a[0] - b[0], a[1] - b[1]); startK = view.k;
    }
  }
  svg.addEventListener("pointerdown", (e) => { if (!ptrs.has(e.pointerId)) { dragPin = null; startPointer(e); } });
  svg.addEventListener("pointermove", (e) => {
    if (!ptrs.has(e.pointerId)) return;
    const prev = ptrs.get(e.pointerId), now = local(e);
    ptrs.set(e.pointerId, now);
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      cancelAnimationFrame(anim);
      zoomAt((startK * d / startDist) / view.k, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, false);
      dragged = true;
      return;
    }
    if (!dragged && Math.hypot(now[0] - last[0], now[1] - last[1]) < 4) return;
    if (!dragged) { dragged = true; svg.setPointerCapture(e.pointerId); box.classList.add("dragging"); }
    cancelAnimationFrame(anim);
    if (dragPin) {
      // the pin's tip follows the pointer
      const m = toMap(now[0], now[1]), ll = unproject(m.x, m.y);
      dragPin.lat = +Math.max(-58, Math.min(84, ll.lat)).toFixed(5);
      dragPin.lon = +(((ll.lon + 540) % 360) - 180).toFixed(5);
      const i = pins.indexOf(dragPin); pts[i] = project(dragPin.lat, dragPin.lon);
      draw();
      opts.onDrag && opts.onDrag(dragPin, dragPin.lat, dragPin.lon);
      return;
    }
    view = clamp({ ...view, x: view.x + now[0] - prev[0], y: view.y + now[1] - prev[1] });
    draw();
  });
  const up = (e) => {
    ptrs.delete(e.pointerId);
    if (!ptrs.size) { dragPin = null; box.classList.remove("dragging"); setTimeout(() => (dragged = false), 0); }
  };
  svg.addEventListener("pointerup", up);
  svg.addEventListener("pointercancel", up);
  svg.addEventListener("dblclick", (e) => { const p = local(e); zoomAt(2.5, p[0], p[1]); });
  let hintTimer = 0;
  if (hint && /Mac|iPhone|iPad/.test(navigator.platform)) hint.textContent = "Hold ⌘ and scroll to zoom";
  box.addEventListener("wheel", (e) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      cancelAnimationFrame(anim);
      const p = local(e);
      zoomAt(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0022)), p[0], p[1], false);
    } else if (hint) {
      hint.hidden = false; clearTimeout(hintTimer); hintTimer = setTimeout(() => (hint.hidden = true), 1400);
    }
  }, { passive: false });
  svg.addEventListener("keydown", (e) => {
    if (e.target !== svg) return;
    const moves = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] };
    if (moves[e.key]) { e.preventDefault(); view = clamp({ ...view, x: view.x + moves[e.key][0], y: view.y + moves[e.key][1] }); draw(); }
    else if (e.key === "+" || e.key === "=") zoomAt(3);
    else if (e.key === "-") zoomAt(1 / 3);
  });

  new ResizeObserver(() => {
    // keep the same spot in the middle when the box changes size
    const ox = (cw / 2 - view.x) / (base * view.k), oy = (ch / 2 - view.y) / (base * view.k);
    fit();
    if (streets) streets.resize();
    view = clamp({ k: view.k, x: cw / 2 - ox * base * view.k, y: ch / 2 - oy * base * view.k });
    draw();
  }).observe(box);
  fit();
  view = worldView();

  const api = {
    setPins(list) { pins = list; pts = pins.map((p) => project(p.lat, p.lon)); draw(); },
    select: (id) => select(id, true),
    zoomTo,
    // centre on one place, at street map zoom level z or closer
    focus(lat, lon, z = 14) { const p = project(lat, lon); const kk = Math.min(maxK(), Math.max(view.k, scaleFor(z))); go({ k: kk, x: cw / 2 - p.x * base * kk, y: ch / 2 + 20 - p.y * base * kk }); },
    world: () => go(worldView()),
    redraw: draw,
  };
  api.setPins(opts.pins || []);
  return api;
}

/* ---------- the Outreach page ---------- */
const root = document.querySelector(".reach");
if (root) {
  const panel = root.querySelector(".rm-detail");
  const esc = (s) => String(s || "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const card = (p) => `<div class="rm-item"><span class="rm-chip k-${p.k}" aria-hidden="true"></span><div><h3>${esc(p.name)}</h3>` +
    `<p>${esc(KINDS[p.k])}${p.place ? ", " + esc(p.place) : ""}${p.date ? `<br><span class="muted">${esc(p.date)}</span>` : ""}</p></div></div>`;
  const map = createMap(root.querySelector(".rm-map"), {
    onSelect(pin, list) { panel.innerHTML = pin ? card(pin) : (list || []).map(card).join(""); },
  });
  getJSON(root.dataset.pins).then((list) => map.setPins(list.filter((p) => KINDS[p.k] && isFinite(p.lat) && isFinite(p.lon))))
    .catch(() => { panel.innerHTML = '<p class="muted">The pins didn\'t load. Refresh the page to try again.</p>'; });
}
