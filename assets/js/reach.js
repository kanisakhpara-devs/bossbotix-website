// Outreach reach map: a world map you can drag and zoom, with a pin for every team and event.
// Pins that would overlap merge into one numbered pin; tap it to zoom in on them.
const root = document.querySelector(".reach");
if (root) {
  const DATA = JSON.parse(root.querySelector("#reach-data").textContent);
  const box = root.querySelector(".rm-map");
  const svg = box.querySelector("svg");
  const landG = svg.querySelector(".rm-land-g");
  const pinG = svg.querySelector(".rm-pins");
  const panel = root.querySelector(".rm-detail");
  const hint = box.querySelector(".rm-hint");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const NS = "http://www.w3.org/2000/svg";
  const MAXK = 1500, MERGE = 30; // merge pins closer than this many pixels
  const PIN = "M0 0C-1.6-5.2-9-9.8-9-17a9 9 0 1 1 18 0c0 7.2-7.4 11.8-9 17z";

  let cw = 1, ch = 1, base = 1;
  let view = { k: 1, x: 0, y: 0 }; // screen = map * base * k + (x, y)
  let anim = null, selected = null;

  // land outlines load when the map comes near the screen
  let landLoaded = false;
  const loadLand = () => {
    if (landLoaded) return; landLoaded = true;
    fetch(box.dataset.land).then((r) => r.json()).then((land) => {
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
    base = Math.min(cw / DATA.w, ch / DATA.h);
  }
  // keep some of the map on screen, and centre it when it is smaller than the box
  function clamp(v) {
    const mw = DATA.w * base * v.k, mh = DATA.h * base * v.k;
    const cx = (lo, hi, val) => Math.min(hi, Math.max(lo, val));
    v.x = mw <= cw ? (cw - mw) / 2 : cx(cw - mw, 0, v.x);
    v.y = mh <= ch ? (ch - mh) / 2 : cx(ch - mh, 0, v.y);
    return v;
  }
  const worldView = () => clamp({ k: 1, x: 0, y: 0 });
  const toScreen = (p) => [p.x * base * view.k + view.x, p.y * base * view.k + view.y];

  function draw() {
    landG.setAttribute("transform", `translate(${view.x} ${view.y}) scale(${base * view.k})`);
    // group pins that would overlap at this zoom
    const pts = DATA.pins.map((p, i) => ({ p, i, s: toScreen(p) }));
    const groups = [];
    for (const a of pts) {
      const g = groups.find((g) => Math.hypot(g.s[0] - a.s[0], g.s[1] - a.s[1]) < MERGE);
      if (g) { g.items.push(a); g.s = [(g.s[0] * (g.items.length - 1) + a.s[0]) / g.items.length, (g.s[1] * (g.items.length - 1) + a.s[1]) / g.items.length]; }
      else groups.push({ s: a.s.slice(), items: [a] });
    }
    const keep = document.activeElement && pinG.contains(document.activeElement) ? document.activeElement.dataset.key : null;
    pinG.replaceChildren();
    for (const g of groups) {
      const one = g.items.length === 1;
      const key = g.items.map((a) => a.i).join("-");
      const el = document.createElementNS(NS, "g");
      const p = g.items[0].p;
      el.setAttribute("class", one ? `rm-pin k-${p.k}${selected === g.items[0].i ? " on" : ""}` : "rm-pin rm-group");
      el.setAttribute("transform", `translate(${g.s[0].toFixed(1)} ${g.s[1].toFixed(1)})`);
      el.setAttribute("tabindex", "0");
      el.setAttribute("role", "button");
      el.dataset.key = key;
      el.setAttribute("aria-label", one ? `${p.name}, ${p.place}` : `${g.items.length} places close together. Zoom in`);
      el.innerHTML = `<circle class="rm-hit" cx="0" cy="-15" r="17"/><ellipse class="rm-shadow" cx="0" cy="0" rx="5" ry="2"/><path class="rm-head" d="${PIN}"/>` +
        (one ? `<circle class="rm-eye" cx="0" cy="-17" r="3.4"/>` : `<text x="0" y="-12.6" text-anchor="middle">${g.items.length}</text>`);
      // a numbered pin always zooms in at least 4 times, so repeated taps keep opening it up
      const act = () => (one ? select(g.items[0].i) : view.k >= MAXK * 0.98 ? list(g.items.map((a) => a.i)) : zoomTo(g.items.map((a) => a.p), view.k * 4));
      el.addEventListener("click", (e) => { if (!dragged) act(); e.stopPropagation(); });
      el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); act(); } });
      pinG.appendChild(el);
      if (key === keep) el.focus({ preventScroll: true });
    }
    box.classList.toggle("zoomed", view.k > 1.05);
  }

  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const card = (p) => `<div class="rm-item"><span class="rm-chip k-${p.k}" aria-hidden="true"></span><div><h3>${esc(p.name)}</h3>` +
    `<p>${esc(p.kind)}, ${esc(p.place)}${p.date ? `<br><span class="muted">${esc(p.date)}</span>` : ""}</p></div></div>`;
  function select(i) {
    selected = i;
    panel.innerHTML = card(DATA.pins[i]);
    draw();
    window.BBX?.sound?.click?.();
  }
  // pins that still overlap at full zoom are listed together
  function list(ids) {
    selected = null;
    panel.innerHTML = ids.map((i) => card(DATA.pins[i])).join("");
    draw();
    window.BBX?.sound?.click?.();
  }

  function go(target) {
    target = clamp(target);
    cancelAnimationFrame(anim);
    if (reduced) { view = target; draw(); return; }
    const from = { ...view }, t0 = performance.now(), dur = 420;
    // zoom in log space so it feels even
    const lk0 = Math.log(from.k), lk1 = Math.log(target.k);
    const step = (now) => {
      const t = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - t, 3);
      view = { k: Math.exp(lk0 + (lk1 - lk0) * e), x: from.x + (target.x - from.x) * e, y: from.y + (target.y - from.y) * e };
      draw();
      if (t < 1) anim = requestAnimationFrame(step);
    };
    anim = requestAnimationFrame(step);
  }
  // zoom by a factor, keeping the point (sx, sy) on the screen still
  function zoomAt(f, sx = cw / 2, sy = ch / 2, smooth = true) {
    const k = Math.min(MAXK, Math.max(1, view.k * f));
    const r = k / view.k;
    const t = { k, x: sx - (sx - view.x) * r, y: sy - (sy - view.y) * r };
    if (smooth) go(t); else { view = clamp(t); draw(); }
  }
  // fit a set of pins on screen, with room for the pins themselves
  function zoomTo(pins, minK = 1) {
    const xs = pins.map((p) => p.x), ys = pins.map((p) => p.y);
    const w = Math.max(0.05, Math.max(...xs) - Math.min(...xs)), h = Math.max(0.05, Math.max(...ys) - Math.min(...ys));
    const pad = 90;
    const k = Math.min(MAXK, Math.max(minK, Math.min((cw - pad * 2) / (w * base), (ch - pad * 2) / (h * base))));
    const mx = (Math.max(...xs) + Math.min(...xs)) / 2, my = (Math.max(...ys) + Math.min(...ys)) / 2;
    go({ k, x: cw / 2 - mx * base * k, y: ch / 2 + 10 - my * base * k });
    window.BBX?.sound?.click?.();
  }

  // buttons
  box.querySelectorAll("[data-zoom]").forEach((b) => b.addEventListener("click", () => {
    const z = b.dataset.zoom;
    if (z === "in") zoomAt(2);
    else if (z === "out") zoomAt(0.5);
    else if (z === "world") go(worldView());
    else if (z === "home") zoomTo(DATA.pins.filter((p) => p.home));
  }));

  // mouse and touch: drag to move, pinch or Ctrl + scroll to zoom
  const ptrs = new Map();
  let dragged = false, startDist = 0, startK = 1, last = null;
  svg.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    ptrs.set(e.pointerId, [e.offsetX, e.offsetY]);
    dragged = false; last = [e.offsetX, e.offsetY];
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      startDist = Math.hypot(a[0] - b[0], a[1] - b[1]); startK = view.k;
    }
  });
  svg.addEventListener("pointermove", (e) => {
    if (!ptrs.has(e.pointerId)) return;
    const prev = ptrs.get(e.pointerId);
    ptrs.set(e.pointerId, [e.offsetX, e.offsetY]);
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      cancelAnimationFrame(anim);
      zoomAt((startK * d / startDist) / view.k, mx, my, false);
      dragged = true;
      return;
    }
    const dx = e.offsetX - prev[0], dy = e.offsetY - prev[1];
    if (!dragged && Math.hypot(e.offsetX - last[0], e.offsetY - last[1]) < 4) return;
    if (!dragged) { dragged = true; svg.setPointerCapture(e.pointerId); box.classList.add("dragging"); }
    cancelAnimationFrame(anim);
    view = clamp({ ...view, x: view.x + dx, y: view.y + dy });
    draw();
  });
  const up = (e) => {
    ptrs.delete(e.pointerId);
    if (!ptrs.size) { box.classList.remove("dragging"); setTimeout(() => (dragged = false), 0); }
  };
  svg.addEventListener("pointerup", up);
  svg.addEventListener("pointercancel", up);
  svg.addEventListener("dblclick", (e) => zoomAt(2.5, e.offsetX, e.offsetY));
  let hintTimer = 0;
  if (/Mac|iPhone|iPad/.test(navigator.platform)) hint.textContent = "Hold \u2318 and scroll to zoom";
  box.addEventListener("wheel", (e) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      cancelAnimationFrame(anim);
      zoomAt(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0022)), e.offsetX, e.offsetY, false);
    } else {
      hint.hidden = false; clearTimeout(hintTimer); hintTimer = setTimeout(() => (hint.hidden = true), 1400);
    }
  }, { passive: false });
  // keyboard on the map itself
  svg.addEventListener("keydown", (e) => {
    const moves = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] };
    if (moves[e.key]) { e.preventDefault(); view = clamp({ ...view, x: view.x + moves[e.key][0], y: view.y + moves[e.key][1] }); draw(); }
    else if (e.key === "+" || e.key === "=") zoomAt(2);
    else if (e.key === "-") zoomAt(0.5);
  });

  new ResizeObserver(() => {
    // keep the same spot in the middle when the box changes size
    const ox = (cw / 2 - view.x) / (base * view.k), oy = (ch / 2 - view.y) / (base * view.k);
    fit();
    view = clamp({ k: view.k, x: cw / 2 - ox * base * view.k, y: ch / 2 - oy * base * view.k });
    draw();
  }).observe(box);
  fit();
  view = worldView();
  draw();
}
