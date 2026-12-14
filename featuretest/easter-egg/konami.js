// Secret: type  ↑ ↑ ↓ ↓ ← → ← → B A  on any page.
// Apotheosis does a victory spin with the flywheel flat out, and team-colour confetti falls.
// On a phone: tap the BossBotix logo 7 times quickly.
// Add to any page:  <script type="module" src="/featuretest/easter-egg/konami.js"></script>
const CODE = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];
const COLOURS = ["#1f55c9", "#ffd83d", "#a3a9b0", "#ffffff", "#45d14e"];
let pos = 0, busy = false;

addEventListener("keydown", (e) => {
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  pos = k === CODE[pos] ? pos + 1 : k === CODE[0] ? 1 : 0;
  if (pos === CODE.length) { pos = 0; celebrate(); }
});
// phones: seven quick taps on the logo
let taps = [];
document.addEventListener("click", (e) => {
  if (!e.target.closest(".lockup, .site-header a[href$='index.html'], .ft-bar a, [data-konami]")) return;
  const now = performance.now();
  taps = taps.filter((t) => now - t < 2500); taps.push(now);
  if (taps.length >= 7) { taps = []; e.preventDefault(); celebrate(); }
}, true);

function celebrate() {
  if (busy) return;
  busy = true;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const robot = window.BBX?.robot;
  if (robot) {
    const t = robot.target, s = robot.state;
    const spin = s.spin ?? 1, rot = t.rotY;
    s.spin = 8; // flywheel flat out
    if (!reduced) t.rotY = rot + Math.PI * 2;
    setTimeout(() => { s.spin = spin; }, 3500);
  }
  window.BBX?.sound?.boot?.();
  toast();
  if (!reduced) confetti();
  setTimeout(() => (busy = false), 4000);
}

function toast() {
  const el = document.createElement("div");
  el.textContent = "33829 says thanks for visiting!";
  Object.assign(el.style, { position: "fixed", left: "50%", top: "18%", transform: "translate(-50%, -50%) rotate(-2deg)", zIndex: 9999,
    font: '700 26px "Permanent Marker", "Marker", cursive', background: "#ffd83d", color: "#2a2e33", padding: "10px 22px", boxShadow: "0 8px 30px rgba(0,0,0,.25)", pointerEvents: "none", transition: "opacity .4s" });
  el.setAttribute("role", "status");
  document.body.appendChild(el);
  setTimeout(() => (el.style.opacity = 0), 2600);
  setTimeout(() => el.remove(), 3100);
}

function confetti() {
  const c = document.createElement("canvas");
  Object.assign(c.style, { position: "fixed", inset: 0, width: "100%", height: "100%", pointerEvents: "none", zIndex: 9998 });
  document.body.appendChild(c);
  const g = c.getContext("2d"), dpr = Math.min(2, devicePixelRatio);
  const W = (c.width = innerWidth * dpr), H = (c.height = innerHeight * dpr);
  // little rectangles, like cut tape and plate offcuts
  const bits = Array.from({ length: 170 }, () => ({
    x: Math.random() * W, y: -Math.random() * H * 0.6, w: (6 + Math.random() * 8) * dpr, h: (3 + Math.random() * 5) * dpr,
    vx: (Math.random() - 0.5) * 2.5 * dpr, vy: (2 + Math.random() * 3) * dpr, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3,
    col: COLOURS[(Math.random() * COLOURS.length) | 0],
  }));
  const t0 = performance.now();
  (function step(now) {
    const age = now - t0;
    g.clearRect(0, 0, W, H);
    g.globalAlpha = Math.max(0, Math.min(1, (4200 - age) / 800));
    for (const b of bits) {
      b.vy += 0.06 * dpr; b.vx *= 0.995; b.x += b.vx + Math.sin((age + b.r * 300) / 300) * 0.6 * dpr; b.y += b.vy; b.r += b.vr;
      g.save(); g.translate(b.x, b.y); g.rotate(b.r); g.fillStyle = b.col; g.fillRect(-b.w / 2, -b.h / 2, b.w, b.h * Math.abs(Math.cos(b.r * 2))); g.restore();
    }
    if (age < 4200) requestAnimationFrame(step); else c.remove();
  })(t0);
}
window.BBX_celebrate = celebrate; // used by the demo page
