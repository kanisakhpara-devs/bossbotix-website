// Drive Apotheosis: a small driving game on a DECODE-style field.
// 1 unit = 1 metre. Field is 3.66 m square, centred on the origin.
// +x is right, +z is towards the audience (camera side).
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, Vector3, Box3, Color,
  PlaneGeometry, BoxGeometry, SphereGeometry, CylinderGeometry, MeshStandardMaterial,
  CanvasTexture, DirectionalLight, HemisphereLight, PMREMGenerator, ACESFilmicToneMapping,
  SRGBColorSpace, PCFShadowMap, RepeatWrapping, GLTFLoader, RoomEnvironment, MeshoptDecoder,
} from "../../assets/vendor/three.min.js";
import { paint } from "../../assets/js/robot3d.js";

const $ = (id) => document.getElementById(id);
const FIELD = 3.66, HALF = FIELD / 2, ROBOT_R = 0.24;
const GOAL = new Vector3(-HALF + 0.32, 0.95, -HALF + 0.32); // blue goal, back left corner
const MATCH = 150;

/* ---------- renderer and scene ---------- */
const canvas = $("cv");
const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.toneMapping = ACESFilmicToneMapping;
renderer.outputColorSpace = SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFShadowMap;
const scene = new Scene();
scene.background = new Color(0x15171a);
scene.environment = new PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.7;
const camera = new PerspectiveCamera(40, 1, 0.05, 50);
scene.add(new HemisphereLight(0xffffff, 0x222222, 0.5));
const sun = new DirectionalLight(0xffffff, 2.4);
sun.position.set(1.5, 6, 3);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -2.5, right: 2.5, top: 2.5, bottom: -2.5, near: 1, far: 15 });
sun.shadow.bias = -0.0005;
scene.add(sun);

