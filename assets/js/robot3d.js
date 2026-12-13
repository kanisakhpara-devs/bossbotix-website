// BossBotix 3D robot: builds Apotheosis (a stand-in model until the real
// Onshape export is dropped in at assets/models/apotheosis.glb), explodes it,
// and projects part callouts onto the page.

import {
  WebGLRenderer, Scene, Box3, PerspectiveCamera, Group, Mesh, Vector3,
  CylinderGeometry, TorusGeometry, PlaneGeometry,
  MeshStandardMaterial, MeshBasicMaterial, CanvasTexture,
  DirectionalLight, HemisphereLight, PMREMGenerator,
  ACESFilmicToneMapping, SRGBColorSpace, MathUtils,
  GLTFLoader, RoomEnvironment, RoundedBoxGeometry, MeshoptDecoder,
} from "../vendor/three.min.js";

// The real robot, exported from Onshape and processed for the web.
// Phones get a lighter copy (fasteners removed, fewer triangles).
const PHONE = matchMedia("(pointer: coarse)").matches || innerWidth < 820;
export const MODEL_URL = PHONE ? "assets/models/apotheosis-phone.glb" : "assets/models/apotheosis.glb";

// Part list. Edit names and descriptions here.
// If you export a real model, name the top-level parts in Onshape with these
// ids (drive, chassis, turret, shooter, vision, intake, electronics, battery)
// and they will explode the same way.
export const PARTS = [
  { id: "drive",       no: "01", name: "Swyft Drive v2",   desc: "Four mecanum drive modules, so the robot can strafe in any direction without turning." },
  { id: "turret",      no: "02", name: "Auto-tracking turret", desc: "Swings the shooter to face the goal by itself. The driver never has to aim." },
  { id: "shooter",     no: "03", name: "Flywheel shooter", desc: "Scores from anywhere on the field, even while the robot is moving." },
  { id: "vision",      no: "04", name: "Limelight vision", desc: "Reads the AprilTags on the field to find the goal and feed the turret." },
  { id: "chassis",     no: "05", name: "Tilting chassis",  desc: "Tilts to fit the parking box and leave room for an alliance partner, so both robots score parking." },
  { id: "intake",      no: "06", name: "Intake",           desc: "Front rollers that pull game pieces in and feed the shooter." },
  { id: "electronics", no: "07", name: "Control and Expansion Hubs", desc: "The robot's brain: runs our code and talks to every motor and sensor." },
  { id: "battery",     no: "08", name: "Battery",          desc: "12 V pack, mounted low to keep the centre of gravity down." },
];

// Where each part flies to when fully exploded (scene units, robot is ~1.5 wide).
const OFFSETS = {
  chassis:     [0, 0, 0],
  intake:      [0, 0.1, 1.15],
  electronics: [0, 1.05, -1.25],
  battery:     [0, -0.75, -0.6],
  turret:      [0, 0.75, 0],
  shooter:     [0, 1.45, -0.15],
  vision:      [0, 2.25, 0.55],
};
const S = 0.1; // inches to scene units

function mats(part) {
  return {
    alu:   new MeshStandardMaterial({ color: 0xb9c0c8, metalness: 0.85, roughness: 0.32 }),
    dark:  new MeshStandardMaterial({ color: 0x1b2027, metalness: 0.4, roughness: 0.55 }),
    gold:  new MeshStandardMaterial({ color: 0xffd83d, metalness: 0.35, roughness: 0.35 }),
    blue:  new MeshStandardMaterial({ color: 0x56aeff, metalness: 0.1, roughness: 0.2, transparent: true, opacity: 0.55 }),
    rubber:new MeshStandardMaterial({ color: 0x23272d, metalness: 0.0, roughness: 0.9 }),
    lens:  new MeshStandardMaterial({ color: 0x3ddc84, emissive: 0x3ddc84, emissiveIntensity: 0.9, roughness: 0.2 }),
    part,
  };
}

function box(w, h, d, m, x = 0, y = 0, z = 0) {
  const r = Math.min(w, h, d) * S * 0.18;
  const o = new Mesh(new RoundedBoxGeometry(w * S, h * S, d * S, 3, r), m);
  o.position.set(x * S, y * S, z * S);
  return o;
}
function cyl(r, len, m, x = 0, y = 0, z = 0, axis = "y", seg = 32) {
  const o = new Mesh(new CylinderGeometry(r * S, r * S, len * S, seg), m);
  if (axis === "x") o.rotation.z = Math.PI / 2;
  if (axis === "z") o.rotation.x = Math.PI / 2;
  o.position.set(x * S, y * S, z * S);
  return o;
}

