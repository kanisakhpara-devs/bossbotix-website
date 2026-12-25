// Home page: the handwritten note that pops up after the robot film.
// Its X folds the note into a paper plane that flies off. Closed once, it stays away in that browser.
(function () {
  "use strict";

  const KEY = "bbx-note-app";
  const note = document.querySelector(".note");
  const film = document.querySelector(".explode");
  const seen = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  const remember = () => { try { localStorage.setItem(KEY, "1"); } catch {} };
  if (!note || !film || seen()) return;

  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const sheet = note.querySelector(".note-sheet");
  let open = false;

  ScrollTrigger.create({ trigger: film, start: "bottom 90%", once: true, onEnter: show });

  function show() {
    note.hidden = false;
    open = true;
    if (reduced) gsap.set(note, { rotation: -2 });
    else gsap.fromTo(note, { y: innerHeight * 0.7, rotation: 10 }, { y: 0, rotation: -2, duration: 0.9, ease: "back.out(1.2)" });
  }
  function close() {
    if (!open) return;
    open = false;
    remember();
    if (!reduced) fly();
    note.hidden = true;
  }
  note.querySelector(".note-close").addEventListener("click", close);
  note.querySelectorAll("a").forEach((a) => a.addEventListener("click", remember));
  addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });

  /* ---------- the paper plane ---------- */
  // Every crease of a paper dart runs through its nose, the middle of the top edge. So each half of the
  // sheet is 8 wedges of 11.25 degrees, counted from the middle line out to the top corner.
  const STEP = 11.25;

  function fly() {
    const W = sheet.offsetWidth, H = sheet.offsetHeight;
    const box = note.getBoundingClientRect();
    const cx = box.left + box.width / 2, cy = box.top + box.height / 2;
    gsap.killTweensOf(note);

    const plane = document.createElement("div");
    plane.className = "note-plane";
    plane.setAttribute("aria-hidden", "true");
    plane.inert = true;
    plane.style.cssText = `left:${cx - W / 2}px;top:${cy - H / 2}px;width:${W}px;height:${H}px`;
    const body = plane.appendChild(document.createElement("div"));
    body.className = "note-body";

    const front = sheet.cloneNode(true);
    front.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"));
    const wedges = [];
    for (const side of [-1, 1]) for (let i = 0; i < 8; i++) {
      const el = body.appendChild(document.createElement("div"));
      const a = el.appendChild(front.cloneNode(true));
      const b = el.appendChild(document.createElement("div"));
      b.className = "note-back";
      a.style.clipPath = outline(i, side, W, H);
      b.style.clipPath = outline(i, -side, W, H); // the back is turned over, so it is cut mirrored
      wedges.push({ el, i, side });
    }
    document.body.appendChild(plane);

    const s = { cornerL: 0, cornerR: 0, edgeL: 0, edgeR: 0, wing: 0, tilt: 0, roll: 0, turn: gsap.getProperty(note, "rotation"), back: 0, scale: 1, t: 0 };
    const path = [[0, 0], [0, -cy * 0.5], [-cx * 0.2, -cy * 1.05], [-(cx + W), -cy * 0.75]];
    const draw = () => render(plane, body, wedges, s, path);
    draw();

    gsap.timeline({ onUpdate: draw, onComplete: () => plane.remove() })
      .to(s, { cornerL: 1, turn: 0, duration: 0.4, ease: "power2.inOut" })
      .to(s, { cornerR: 1, duration: 0.4, ease: "power2.inOut" }, "-=0.25")
      .to(s, { edgeL: 1, duration: 0.38, ease: "power2.inOut" }, "-=0.08")
      .to(s, { edgeR: 1, duration: 0.38, ease: "power2.inOut" }, "-=0.24")
      .to(s, { wing: 1, tilt: 48, roll: 24, scale: 0.72, duration: 0.55, ease: "power2.inOut" }, "-=0.05")
      .to(s, { back: 34, duration: 0.28, ease: "power2.out" })
      .to(s, { t: 1, duration: 1.35, ease: "power2.in" })
      .to(s, { back: 0, duration: 0.3 }, "<")
      .to(s, { roll: -26, duration: 1.1, ease: "sine.inOut" }, "<")
      .to(s, { scale: 0.4, duration: 1.35, ease: "power1.in" }, "<");
  }

  // One wedge of the sheet as a clip-path. Neighbours overlap by a hair so no seam shows.
  function outline(i, side, W, H) {
    const rad = Math.PI / 180, hair = 0.15;
    const from = (i * STEP - hair) * rad, to = Math.min(90, (i + 1) * STEP + hair) * rad;
    const corner = Math.atan2(W / 2, H);
    const edge = (q) => (q < corner ? [H * Math.tan(q), H] : [W / 2, W / 2 / Math.tan(q)]);
    const pts = [[0, 0], edge(from), ...(from < corner && corner < to ? [[W / 2, H]] : []), edge(to)];
    return `polygon(${pts.map(([x, y]) => `${W / 2 + side * x}px ${y}px`).join(",")})`;
  }

  // Turn about the crease at `deg` from the middle line; a positive angle lifts the outer side towards you.
  const crease = (side, deg, angle) => {
    const q = (deg * Math.PI) / 180;
    return new DOMMatrix().rotateAxisAngle(side * Math.sin(q), Math.cos(q), 0, -side * angle);
  };
  const lift = (z) => new DOMMatrix().translate(0, 0, z); // keeps folded layers from flickering through each other

  function render(plane, body, wedges, s, path) {
    const u = 1 - s.t;
    const at = (k) => u * u * u * path[0][k] + 3 * u * u * s.t * path[1][k] + 3 * u * s.t * s.t * path[2][k] + s.t ** 3 * path[3][k];
    const slope = (k) => u * u * (path[1][k] - path[0][k]) + 2 * u * s.t * (path[2][k] - path[1][k]) + s.t * s.t * (path[3][k] - path[2][k]);
    // nose along the path, allowing for the tilt that squashes the view up and down
    const heading = (Math.atan2(slope(0), -slope(1) / Math.cos((s.tilt * Math.PI) / 180)) * 180) / Math.PI;
    plane.style.transform = `translate(${at(0)}px, ${at(1) + s.back}px) scale(${s.scale})`;

    const pose = new DOMMatrix().rotateAxisAngle(1, 0, 0, s.tilt).rotateAxisAngle(0, 0, 1, s.turn + heading).rotateAxisAngle(0, 1, 0, s.roll);
    body.style.transform = pose.toString();

    for (const { el, i, side } of wedges) {
      const corner = side < 0 ? s.cornerL : s.cornerR, edge = side < 0 ? s.edgeL : s.edgeR;
      let m = crease(side, 0, 80 * s.wing); // both halves close up into the keel
      if ([1, 2, 5, 6].includes(i)) m = m.multiply(crease(side, STEP, -72 * s.wing)); // and the wings open out again
      if (i >= 2 && i <= 5) m = m.multiply(lift(1.8 * edge)).multiply(crease(side, 2 * STEP, 180 * edge));
      if (i >= 4) m = m.multiply(lift(0.6 * corner)).multiply(crease(side, 4 * STEP, 180 * corner));
      el.style.transform = m.toString();
      // light from the upper left; a flat sheet facing you gets no shade
      const n = pose.multiply(m), f = n.m33 < 0 ? -1 : 1;
      const light = f * (-0.35 * n.m31 - 0.5 * n.m32 + 0.79 * n.m33);
      el.style.setProperty("--shade", Math.max(0, (0.79 - light) * 0.5).toFixed(3));
    }
  }
})();