/* ---------- field ---------- */
function tileTexture() {
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const g = c.getContext("2d");
  g.fillStyle = "#5c6066"; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.04})`; g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2); }
  g.strokeStyle = "#3d4045"; g.lineWidth = 4; g.strokeRect(0, 0, 256, 256);
  const t = new CanvasTexture(c); t.wrapS = t.wrapT = RepeatWrapping; t.repeat.set(6, 6); t.colorSpace = SRGBColorSpace;
  return t;
}
const floor = new Mesh(new PlaneGeometry(FIELD, FIELD), new MeshStandardMaterial({ map: tileTexture(), roughness: 0.95 }));
floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
const outside = new Mesh(new PlaneGeometry(14, 14), new MeshStandardMaterial({ color: 0x24272b, roughness: 1 }));
outside.rotation.x = -Math.PI / 2; outside.position.y = -0.002; outside.receiveShadow = true; scene.add(outside);

const wallMat = new MeshStandardMaterial({ color: 0xdfe8ee, transparent: true, opacity: 0.18, roughness: 0.1, depthWrite: false });
const railMat = new MeshStandardMaterial({ color: 0xa3a9b0, metalness: 0.9, roughness: 0.35 });
for (const [x, z, w, d] of [[0, -HALF, FIELD, 0.02], [0, HALF, FIELD, 0.02], [-HALF, 0, 0.02, FIELD], [HALF, 0, 0.02, FIELD]]) {
  const wall = new Mesh(new BoxGeometry(w, 0.3, d), wallMat); wall.position.set(x, 0.15, z); scene.add(wall);
  const rail = new Mesh(new BoxGeometry(w + 0.03, 0.03, d + 0.03), railMat); rail.position.set(x, 0.31, z); rail.castShadow = true; scene.add(rail);
}
// tape lines: launch zone triangle in front of the goal
const tapeMat = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 });
function tape(x1, z1, x2, z2) {
  const len = Math.hypot(x2 - x1, z2 - z1);
  const m = new Mesh(new PlaneGeometry(len, 0.05), tapeMat);
  m.rotation.x = -Math.PI / 2; m.rotation.z = -Math.atan2(z2 - z1, x2 - x1);
  m.position.set((x1 + x2) / 2, 0.002, (z1 + z2) / 2); scene.add(m);
}
tape(-HALF, -HALF + 1.8, -HALF + 1.8, -HALF); tape(-0.6, HALF, 0, HALF - 0.6); tape(0, HALF - 0.6, 0.6, HALF);

// the blue goal: an open-topped bin in the corner
const goalMat = new MeshStandardMaterial({ color: 0x1f55c9, roughness: 0.5, metalness: 0.1 });
const goal = new Group();
for (const [x, z, w, d] of [[0, -0.3, 0.62, 0.02], [-0.3, 0, 0.02, 0.62], [0.3, 0.05, 0.02, 0.5], [0.05, 0.3, 0.5, 0.02]]) {
  const p = new Mesh(new BoxGeometry(w, 0.9, d), goalMat); p.position.set(x, 0.45, z); p.castShadow = true; p.receiveShadow = true; goal.add(p);
}
const rim = new Mesh(new BoxGeometry(0.66, 0.04, 0.66), new MeshStandardMaterial({ color: 0xffd83d, roughness: 0.6 }));
rim.position.y = 0.9; goal.add(rim);
goal.position.set(GOAL.x, 0, GOAL.z); scene.add(goal);

/* ---------- artifacts (balls) ---------- */
const BALL_R = 0.0635;
const ballGeo = new SphereGeometry(BALL_R, 24, 16);
const purple = new MeshStandardMaterial({ color: 0x8b5cf6, roughness: 0.55 });
const green = new MeshStandardMaterial({ color: 0x22c55e, roughness: 0.55 });
const balls = []; // { mesh, vel: Vector3|null, flying, scored }
function spawnBall() {
  const m = new Mesh(ballGeo, Math.random() < 0.67 ? purple : green);
  m.castShadow = true;
  let x, z;
  do { x = (Math.random() - 0.5) * (FIELD - 0.4); z = (Math.random() - 0.5) * (FIELD - 0.4); }
  while (Math.hypot(x - GOAL.x, z - GOAL.z) < 0.7 || (robot && Math.hypot(x - robot.pos.x, z - robot.pos.z) < 0.5));
  m.position.set(x, BALL_R, z);
  scene.add(m);
  balls.push({ mesh: m, vel: null });
}

/* ---------- the robot ---------- */
let robot = null;
const model = new Group(); scene.add(model);
let turret = [], turretCentre = new Vector3(), held = [];
async function loadRobot() {
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync(window.BBX_MODELS?.light || "../../assets/models/apotheosis-phone.glb?v=7");
  const root = gltf.scene;
  root.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); paint(o.material); o.castShadow = true; o.receiveShadow = true; } });
  const box = new Box3().setFromObject(root);
  root.position.y -= box.min.y; // sit on the floor
  model.add(root);
  for (const c of root.children) {
    const id = (c.name || "").toLowerCase().split(/[^a-z]/)[0];
    if (id === "turret" || id === "shooter" || id === "vision") { turret.push(c); c.userData.home = c.position.clone(); c.userData.rot = c.rotation.y; }
  }
  const tb = new Box3(); turret.forEach((g) => tb.expandByObject(g));
  root.updateMatrixWorld(true);
  turretCentre = new Box3().setFromObject(turret.find((g) => /turret/.test(g.name)) || turret[0]).getCenter(new Vector3());
  model.worldToLocal(turretCentre);
  robot = { pos: new Vector3(0.9, 0, 1.1), vel: new Vector3(), heading: Math.PI, turn: 0, aim: 0, cooldown: 0 };
}

/* ---------- input ---------- */
const keys = new Set();
addEventListener("keydown", (e) => {
  if (["Space", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  if (e.code === "Space") shoot();
});
addEventListener("keyup", (e) => keys.delete(e.code));
const stick = { x: 0, y: 0 }, turnBtn = { v: 0 };
{
  const el = $("stick"), knob = el.firstElementChild;
  let id = null;
  const move = (e) => {
    const r = el.getBoundingClientRect();
    let x = (e.clientX - r.left - r.width / 2) / (r.width / 2), y = (e.clientY - r.top - r.height / 2) / (r.height / 2);
    const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    stick.x = x; stick.y = y; knob.style.transform = `translate(${x * 38}px, ${y * 38}px)`;
  };
  el.addEventListener("pointerdown", (e) => { id = e.pointerId; el.setPointerCapture(id); move(e); });
  el.addEventListener("pointermove", (e) => { if (e.pointerId === id) move(e); });
  const up = () => { id = null; stick.x = stick.y = 0; knob.style.transform = ""; };
  el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
  const hold = (btn, v) => { btn.addEventListener("pointerdown", () => (turnBtn.v = v)); btn.addEventListener("pointerup", () => (turnBtn.v = 0)); btn.addEventListener("pointerleave", () => (turnBtn.v = 0)); };
  hold($("tl"), 1); hold($("tr"), -1);
  $("tshoot").addEventListener("pointerdown", (e) => { e.preventDefault(); shoot(); });
}

/* ---------- game state ---------- */
let playing = false, timeLeft = MATCH, score = 0;
const best = () => { try { return +localStorage.getItem("bbx-drive-best") || 0; } catch { return 0; } };
$("hiscore").textContent = best() ? `Your best: ${best()} points` : "";

function flash(text) {
  const f = $("flash"); f.textContent = text; f.style.opacity = 1;
  clearTimeout(flash.t); flash.t = setTimeout(() => (f.style.opacity = 0), 700);
}

function shoot() {
  if (!playing || !robot || !held.length || robot.cooldown > 0) return;
  robot.cooldown = 0.35;
  const ball = held.shift();
  // launch from the top of the turret
  const from = turretCentre.clone().add(new Vector3(0, 0.12, 0));
  model.localToWorld(from);
  ball.mesh.position.copy(from);
  ball.mesh.visible = true;
  const to = GOAL.clone().add(new Vector3((Math.random() - 0.5) * 0.08, 0.05, (Math.random() - 0.5) * 0.08));
  const dist = Math.hypot(to.x - from.x, to.z - from.z);
  // longer shots and shooting while moving fast are less accurate
  const err = 0.035 * dist + robot.vel.length() * 0.04;
  to.x += (Math.random() - 0.5) * err * 2; to.z += (Math.random() - 0.5) * err * 2;
  const T = 0.45 + dist * 0.16, g = 9.8;
  ball.vel = new Vector3((to.x - from.x) / T, (to.y - from.y + 0.5 * g * T * T) / T, (to.z - from.z) / T);
  ball.flying = true;
}

function update(dt) {
  if (!robot) return;
  // drive (field-centric): W = away from the camera
  let ix = 0, iz = 0, it = 0;
  if (keys.has("KeyW") || keys.has("ArrowUp")) iz -= 1;
  if (keys.has("KeyS") || keys.has("ArrowDown")) iz += 1;
  if (keys.has("KeyA")) ix -= 1;
  if (keys.has("KeyD")) ix += 1;
  if (keys.has("KeyQ") || keys.has("ArrowLeft")) it += 1;
  if (keys.has("KeyE") || keys.has("ArrowRight")) it -= 1;
  ix += stick.x; iz += stick.y; it += turnBtn.v;
  const l = Math.hypot(ix, iz); if (l > 1) { ix /= l; iz /= l; }
  if (!playing) ix = iz = it = 0;
  const maxV = 1.5, acc = 1 - Math.pow(0.002, dt);
  robot.vel.x += (ix * maxV - robot.vel.x) * acc;
  robot.vel.z += (iz * maxV - robot.vel.z) * acc;
  robot.turn += (it * 3.2 - robot.turn) * acc;
  robot.pos.addScaledVector(robot.vel, dt);
  robot.heading += robot.turn * dt;
  const lim = HALF - ROBOT_R;
  robot.pos.x = Math.max(-lim, Math.min(lim, robot.pos.x));
  robot.pos.z = Math.max(-lim, Math.min(lim, robot.pos.z));
  // keep out of the goal
  const gx = robot.pos.x - GOAL.x, gz = robot.pos.z - GOAL.z;
  if (Math.abs(gx) < 0.31 + ROBOT_R && Math.abs(gz) < 0.31 + ROBOT_R) {
    if (Math.abs(gx) > Math.abs(gz)) robot.pos.x = GOAL.x + Math.sign(gx) * (0.31 + ROBOT_R); else robot.pos.z = GOAL.z + Math.sign(gz) * (0.31 + ROBOT_R);
  }
  model.position.copy(robot.pos);
  model.rotation.y = robot.heading;
  robot.cooldown = Math.max(0, robot.cooldown - dt);

  // turret aims itself at the goal
  const tc = turretCentre.clone(); model.localToWorld(tc);
  const want = Math.atan2(GOAL.x - tc.x, GOAL.z - tc.z) - robot.heading;
  let d = ((want - robot.aim + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
  robot.aim += d * (1 - Math.pow(0.0005, dt));
  const ca = Math.cos(robot.aim), sa = Math.sin(robot.aim);
  for (const g of turret) {
    const h = g.userData.home, px = h.x - turretCentre.x, pz = h.z - turretCentre.z;
    g.position.set(turretCentre.x + px * ca + pz * sa, h.y, turretCentre.z - px * sa + pz * ca);
    g.rotation.y = g.userData.rot + robot.aim;
  }

  // intake: the front of the robot picks up artifacts
  const fwd = new Vector3(Math.sin(robot.heading), 0, Math.cos(robot.heading));
  const mouth = robot.pos.clone().addScaledVector(fwd, 0.2);
  for (const b of balls) {
    if (b.flying || !b.mesh.visible) continue;
    const p = b.mesh.position;
    if (playing && held.length < 3 && Math.hypot(p.x - mouth.x, p.z - mouth.z) < 0.13) {
      b.mesh.visible = false; held.push(b);
      continue;
    }
    // the robot pushes other balls out of the way
    const dx = p.x - robot.pos.x, dz = p.z - robot.pos.z, dd = Math.hypot(dx, dz);
    if (dd < ROBOT_R + BALL_R && dd > 0) { p.x = robot.pos.x + dx / dd * (ROBOT_R + BALL_R); p.z = robot.pos.z + dz / dd * (ROBOT_R + BALL_R); }
    p.x = Math.max(-HALF + BALL_R, Math.min(HALF - BALL_R, p.x));
    p.z = Math.max(-HALF + BALL_R, Math.min(HALF - BALL_R, p.z));
  }

  // flying balls
  for (const b of balls) {
    if (!b.flying) continue;
    b.vel.y -= 9.8 * dt;
    b.mesh.position.addScaledVector(b.vel, dt);
    const p = b.mesh.position;
    const inGoal = Math.abs(p.x - GOAL.x) < 0.29 && Math.abs(p.z - GOAL.z) < 0.29;
    if (b.vel.y < 0 && p.y < 0.9 && inGoal) { // dropped in
      b.flying = false; b.scored = true; b.mesh.visible = false;
      if (playing) { score += 3; flash("+3"); }
    } else if (p.y <= BALL_R) { // missed, lands on the floor
      p.y = BALL_R; b.flying = false; b.vel = null; flash("Miss");
    }
  }
  // keep artifacts on the field
  for (let i = balls.length - 1; i >= 0; i--) if (balls[i].scored) { scene.remove(balls[i].mesh); balls.splice(i, 1); }
  if (balls.filter((b) => b.mesh.visible && !b.flying).length + held.length < 9) spawnBall();

  if (playing) {
    timeLeft -= dt;
    if (timeLeft <= 0) end();
  }
  $("time").textContent = `${Math.floor(Math.max(0, timeLeft) / 60)}:${String(Math.ceil(Math.max(0, timeLeft)) % 60).padStart(2, "0")}`;
  $("score").textContent = score;
  $("load").textContent = `${held.length}/3`;
}

function start() {
  score = 0; timeLeft = MATCH; held = [];
  for (const b of balls) scene.remove(b.mesh);
  balls.length = 0;
  for (let i = 0; i < 12; i++) spawnBall();
  Object.assign(robot, { pos: new Vector3(0.9, 0, 1.1), heading: Math.PI });
  robot.vel.set(0, 0, 0);
  $("menu").hidden = true; playing = true; canvas.focus?.();
}
function end() {
  playing = false;
  const b = best();
  if (score > b) { try { localStorage.setItem("bbx-drive-best", score); } catch {} }
  $("menu").hidden = false;
  $("menu").querySelector("h1").textContent = `${score} points`;
  $("menu").querySelector("p").textContent = score > b ? "New best! The real Apotheosis scored from anywhere on the field, even on the move." : `Your best is ${Math.max(b, score)}. Shots from close in, while standing still, almost never miss.`;
  $("hiscore").textContent = "";
  $("start").textContent = "Play again";
}
$("start").addEventListener("click", () => robot && start());

/* ---------- loop ---------- */
function resize() {
  const r = canvas.getBoundingClientRect();
  renderer.setSize(r.width, r.height, false);
  camera.aspect = r.width / r.height;
  // fit the whole field on screen, portrait phones included
  const fit = camera.aspect < 1 ? 1.42 / camera.aspect : 1.02;
  camera.position.set(0, 3.3 * fit, 3.7 * fit);
  camera.lookAt(0, 0, 0.25);
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(canvas); resize();
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  update(dt);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
$("start").disabled = true; $("start").textContent = "Loading robot…";
loadRobot().then(() => {
  for (let i = 0; i < 12; i++) spawnBall();
  $("start").disabled = false; $("start").textContent = "Start match";
});
requestAnimationFrame(frame);
window.__game = { get robot() { return robot; }, get score() { return score; }, get held() { return held.length; }, balls, start, shoot, keys };
