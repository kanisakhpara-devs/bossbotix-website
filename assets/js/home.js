// Home page: the scroll-driven exploded view.
import { createRobot, PARTS } from "./robot3d.js";

const stage = document.querySelector(".explode");
const canvas = document.getElementById("robot-canvas");
if (stage && canvas) init();

function init() {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const wide = () => innerWidth > 980;
  const FOCUS = ["drive", "turret", "shooter", "vision", "chassis"];
  const SHOWN = [...FOCUS, "intake"];
  const byId = Object.fromEntries(PARTS.map((p) => [p.id, p]));

  // Build callout labels and leader lines.
  const layer = stage.querySelector(".callouts");
  const svg = layer.querySelector("svg");
  const items = SHOWN.map((id) => {
    const p = byId[id];
    const el = document.createElement("div");
    el.className = "callout";
    el.innerHTML = `<b>${p.no}</b>${p.name}`;
    layer.appendChild(el);
    const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
    const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    dot.setAttribute("r", "3");
    svg.append(line, dot);
    return { id, el, line, dot };
  });

  const copy = stage.querySelector(".explode-copy");
  const panel = stage.querySelector(".spec-panel");
  const panelNo = panel.querySelector("[data-no]");
  const panelName = panel.querySelector("h3");
  const panelDesc = panel.querySelector("p");
  const fill = stage.querySelector(".explode-progress .fill");
  const counter = stage.querySelector("[data-part-count]");
  let shownFocus = null;

  const robot = createRobot(canvas, {
    onFrame({ state, project, w }) {
      const e = state.explode;
      const vis = Math.max(0, Math.min(1, (e - 0.55) / 0.35));
      items.forEach((it, i) => {
        const pt = project(it.id);
        if (!pt || vis <= 0.01) {
          it.el.style.opacity = 0; it.line.style.opacity = 0; it.dot.style.opacity = 0;
          return;
        }
        const right = pt.x > w * 0.5;
        const dx = (right ? 1 : -1) * (wide() ? 90 : 36);
        const dy = -30 - (i % 2) * 18;
        const lx = pt.x + dx, ly = pt.y + dy;
        const elW = it.el.offsetWidth;
        const x0 = Math.max(12, Math.min(w - elW - 12, right ? lx : lx - elW));
        it.el.style.transform = `translate(${x0}px, ${ly - 14}px)`;
        const active = state.focus === it.id;
        const o = state.focus && !active ? vis * 0.35 : vis;
        it.el.style.opacity = o;
        it.el.classList.toggle("active", active);
        it.line.setAttribute("x1", pt.x); it.line.setAttribute("y1", pt.y);
        it.line.setAttribute("x2", lx); it.line.setAttribute("y2", ly);
        it.line.style.opacity = o; it.dot.style.opacity = o;
        it.dot.setAttribute("cx", pt.x); it.dot.setAttribute("cy", pt.y);
      });
    },
  });

  if (!wide()) { robot.target.shift = 0; robot.state.shift = 0; robot.target.shiftY = 0.24; robot.state.shiftY = 0.24; robot.target.dist = robot.state.dist = 10.5; }

  if (reduced) {
    robot.target.explode = 0;
    return;
  }

  const seg = (p, a, b) => Math.max(0, Math.min(1, (p - a) / (b - a)));

  function update(p) {
    const t = robot.target;
    const out = seg(p, 0.1, 0.36);
    const back = seg(p, 0.88, 0.99);
    const ex = out * (1 - back);
    t.explode = ex;
    t.rotY = -0.6 + p * 2.6;
    t.tilt = 0.32 + ex * 0.22;
    t.dist = wide() ? 7 + ex * 4.4 : 10.5 + ex * 4;
    t.shift = wide() ? 0.2 * (1 - ex) - 0.08 * ex : 0;
    t.shiftY = wide() ? 0 : 0.24 * (1 - ex) - 0.06 * ex;

    // walk through the key parts while exploded
    const f = seg(p, 0.4, 0.86);
    const focus = p >= 0.4 && p < 0.86 ? FOCUS[Math.min(FOCUS.length - 1, Math.floor(f * FOCUS.length))] : null;
    t.focus = focus;
    robot.state.focus = focus;
    if (focus !== shownFocus) {
      shownFocus = focus;
      if (focus) {
        const part = byId[focus];
        gsap.to(panel, { opacity: 0, y: 10, duration: 0.15, onComplete: () => {
          panelNo.textContent = `Part ${part.no} / 0${FOCUS.length}`;
          panelName.textContent = part.name;
          panelDesc.textContent = part.desc;
          gsap.to(panel, { opacity: 1, y: 0, duration: 0.4, ease: "power3.out" });
        } });
        window.BBX?.sound?.tick();
      } else {
        gsap.to(panel, { opacity: 0, duration: 0.25 });
      }
    }
    const copyOpacity = 1 - seg(p, 0.03, 0.12) + seg(p, 0.93, 1);
    copy.style.opacity = Math.min(1, copyOpacity);
    copy.style.transform = `translateY(${seg(p, 0.03, 0.12) * -40}px)`;
    fill.style.transform = `scaleX(${p})`;
    if (counter) counter.textContent = `${Math.round(ex * 100)}%`;
  }

  ScrollTrigger.create({
    trigger: stage,
    start: "top top",
    end: "bottom bottom",
    onUpdate: (self) => update(self.progress),
  });
  update(0);
}
