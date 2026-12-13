// Home page: the scroll-driven exploded view, labelled with tape.
import { createRobot, PARTS } from "./robot3d.js";

const stage = document.querySelector(".explode");
const canvas = document.getElementById("robot-canvas");
if (stage && canvas) init();

function init() {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const wide = () => innerWidth > 980;
  const FOCUS = ["drive", "turret", "shooter", "vision", "chassis"];
  const SHOWN = [...FOCUS, "intake", "electronics"];
  const byId = Object.fromEntries(PARTS.map((p) => [p.id, p]));
  const SVGNS = "http://www.w3.org/2000/svg";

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
  const cardNo = card.querySelector("[data-no]");
  const cardName = card.querySelector("h3");
  const cardDesc = card.querySelector("p");
  const fill = stage.querySelector(".hero-hint .fill");
  let shownFocus = null;

  const robot = createRobot(canvas, {
    onFrame({ state, project, w }) {
      const vis = Math.max(0, Math.min(1, (state.explode - 0.55) / 0.35));
      items.forEach((it, i) => {
        const pt = vis > 0.01 ? project(it.id) : null;
        if (!pt) {
          it.el.style.opacity = 0; it.path.style.opacity = 0; it.dot.style.opacity = 0;
          return;
        }
        const right = pt.x > w * 0.5;
        const dx = (right ? 1 : -1) * (wide() ? 110 : 40);
        const dy = -36 - (i % 3) * 14;
        const lx = pt.x + dx, ly = pt.y + dy;
        const elW = it.el.offsetWidth;
        const x0 = Math.max(10, Math.min(w - elW - 10, right ? lx : lx - elW));
        it.el.style.transform = `translate(${x0}px, ${ly - 18}px)`;
        const active = state.focus === it.id;
        const o = state.focus && !active ? (wide() ? vis * 0.4 : 0) : vis;
        it.el.style.opacity = o;
        it.el.classList.toggle("active", active);
        // a slightly bent marker line, like someone drew it on the printout
        const mx = (pt.x + lx) / 2 + it.bend * 10, my = (pt.y + ly) / 2 - 12;
        it.path.setAttribute("d", `M${pt.x},${pt.y} Q${mx},${my} ${lx},${ly}`);
        it.path.style.opacity = o; it.dot.style.opacity = o;
        it.dot.setAttribute("cx", pt.x); it.dot.setAttribute("cy", pt.y);
      });
    },
  });

  const placeForScreen = () => {
    if (wide()) return;
    robot.target.shift = robot.state.shift = 0;
    robot.target.shiftY = robot.state.shiftY = 0.24;
    robot.target.dist = robot.state.dist = 10.5;
  };
  placeForScreen();
  if (reduced) return;

  const seg = (p, a, b) => Math.max(0, Math.min(1, (p - a) / (b - a)));

  function update(p) {
    const t = robot.target;
    const ex = seg(p, 0.1, 0.36) * (1 - seg(p, 0.88, 0.99));
    t.explode = ex;
    t.rotY = -0.6 + p * 2.6;
    t.tilt = 0.32 + ex * 0.22;
    t.dist = wide() ? 7 + ex * 4.4 : 10.5 + ex * 4;
    t.shift = wide() ? 0.2 * (1 - ex) - 0.08 * ex : 0;
    t.shiftY = wide() ? 0 : 0.24 * (1 - ex) - 0.06 * ex;

    const f = seg(p, 0.4, 0.86);
    const focus = p >= 0.4 && p < 0.86 ? FOCUS[Math.min(FOCUS.length - 1, Math.floor(f * FOCUS.length))] : null;
    robot.state.focus = focus;
    if (focus !== shownFocus) {
      shownFocus = focus;
      if (focus) {
        const part = byId[focus];
        gsap.to(card, { opacity: 0, y: 8, duration: 0.15, onComplete: () => {
          cardNo.textContent = `${FOCUS.indexOf(focus) + 1} of ${FOCUS.length}`;
          cardName.textContent = part.name;
          cardDesc.textContent = part.desc;
          gsap.to(card, { opacity: 1, y: 0, duration: 0.4, ease: "power3.out" });
        } });
        window.BBX?.sound?.tick();
      } else {
        gsap.to(card, { opacity: 0, duration: 0.25 });
      }
    }
    const out = seg(p, 0.03, 0.12);
    copy.style.opacity = Math.min(1, 1 - out + seg(p, 0.93, 1));
    copy.style.pointerEvents = out > 0.5 && p < 0.93 ? "none" : "";
    if (wide()) copy.style.transform = `translateY(calc(-46% - ${out * 40}px))`;
    fill.style.transform = `scaleX(${p})`;
  }

  ScrollTrigger.create({ trigger: stage, start: "top top", end: "bottom bottom", onUpdate: (self) => update(self.progress) });
  update(0);
}
