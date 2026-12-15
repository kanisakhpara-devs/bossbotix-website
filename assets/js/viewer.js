// Robot page: drag to spin, slider to explode, buttons to isolate a part.
import { createRobot, PARTS, setAlliance } from "./robot3d.js";

const canvas = document.getElementById("viewer-canvas");
if (canvas) {
  const robot = createRobot(canvas);
  window.BBX = Object.assign(window.BBX || {}, { robot });

  // graphics level picker
  const qs = document.getElementById("quality");
  if (qs) {
    const q = robot.quality();
    qs.querySelector('option[value="auto"]').textContent = `Auto (${q.auto[0].toUpperCase() + q.auto.slice(1)})`;
    qs.value = q.forced ? q.name : "auto";
    qs.title = q.gpu ? `Your graphics: ${q.gpu}` : "";
    qs.addEventListener("change", async () => {
      const { setOverride } = await import("./quality.js");
      setOverride(qs.value === "auto" ? null : qs.value);
      location.reload();
    });
  }
  const t = robot.target;
  t.dist = robot.state.dist = 7.2;
  t.tilt = 0.38;
  t.shift = robot.state.shift = 0;
  t.shiftY = robot.state.shiftY = 0;

  const slider = document.getElementById("explode-range");
  let lastNotch = -1;
  slider.addEventListener("input", () => {
    idle = 0;
    const n = Math.round(slider.value / 10);
    if (n !== lastNotch) { lastNotch = n; window.BBX?.sound?.notch(); }
    t.explode = slider.value / 100;
    t.dist = 7.2 + t.explode * 3.4; // zoom out enough that the exploded parts stay clear of the controls
  });

  // drag / swipe to rotate
  let dragging = false, lastX = 0, lastY = 0, idle = 0;
  canvas.addEventListener("pointerdown", (e) => { dragging = true; lastX = e.clientX; lastY = e.clientY; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    t.rotY += (e.clientX - lastX) * 0.008;
    t.tilt = Math.max(0.05, Math.min(1.2, t.tilt + (e.clientY - lastY) * 0.004));
    lastX = e.clientX; lastY = e.clientY; idle = 0;
  });
  canvas.addEventListener("pointerup", () => (dragging = false));
  canvas.addEventListener("pointercancel", () => (dragging = false));
  canvas.style.touchAction = "pan-y";

  // slow turntable when nobody is touching it
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!reduced) {
    // idle is counted in seconds, so a slow frame rate can't restart the turntable
    let prev = performance.now();
    (function spin(now) {
      const dt = Math.min(0.1, ((now || prev) - prev) / 1000); prev = now || prev;
      idle += dt;
      if (!dragging && idle > 2) t.rotY += dt * 0.15;
      requestAnimationFrame(spin);
    })();
  }

  // red / blue alliance number plates
  document.querySelectorAll("[data-alliance]").forEach((b) => b.addEventListener("click", () => {
    setAlliance(b.dataset.alliance);
    document.querySelectorAll("[data-alliance]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    window.BBX?.sound?.click();
  }));

  // part buttons
  const list = document.getElementById("part-list");
  PARTS.forEach((p) => {
    const b = document.createElement("button");
    b.className = "part-btn";
    b.type = "button";
    b.dataset.cursor = "Isolate";
    b.innerHTML = `<span class="mono gold">${p.no}</span><strong>${p.name}</strong><span class="muted">${p.desc}</span>`;
    b.addEventListener("click", () => {
      const on = robot.state.focus === p.id;
      robot.state.focus = on ? null : p.id;
      list.querySelectorAll(".part-btn").forEach((x) => x.setAttribute("aria-pressed", "false"));
      b.setAttribute("aria-pressed", String(!on));
      if (!on && t.explode < 0.5) { t.explode = 0.8; slider.value = 80; t.dist = 7.2 + 0.8 * 3.4; window.BBX?.sound?.clunk(); }
      window.BBX?.sound?.focus();
    });
    b.setAttribute("aria-pressed", "false");
    list.appendChild(b);
  });
}

