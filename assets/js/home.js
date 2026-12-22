// Home page: a scroll-driven film of Apotheosis.
// A studio backdrop unrolls, the camera visits each feature like a film crew
// would, then the robot comes apart with tape labels and goes back together.
import { createRobot, PARTS } from "./robot3d.js";
import { Vector3 } from "../vendor/three.min.js";

const stage = document.querySelector(".explode");
const canvas = document.getElementById("robot-canvas");
if (stage && canvas) init();

function init() {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const wide = () => innerWidth > 980;
  const SHOWN = ["vision", "shooter", "turret", "drive", "intake", "chassis", "electronics"];
  const byId = Object.fromEntries(PARTS.map((p) => [p.id, p]));
  const SVGNS = "http://www.w3.org/2000/svg";
  const sx = stage.querySelector(".explode-stage");

  /* ---------- tape callouts for the exploded view ---------- */
  const layer = stage.querySelector(".callouts");
  const svg = layer.querySelector("svg");
  const items = SHOWN.map((id, i) => {
    const el = document.createElement("div");
    el.className = "callout";
    el.innerHTML = `<span class="tape" style="--r:${[-2, 1.5, -1, 2, -1.5, 1, -2.5][i]}deg">${byId[id].name}</span>`;
    layer.appendChild(el);
    const path = document.createElementNS(SVGNS, "path");
    const dot = document.createElementNS(SVGNS, "circle");
    dot.setAttribute("r", "4");
    svg.append(path, dot);
    return { id, el, path, dot, bend: i % 2 ? 1 : -1 };
  });

  const copy = stage.querySelector(".hero-copy");
  const card = stage.querySelector(".spec-card");
  const cardName = card.querySelector("h3");
  const cardDesc = card.querySelector("p");
  const fill = stage.querySelector(".hero-hint .fill");
  const hint = stage.querySelector(".hero-hint");
  const paper = stage.querySelector(".backdrop");
  const vignette = stage.querySelector(".vignette");
  const loading = stage.querySelector(".robot-loading");

  canvas.addEventListener("robot-progress", (e) => { if (loading) loading.querySelector("b").textContent = `${Math.round(e.detail * 100)}%`; });
  canvas.addEventListener("robot-ready", () => { loading?.classList.add("done"); window.BBX = Object.assign(window.BBX || {}, { robot }); });

  const robot = createRobot(canvas, {
    onFrame({ state, project, w }) {
      const vis = Math.max(0, Math.min(1, (state.explode - 0.55) / 0.35));
      // work out where every label wants to go first
      const placed = items.map((it, i) => {
        const pt = vis > 0.01 ? project(it.id) : null;
        if (!pt) return null;
        // stay on the same side until the part is clearly past the middle, so a label can't flicker across
        if (it.right === undefined || Math.abs(pt.x - w * 0.5) > 40 || vis < 0.05) it.right = pt.x > w * 0.5;
        const right = it.right;
        const dx = (right ? 1 : -1) * (wide() ? 110 : 40);
        const dy = -36 - (i % 3) * 14;
        return { it, i, pt, right, lx: pt.x + dx, ly: pt.y + dy };
      });
      // then push apart labels on the same side so no two tapes overlap
      const GAP = wide() ? 58 : 38;
      for (const side of [true, false]) {
        const col = placed.filter((p) => p && p.right === side).sort((a, b) => a.ly - b.ly);
        for (let k = 1; k < col.length; k++) if (col[k].ly - col[k - 1].ly < GAP) col[k].ly = col[k - 1].ly + GAP;
      }
      placed.forEach((p, i) => {
        const it = items[i];
        if (!p) { it.el.style.opacity = 0; it.path.style.opacity = 0; it.dot.style.opacity = 0; return; }
        const { pt, right } = p;
        // glide to the new spot instead of jumping when two labels swap places
        const f = vis < 0.05 || it.dx === undefined ? 1 : 0.18;
        it.dx = (it.dx ?? 0) + (p.lx - pt.x - (it.dx ?? 0)) * f;
        it.dy = (it.dy ?? 0) + (p.ly - pt.y - (it.dy ?? 0)) * f;
        const lx = pt.x + it.dx, ly = pt.y + it.dy;
        const elW = it.el.offsetWidth;
        const x0 = Math.max(10, Math.min(w - elW - 10, right ? lx : lx - elW));
        it.el.style.transform = `translate(${x0}px, ${ly - 18}px)`;
        const o = wide() ? vis : vis * (i < 4 ? 1 : 0);
        it.el.style.opacity = o;
        const mx = (pt.x + lx) / 2 + it.bend * 10, my = (pt.y + ly) / 2 - 12;
        it.path.setAttribute("d", `M${pt.x},${pt.y} Q${mx},${my} ${lx},${ly}`);
        it.path.style.opacity = o; it.dot.style.opacity = o;
        it.dot.setAttribute("cx", pt.x); it.dot.setAttribute("cy", pt.y);
      });
    },
  });

  if (!wide()) {
    robot.target.shift = robot.state.shift = 0;
    robot.target.shiftY = robot.state.shiftY = 0.24;
    robot.target.dist = robot.state.dist = 10.5;
  }
  if (reduced) { paper.style.transform = "scaleY(1)"; return; }

  /* ---------- the shot list ---------- */
  // Each key: at scroll progress p, where the camera is and what it looks at,
  // in the robot's own space (x = right side, y = up, z = towards the intake),
  // relative to a part. Between keys the camera glides.
  const V = (x, y, z) => new Vector3(x, y, z);
  const FAR = 1.35; // phones need the camera further out
  const KEYS = [
    { p: 0.00, mix: 0 },
    { p: 0.10, mix: 0 },
    // Limelight: push in on the lens with a wide lens, swing round it, ease back out
    { p: 0.17, at: "vision", cam: V(0.04, 0.02, 0.2), look: V(0, 0, 0), fov: 78, roll: 0, mix: 1 },
    { p: 0.23, at: "vision", cam: V(0.17, 0.05, 0.14), look: V(0, 0, 0.01), fov: 66, roll: -0.12, mix: 1 },
    { p: 0.30, at: "vision", cam: V(-0.75, 0.35, 1.55), look: V(0.45, -0.1, 0), fov: 30, roll: 0, mix: 1, card: "vision", side: "right" },
    { p: 0.35, at: "vision", cam: V(-0.85, 0.38, 1.6), look: V(0.45, -0.1, 0), fov: 30, roll: 0, mix: 1, card: "vision", side: "right" },
    // Flywheel shooter: crane up over the back, flywheel spinning
    { p: 0.42, at: "flywheel", cam: V(1.5, 0.75, -1.0), look: V(-0.25, -0.05, 0), fov: 32, roll: 0.05, mix: 1, card: "shooter", side: "left" },
    { p: 0.48, at: "flywheel", cam: V(0.8, 1.25, -1.35), look: V(-0.2, -0.1, 0), fov: 32, roll: 0, mix: 1, card: "shooter", side: "left" },
    // Turret: look down onto the ring gear and turn with it
    { p: 0.54, at: "turret", cam: V(-0.9, 1.9, 0.55), look: V(-0.2, 0, 0), fov: 34, roll: 0, mix: 1, card: "turret", side: "right", swing: 1 },
    { p: 0.58, at: "turret", cam: V(-0.5, 2.0, 0.95), look: V(-0.2, 0, 0), fov: 34, roll: 0, mix: 1, card: "turret", side: "right", swing: 1 },
    // Swyft Drive: low tracking shot across the front wheels, like filming a bike
    // the module slides out from under the robot so the camera can see it
    { p: 0.63, at: "drive-fr", cam: V(1.25, -0.08, 1.05), look: V(0.42, -0.2, 0.42), fov: 36, roll: 0.05, mix: 1, card: "drive", side: "left", driveOut: 0.75 },
    { p: 0.70, at: "drive-fr", cam: V(1.45, -0.06, 0.35), look: V(0.42, -0.2, 0.42), fov: 36, roll: 0.02, mix: 1, card: "drive", side: "left", driveOut: 0.75 },
    // Intake: down at floor level, straight at the green wheels
    { p: 0.75, at: "intake", cam: V(0.45, 0.18, 1.35), look: V(-0.18, 0, 0), fov: 36, roll: 0, mix: 1, card: "intake", side: "right", spin: 1 },
    { p: 0.78, at: "intake", cam: V(0.1, 0.22, 1.45), look: V(-0.18, 0, 0), fov: 36, roll: 0, mix: 1, card: "intake", side: "right", spin: 1 },
    // Wide: pull out and take it apart
    { p: 0.83, mix: 0, explode: 0 },
    { p: 0.88, mix: 0, explode: 1 },
    { p: 0.95, mix: 0, explode: 1 },
    { p: 1.00, mix: 0, explode: 0 },
  ];
  const smooth = (t) => t * t * (3 - 2 * t);
  const tmpA = new Vector3(), tmpB = new Vector3();

  function resolve(key, out, field) {
    const a = robot.anchors()[key.at];
    if (!a || !key[field]) return null;
    const v = key[field].clone();
    if (field === "cam" && !wide()) v.multiplyScalar(FAR);
    return out.copy(a).add(v);
  }

  let shownCard = null;
  function showCard(id, side) {
    if (id === shownCard) return;
    shownCard = id;
    if (!id) { gsap.to(card, { opacity: 0, duration: 0.25 }); return; }
    const part = byId[id];
    gsap.to(card, { opacity: 0, y: 8, duration: 0.15, onComplete: () => {
      card.classList.toggle("left", side === "left");
      cardName.textContent = part.name;
      cardDesc.textContent = part.desc;
      gsap.to(card, { opacity: 1, y: 0, duration: 0.5, ease: "power3.out" });
    } });
  }

  const seg = (p, a, b) => Math.max(0, Math.min(1, (p - a) / (b - a)));

  function update(p) {
    const t = robot.target;
    let i = 0;
    while (i < KEYS.length - 2 && p > KEYS[i + 1].p) i++;
    const A = KEYS[i], B = KEYS[i + 1];
    const f = smooth(seg(p, A.p, B.p));
    const mixA = A.mix ?? 0, mixB = B.mix ?? 0;
    t.mix = mixA + (mixB - mixA) * f;
    t.explode = (A.explode ?? 0) + ((B.explode ?? 0) - (A.explode ?? 0)) * f;
    t.driveOut = (A.driveOut ?? 0) + ((B.driveOut ?? 0) - (A.driveOut ?? 0)) * f;
    t.swing = (A.swing ?? 0) + ((B.swing ?? 0) - (A.swing ?? 0)) * f;
    t.roll2 = (A.spin ?? 0) + ((B.spin ?? 0) - (A.spin ?? 0)) * f;

    const camA = resolve(A, tmpA, "cam"), camB = resolve(B, tmpB, "cam");
    if (camA && camB) t.camPos.copy(camA).lerp(camB, f);
    else if (camB) t.camPos.copy(camB);
    else if (camA) t.camPos.copy(camA);
    const lookA = resolve(A, tmpA, "look"), lookB = resolve(B, tmpB, "look");
    if (lookA && lookB) t.look.copy(lookA).lerp(lookB, f);
    else if (lookB) t.look.copy(lookB);
    else if (lookA) t.look.copy(lookA);
    t.fov = (A.fov ?? B.fov ?? 30) + ((B.fov ?? A.fov ?? 30) - (A.fov ?? B.fov ?? 30)) * f;
    t.roll = (A.roll ?? 0) + ((B.roll ?? 0) - (A.roll ?? 0)) * f;

    // between shots the orbit camera turns slowly; during shots the robot holds still
    t.rotY = -0.6 + p * 2.2;
    t.tilt = 0.32 + t.explode * 0.22;
    t.dist = wide() ? 7 + t.explode * 4.4 : 10.5 + t.explode * 4;
    t.shift = wide() ? 0.2 * (1 - Math.max(t.explode, seg(p, 0.04, 0.1))) : 0;
    t.shiftY = wide() ? 0 : 0.24 * (1 - seg(p, 0.04, 0.1));

    showCard(f < 0.5 ? A.card || null : B.card || null, f < 0.5 ? A.side : B.side);

    // studio backdrop unrolls as soon as the scrolling starts
    // and rolls back up for the closing shot, so the hero text sits on grey again
    const unroll = seg(p, 0.02, 0.11) * (1 - seg(p, 0.94, 0.99));
    paper.style.setProperty("--unroll", unroll.toFixed(3));
    sx.classList.toggle("studio", unroll > 0.6);
    // the close-up lens gets a vignette
    vignette.style.opacity = Math.max(0, (t.fov - 40) / 40) * t.mix;

    const out = seg(p, 0.02, 0.09);
    copy.style.opacity = Math.min(1, 1 - out + seg(p, 0.975, 1));
    copy.style.pointerEvents = out > 0.5 && p < 0.96 ? "none" : "";
    if (wide()) copy.style.transform = `translateY(calc(-46% - ${out * 40}px))`;
    hint.style.opacity = 1 - seg(p, 0.02, 0.06);
    fill.style.transform = `scaleX(${p})`;
  }

  const st = ScrollTrigger.create({ trigger: stage, start: "top top", end: "bottom bottom", onUpdate: (self) => update(self.progress) });
  robot.loaded.then(() => update(st.progress));
  update(0);
}