function buildProcedural() {
  const root = new Group();
  const groups = {};
  const add = (id, g) => { g.name = id; groups[id] = g; root.add(g); return g; };

  // Chassis: 15 in square frame of channel with a polycarbonate deck.
  {
    const m = mats("chassis"), g = new Group();
    for (const z of [-6.75, 6.75]) g.add(box(15, 1.5, 1.5, m.alu, 0, 2.5, z));
    for (const x of [-6.75, 6.75]) g.add(box(1.5, 1.5, 12, m.alu, x, 2.5, 0));
    g.add(box(13.5, 0.12, 12, m.blue, 0, 3.3, 0));
    g.add(box(1.5, 1.5, 12, m.alu, 0, 2.5, 0));
    // tilt hinge at the rear
    g.add(cyl(0.5, 12, m.gold, 0, 1.9, -6.8, "x"));
    add("chassis", g);
  }

  // Drive: four modules, each its own group so they fly out to the corners.
  {
    const g = new Group();
    const corners = [[-6, 5.5], [6, 5.5], [-6, -5.5], [6, -5.5]];
    corners.forEach(([x, z], i) => {
      const m = mats("drive");
      const mod = new Group();
      mod.add(box(1.6, 4.2, 4.6, m.alu, 0, 2.2, 0));
      const wheel = cyl(1.9, 1.3, m.rubber, 0, 1.9, 0, "x", 40);
      mod.add(wheel);
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        const roller = cyl(0.28, 1.5, m.dark, 0, 1.9 + Math.sin(a) * 1.75, Math.cos(a) * 1.75, "x", 10);
        roller.rotation.y = (i % 2 ? 1 : -1) * Math.PI / 4;
        mod.add(roller);
      }
      mod.add(cyl(0.75, 2.6, m.gold, 0, 4.6, 0.8, "y", 24));
      mod.position.set(x * S + (x > 0 ? 0.08 : -0.08), 0, z * S);
      mod.userData.offset = new Vector3(Math.sign(x) * 0.95, -0.35, Math.sign(z) * 0.95);
      mod.userData.spin = { axis: "x", speed: 0 };
      g.add(mod);
    });
    add("drive", g);
  }

  // Battery under the deck.
  { const m = mats("battery"), g = new Group(); g.add(box(5.5, 1.9, 3.2, m.dark, 0, 1.2, -1.5)); g.add(box(1.4, 0.4, 0.6, m.gold, -1.8, 2.35, -1.5)); add("battery", g); }

  // Electronics at the rear of the deck.
  {
    const m = mats("electronics"), g = new Group();
    g.add(box(5.6, 0.9, 4.1, m.dark, -1.8, 3.9, -4.3));
    g.add(box(5.6, 0.9, 4.1, m.dark, 3.2, 3.9, -4.3));
    g.add(box(0.8, 0.2, 2.2, m.gold, -1.8, 4.4, -4.3));
    add("electronics", g);
  }

  // Intake: rollers across the front.
  {
    const m = mats("intake"), g = new Group();
    g.add(box(1, 3, 3, m.alu, -6.2, 4.2, 7.8));
    g.add(box(1, 3, 3, m.alu, 6.2, 4.2, 7.8));
    for (const [y, z] of [[3.4, 8.6], [5.2, 7.6]]) {
      g.add(cyl(0.3, 12, m.alu, 0, y, z, "x", 16));
      for (let k = -5; k <= 5; k += 2) g.add(cyl(1.0, 0.5, m.blue, k, y, z, "x", 20));
    }
    add("intake", g);
  }

  // Turret ring and plate.
  {
    const m = mats("turret"), g = new Group();
    const ring = new Mesh(new TorusGeometry(3.1 * S, 0.35 * S, 16, 64), m.gold);
    ring.rotation.x = Math.PI / 2; ring.position.y = 3.9 * S; g.add(ring);
    g.add(cyl(3.6, 0.35, m.alu, 0, 4.4, 0, "y", 64));
    g.add(cyl(0.9, 1.6, m.dark, 3.3, 3.8, 0, "y", 20));
    add("turret", g);
  }

  // Shooter: side plates, flywheel, hood.
  {
    const m = mats("shooter"), g = new Group();
    for (const x of [-2.4, 2.4]) g.add(box(0.25, 5.2, 6.2, m.gold, x, 7.4, 0.3));
    const fly = new Group();
    fly.add(cyl(1.7, 4.4, m.alu, 0, 0, 0, "x", 48));
    fly.add(cyl(1.85, 0.5, m.rubber, -1.2, 0, 0, "x", 48));
    fly.add(cyl(1.85, 0.5, m.rubber, 1.2, 0, 0, "x", 48));
    fly.position.set(0, 7.6 * S, -0.4 * S);
    fly.userData.flywheel = true;
    g.add(fly);
    const hood = new Mesh(new CylinderGeometry(3.3 * S, 3.3 * S, 4.6 * S, 40, 1, true, -0.1, 1.9), m.dark);
    hood.rotation.z = Math.PI / 2; hood.position.set(0, 7.6 * S, -0.4 * S); g.add(hood);
    g.add(cyl(0.9, 2.2, m.dark, -3.4, 7.6, -0.4, "x", 24));
    add("shooter", g);
  }

  // Limelight camera on top of the shooter.
  {
    const m = mats("vision"), g = new Group();
    g.add(box(3.2, 1.2, 2.2, m.dark, 0, 10.6, 2.0));
    const lens = cyl(0.45, 0.3, m.lens, 0, 10.6, 3.15, "z", 24); g.add(lens);
    g.add(box(3.4, 0.15, 2.4, m.gold, 0, 9.95, 2.0));
    add("vision", g);
  }

  for (const [id, g] of Object.entries(groups)) {
    if (id === "drive") continue;
    g.userData.offset = new Vector3(...(OFFSETS[id] || [0, 0, 0]));
  }
  root.position.y = -0.55;
  return { root, groups };
}

// Soft contact shadow under the robot.
function contactShadow() {
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const ctx = c.getContext("2d");
  const grd = ctx.createRadialGradient(128, 128, 10, 128, 128, 128);
  grd.addColorStop(0, "rgba(0,0,0,0.75)"); grd.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = grd; ctx.fillRect(0, 0, 256, 256);
  const m = new Mesh(new PlaneGeometry(3.4, 3.4), new MeshBasicMaterial({ map: new CanvasTexture(c), transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = -0.56;
  return m;
}

async function tryLoadGLB(url) {
  if (!url) return null;
  try {
    const head = await fetch(url, { method: "HEAD" });
    const type = head.headers.get("content-type") || "";
    if (!head.ok || type.includes("text/html")) return null;
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const gltf = await loader.loadAsync(url);
    return gltf.scene;
  } catch { return null; }
}

function useGLB(scene) {
  // The file is already centred, sitting on the floor, intake towards +Z,
  // with top-level groups named after the PARTS ids. Fit it to ~1.6 units.
  const root = new Group();
  const groups = {};
  const bb = new Box3().setFromObject(scene);
  const size = bb.getSize(new Vector3());
  const k = 1.6 / Math.max(size.x, size.z);
  const holder = new Group();
  holder.add(scene);
  holder.scale.setScalar(k);
  holder.position.y = -0.55;
  root.add(holder);
  for (const child of [...scene.children]) {
    const id = (child.name || "").toLowerCase().split(/[^a-z]/)[0];
    if (!(id in OFFSETS) && id !== "drive") continue;
    groups[id] = child;
    // each group gets its own materials so one part can be highlighted alone
    const cache = new Map();
    child.traverse((o) => {
      if (!o.isMesh) return;
      if (!cache.has(o.material)) {
        const m = o.material.clone();
        // Onshape's light greys read as white plastic on screen. Match the
        // CAD view instead: dark anodised plates, mid-grey hardware, and keep
        // the real colours (green wheels, yellow motors, the blue plate).
        const hsl = {}; m.color.getHSL(hsl);
        if (hsl.s < 0.15) {
          if (hsl.l > 0.55) m.color.set(0x34393f);
          else if (hsl.l > 0.3) m.color.set(0x6d737a);
          else m.color.set(0x1d2126);
          m.metalness = 0.55; m.roughness = 0.42;
        } else if (hsl.h > 0.5 && hsl.h < 0.62) {
          m.color.set(0x1f55c9); m.metalness = 0.1; m.roughness = 0.5;
        } else {
          m.metalness = Math.min(0.3, m.metalness ?? 0); m.roughness = Math.max(0.4, m.roughness ?? 0.5);
        }
        cache.set(o.material, m);
      }
      o.material = cache.get(o.material);
    });
    if (id === "drive") {
      for (const corner of child.children) {
        const c = new Box3().setFromObject(corner).getCenter(new Vector3()).sub(new Box3().setFromObject(scene).getCenter(new Vector3()));
        corner.userData.offset = new Vector3(Math.sign(c.x) * 0.6, -0.25, Math.sign(c.z) * 0.6).divideScalar(k);
      }
    } else {
      child.userData.offset = new Vector3(...OFFSETS[id]).divideScalar(k);
    }
  }
  return { root, groups };
}

export function createRobot(canvas, { onFrame } = {}) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = SRGBColorSpace;

  const scene = new Scene();
  scene.environment = new PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 1.1;
  const key = new DirectionalLight(0xffffff, 2.2); key.position.set(3, 6, 4); scene.add(key);
  const rim = new DirectionalLight(0x56aeff, 1.6); rim.position.set(-4, 3, -5); scene.add(rim);
  scene.add(new HemisphereLight(0xffffff, 0x0a0c0f, 0.4));

  const camera = new PerspectiveCamera(30, 1, 0.1, 100);
  const pivot = new Group(); scene.add(pivot);
  let model = { root: new Group(), groups: {} };
  pivot.add(model.root);
  pivot.add(contactShadow());
  const setHomes = () => {
    for (const g of Object.values(model.groups)) g.userData.home = g.position.clone();
    model.groups.drive?.children.forEach((m) => (m.userData.home = m.position.clone()));
  };
  const loaded = tryLoadGLB(MODEL_URL).then((glb) => {
    pivot.remove(model.root);
    model = glb ? useGLB(glb) : buildProcedural();
    setHomes();
    pivot.add(model.root);
    model.root.scale.setScalar(0.001);
    reveal = 0;
    canvas.dispatchEvent(new CustomEvent("robot-ready", { detail: { real: !!glb } }));
    return !!glb;
  });

  const state = { explode: 0, rotY: -0.6, tilt: 0.32, dist: 7, shift: 0.2, shiftY: 0, focus: null, spin: 1 };
  const target = { ...state };
  let w = 0, h = 0, running = false, visible = true, last = performance.now(), reveal = 1;

  function resize() {
    const r = canvas.getBoundingClientRect();
    w = Math.max(1, r.width); h = Math.max(1, r.height);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  function apply(dt) {
    const k = 1 - Math.pow(0.0015, dt); // frame-rate independent smoothing
    for (const key of ["explode", "rotY", "tilt", "dist", "shift", "shiftY"]) state[key] += (target[key] - state[key]) * k;
    const e = ease(MathUtils.clamp(state.explode, 0, 1));

    for (const [id, g] of Object.entries(model.groups)) {
      if (id === "drive" && g.children.length && g.children[0].userData.offset) {
        g.children.forEach((m) => m.position.copy(m.userData.home).addScaledVector(m.userData.offset, e));
      } else if (g.userData.home) {
        g.position.copy(g.userData.home).addScaledVector(g.userData.offset, e);
        g.rotation.y = id === "turret" || id === "shooter" || id === "vision" ? e * 0.35 : 0;
      }
      const lit = state.focus === null ? 0 : (state.focus === id ? 1 : -1);
      g.traverse((o) => {
        if (!o.isMesh || !o.material || o.material === undefined) return;
        const mat = o.material;
        if (mat.userData.baseOpacity === undefined) { mat.userData.baseOpacity = mat.opacity; mat.userData.baseTransparent = mat.transparent; }
        const goal = lit < 0 ? 0.18 : mat.userData.baseOpacity;
        mat.opacity += (goal - mat.opacity) * k;
        mat.transparent = mat.opacity < 0.999 || mat.userData.baseTransparent;
        mat.depthWrite = mat.opacity > 0.5;
      });
    }

    // spin flywheel and wheels
    model.root.traverse((o) => {
      if (o.userData.flywheel) o.rotation.x -= dt * 22 * state.spin;
    });

    if (reveal < 1) { reveal = Math.min(1, reveal + dt * 1.6); const r = 1 - Math.pow(1 - reveal, 3); model.root.scale.setScalar(0.85 + 0.15 * r); model.root.position.y = (1 - r) * -0.15; }
    pivot.rotation.y = state.rotY;
    const d = state.dist;
    const ly = 0.35 + e * 0.65;
    camera.position.set(0, Math.sin(state.tilt) * d + ly, Math.cos(state.tilt) * d);
    camera.lookAt(0, ly, 0);
    if (Math.abs(state.shift) > 0.001 || Math.abs(state.shiftY) > 0.001) camera.setViewOffset(w, h, -state.shift * w, state.shiftY * h, w, h);
    else camera.clearViewOffset();
  }

  const tmpV = new Vector3();
  const tmpB = new Box3();
  function project(id) {
    const g = model.groups[id];
    if (!g) return null;
    tmpB.setFromObject(g);
    if (tmpB.isEmpty()) return null;
    tmpB.getCenter(tmpV);
    tmpV.project(camera);
    return { x: (tmpV.x * 0.5 + 0.5) * w, y: (-tmpV.y * 0.5 + 0.5) * h };
  }

  function frame(now) {
    if (!running) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    apply(dt);
    renderer.render(scene, camera);
    if (onFrame) onFrame({ state, project, w, h });
    requestAnimationFrame(frame);
  }
  function start() { if (running || !visible || document.hidden) return; running = true; last = performance.now(); requestAnimationFrame(frame); }
  function stop() { running = false; }

  new IntersectionObserver(([en]) => { visible = en.isIntersecting; visible ? start() : stop(); }).observe(canvas);
  document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()));
  start();

  return { target, state, start, stop, project, loaded, renderOnce: () => { apply(1); renderer.render(scene, camera); } };
}
