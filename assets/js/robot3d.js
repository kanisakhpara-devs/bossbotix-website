// BossBotix 3D robot: builds Apotheosis (a stand-in model until the real
// Onshape export is dropped in at assets/models/apotheosis.glb), explodes it,
// and projects part callouts onto the page.

import {
  WebGLRenderer, Scene, Box3, PerspectiveCamera, Group, Mesh, Vector3,
  CylinderGeometry, TorusGeometry, PlaneGeometry,
  MeshStandardMaterial, MeshBasicMaterial, CanvasTexture,
  DirectionalLight, HemisphereLight, PMREMGenerator, Matrix4,
  ACESFilmicToneMapping, SRGBColorSpace, MathUtils,
  PCFShadowMap, ShadowMaterial, CubeCamera, WebGLCubeRenderTarget, HalfFloatType,
  WebGLRenderTarget, ShaderMaterial, BufferAttribute, OrthographicCamera, FloatType, DataTexture, RGBAFormat,
  EquirectangularReflectionMapping, LinearSRGBColorSpace, NormalBlending,
  GLTFLoader, RoomEnvironment, RoundedBoxGeometry, MeshoptDecoder,
} from "../vendor/three.min.js";
import { pickQuality, frameWatch, lower, TIERS } from "./quality.js";
import { addWear, WEAR_KIND } from "./wear.js";

// The real robot, exported from Onshape and processed for the web.
// Phones get a lighter copy (fasteners removed, fewer triangles).
const PHONE = matchMedia("(pointer: coarse)").matches || innerWidth < 820;
// Bump MODEL_VERSION whenever you replace the .glb files, so browsers fetch the new ones.
const MODEL_VERSION = "9";
// (window.BBX_MODELS can point somewhere else, used only by private test previews)
const modelURL = (light) => (window.BBX_MODELS ? window.BBX_MODELS[light ? "light" : "full"] : (light ? "assets/models/apotheosis-phone.glb" : "assets/models/apotheosis.glb") + "?v=" + MODEL_VERSION);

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
// The flat aluminium plates around the chassis, and where each flies to. "from" and "to" are where the
// plate's two faces sit, in inches from the middle of the robot (x = sideways, y = up from the floor,
// z = towards the intake). Meshes named in "take" that sit out past "beyond" ride along with it.
const PLATES = [
  { id: "plate-left",  axis: 0, from: -6.3, to: -5.95, offset: [-0.5, 0.05, 0], beyond: -5.7, take: /numberplate|digits|polycarb/ },
  { id: "plate-right", axis: 0, from: 5.9,  to: 6.3,   offset: [0.5, 0.05, 0],  beyond: 5.7,  take: /numberplate|digits|polycarb/ },
  { id: "plate-back",  axis: 2, from: -8.2, to: -7.9,  offset: [0, 0.05, -0.55] },
  { id: "plate-top",   axis: 1, from: 9.44, to: 9.65,  offset: [0, 0.32, 0] },
];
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


async function tryLoadGLB(url, onProgress) {
  if (!url) return null;
  try {
    const head = await fetch(url, { method: "HEAD" });
    const type = head.headers.get("content-type") || "";
    if (!head.ok || type.includes("text/html")) return null;
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const gltf = await loader.loadAsync(url, (e) => {
      if (e.total) onProgress?.(e.loaded / e.total);
    });
    return gltf.scene;
  } catch { return null; }
}

// Colours chosen part by part. Category names come from tools/process-model.mjs.
export const COLOURS = {
  silver:      { c: 0xa3a9b0, metal: 0.9,  rough: 0.32 },  // plates, decks, channel, intake frame
  darkgrey:    { c: 0x4a4f56, metal: 0.55, rough: 0.48 },  // shooter frame and hood
  roller:      { c: 0x4a4f56, metal: 0.1,  rough: 0.85 },  // Swyft wheel rollers
  wheelhub:    { c: 0xf2c200, metal: 0,    rough: 0.5 },   // intake vector wheels: yellow plastic body
  vecroller:   { c: 0x17191c, metal: 0,    rough: 0.45 },  // intake vector wheels: smooth black plastic rollers
  digits:      { c: 0xf4f5f6, metal: 0,    rough: 0.5 },   // the raised 33829 on the number plates
  drivebody:   { c: 0x16181b, metal: 0.35, rough: 0.55 },  // Swyft module bodies
  ringgear:    { c: 0x16181b, metal: 0.35, rough: 0.5 },   // turret ring gear
  bearing:     { c: 0x4a4f56, metal: 0.6,  rough: 0.4 },   // 6 in turret bearing
  gear:        { c: 0x4a4f56, metal: 0.5,  rough: 0.45 },  // gears and pulleys
  shaft:       { c: 0xd9dcdf, metal: 0.95, rough: 0.22 },  // steel shafts
  fastener:    { c: 0xd9dcdf, metal: 0.95, rough: 0.25 },  // screws, nuts, washers
  black:       { c: 0x141619, metal: 0.3,  rough: 0.5 },   // motor cans, REV motors
  gobilda:     { c: 0xf5c400, metal: 0.2,  rough: 0.45 },  // goBILDA Yellow Jacket gearboxes
  hub:         { c: 0x3a3e44, metal: 0.2,  rough: 0.6 },   // REV Control and Expansion Hubs
  intakewheel: { c: 0x45d14e, metal: 0.0,  rough: 0.7 },   // compliant wheels
  flywheel:    { c: 0x45d14e, metal: 0.1,  rough: 0.55 },  // flywheel
  battery:     { c: 0x141619, metal: 0.2,  rough: 0.6 },
  greekplate:  { c: 0xb8e2f4, metal: 0.15, rough: 0.4 },  // the plate with the Greek lettering
};
export const ALLIANCE = { blue: 0x1f55c9, red: 0xd22630 };
const plateMats = new Set();
let alliance = "blue";
export function setAlliance(name) {
  alliance = name;
  plateMats.forEach((m) => m.color.set(ALLIANCE[name]));
}

let plateTex = null;
function plateTexture() {
  if (plateTex) return plateTex;
  const c = document.createElement("canvas"); c.width = 1024; c.height = 400;
  const ctx = c.getContext("2d");
  const draw = () => {
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.font = '800 340px "Barlow Condensed", "Arial Narrow", sans-serif';
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillStyle = "#ffffff";
    ctx.fillText("33829", c.width / 2, c.height / 2 + 12, c.width * 0.96);
    plateTex.needsUpdate = true;
  };
  plateTex = new CanvasTexture(c);
  plateTex.colorSpace = SRGBColorSpace;
  plateTex.anisotropy = 8;
  draw();
  document.fonts?.load('800 340px "Barlow Condensed"').then(draw).catch(() => {});
  return plateTex;
}

export function paint(m) {
  const cat = (m.name || "").startsWith("cat:") ? m.name.slice(4) : null;
  if (cat === "polycarb") {
    // clear 2 mm polycarbonate: you see the number plate through it
    m.color.set(0xdfe8ee); m.metalness = 0; m.roughness = 0.08;
    m.transparent = true; m.opacity = 0.22; m.depthWrite = false;
  } else if (cat === "numberplate") {
    m.color.set(ALLIANCE[alliance]); m.metalness = 0.15; m.roughness = 0.45;
    plateMats.add(m);
  } else if (cat === "vision") {
    // Limelight: black body, white lettering, a glassy lens you can see
    const hsl = {}; m.color.getHSL(hsl);
    if (hsl.l > 0.8) { m.color.set(0xf1f2f3); m.roughness = 0.6; m.metalness = 0; }
    else if (hsl.s > 0.3) { m.color.set(0x2b5fa8); m.metalness = 0.2; m.roughness = 0.05; m.emissive?.set(0x0e2a55); }
    else if (hsl.l < 0.1 && m.name.includes("vision")) { m.color.set(0x0a0b0d); m.metalness = 0.1; m.roughness = 0.35; }
    else { m.color.set(0x0a0b0d); m.metalness = 0.1; m.roughness = 0.35; }
  } else if (cat && COLOURS[cat]) {
    const k = COLOURS[cat]; m.color.set(k.c); m.metalness = k.metal; m.roughness = k.rough;
  }
}

// Shading for flat machined faces. The web export smooths the light across hard edges, which shows up as
// creases on big flat faces with holes in them (the Limelight's front). This works the shading out again,
// smoothing only between faces that meet at less than the given angle.
function crispNormals(geometry, degrees = 32) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  const src = g.attributes.position, n = src.count, limit = Math.cos(degrees * Math.PI / 180);
  const pos = new Float32Array(n * 3), out = new Float32Array(n * 3), face = new Float32Array(n);
  for (let i = 0; i < n; i++) { pos[i * 3] = src.getX(i); pos[i * 3 + 1] = src.getY(i); pos[i * 3 + 2] = src.getZ(i); }
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), sum = new Vector3();
  const flat = []; // one normal per triangle, as long as the triangle is big
  const at = new Map(); // corner position -> triangles touching it
  for (let t = 0; t < n / 3; t++) {
    a.fromArray(pos, t * 9); b.fromArray(pos, t * 9 + 3); c.fromArray(pos, t * 9 + 6);
    flat.push(b.sub(a).cross(c.sub(a)).clone());
    for (let k = 0; k < 3; k++) {
      const j = (t * 3 + k) * 3, key = pos[j] + "," + pos[j + 1] + "," + pos[j + 2];
      const list = at.get(key); list ? list.push(t) : at.set(key, [t]);
    }
  }
  const unit = flat.map((f) => f.clone().normalize());
  for (let i = 0; i < n; i++) {
    const t = (i / 3) | 0;
    sum.set(0, 0, 0);
    for (const o of at.get(pos[i * 3] + "," + pos[i * 3 + 1] + "," + pos[i * 3 + 2])) if (unit[o].dot(unit[t]) > limit) sum.add(flat[o]);
    (sum.lengthSq() ? sum.normalize() : sum.copy(unit[t])).toArray(out, i * 3);
  }
  g.setAttribute("position", new BufferAttribute(pos, 3));
  g.setAttribute("normal", new BufferAttribute(out, 3));
  return g;
}

// Cut the outer plates out of the chassis so they can fly apart on their own. In the CAD export they are
// fused with the rest of the frame, so this sorts triangles: a plate is any large flat patch lying in one of
// the PLATES positions. The vertices are shared, only the triangle lists are split.
function splitPlates(chassis) {
  const INCH = 0.0254; // the file is in metres, already centred and sitting on the floor
  const meshes = [];
  chassis.traverse((o) => o.isMesh && o.geometry.index && meshes.push(o));
  const panels = PLATES.map((p) => { const g = new Group(); g.name = p.id; g.userData.panel = true; g.userData.offset = new Vector3(...p.offset); return g; });
  for (const mesh of meshes) {
    const cat = mesh.material.name || "", idx = mesh.geometry.index.array, src = mesh.geometry.attributes.position;
    const v = new Vector3(), P = new Float32Array(src.count * 3);
    for (let i = 0; i < src.count; i++) v.fromBufferAttribute(src, i).applyMatrix4(mesh.matrixWorld).divideScalar(INCH).toArray(P, i * 3);
    const owner = new Int8Array(idx.length / 3).fill(-1);
    PLATES.forEach((p, pi) => {
      if (p.take?.test(cat)) {
        for (let t = 0; t < owner.length; t++) { const x = P[idx[t * 3] * 3 + p.axis]; if (p.beyond < 0 ? x < p.beyond : x > p.beyond) owner[t] = pi; }
        return;
      }
      if (!/silver/.test(cat)) return;
      // triangles lying in the plate's thickness, joined up into patches
      const tris = [];
      for (let t = 0; t < owner.length; t++) {
        if (owner[t] >= 0) continue;
        let inside = true;
        for (let k = 0; k < 3 && inside; k++) { const x = P[idx[t * 3 + k] * 3 + p.axis]; inside = x >= p.from && x <= p.to; }
        if (inside) tris.push(t);
      }
      const parent = tris.map((_, i) => i), find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
      const seen = new Map();
      tris.forEach((t, i) => { for (let k = 0; k < 3; k++) {
        const j = idx[t * 3 + k] * 3, key = `${P[j].toFixed(2)},${P[j + 1].toFixed(2)},${P[j + 2].toFixed(2)}`;
        seen.has(key) ? (parent[find(i)] = find(seen.get(key))) : seen.set(key, i);
      } });
      const boxes = new Map();
      tris.forEach((t, i) => { const r = find(i); if (!boxes.has(r)) boxes.set(r, new Box3()); for (let k = 0; k < 3; k++) boxes.get(r).expandByPoint(v.fromArray(P, idx[t * 3 + k] * 3)); });
      // small patches are just the ends of bolts and spacers that touch the plate
      tris.forEach((t, i) => { const s = boxes.get(find(i)).getSize(v); if (Math.max(s.x, s.y, s.z) > 5) owner[t] = pi; });
    });
    if (owner.every((o) => o < 0)) continue;
    const lists = [...PLATES, 0].map(() => []);
    for (let t = 0; t < owner.length; t++) lists[owner[t] < 0 ? PLATES.length : owner[t]].push(idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]);
    lists.forEach((list, i) => {
      if (!list.length) return;
      const g = mesh.geometry.clone(); g.setIndex(list);
      if (i === PLATES.length) { mesh.geometry = g; return; }
      const part = new Mesh(g, mesh.material);
      chassis.updateWorldMatrix(true, false);
      part.applyMatrix4(new Matrix4().copy(chassis.matrixWorld).invert().multiply(mesh.matrixWorld));
      panels[i].add(part);
    });
    if (!lists[PLATES.length].length) mesh.removeFromParent();
  }
  for (const p of panels) if (p.children.length) chassis.add(p);
  chassis.updateMatrixWorld(true);
  splitPinions(chassis, INCH);
}

// The two 20-tooth gears on the top deck that turn the turret. Each becomes its own part, turning about its
// own centre, so they can roll against the turret's 84-tooth ring gear.
const PINION_RATIO = 84 / 20;
const PINIONS = [{ x: -4.136, z: 1.107 }, { x: 5.094, z: -1.841 }]; // inches, y is 9.7
function splitPinions(chassis, INCH) {
  const mesh = chassis.children.find((o) => o.isMesh && /cat:gear/.test(o.material.name));
  if (!mesh) return;
  const deck = chassis.children.find((o) => o.name === "plate-top") || chassis;
  const idx = mesh.geometry.index.array, src = mesh.geometry.attributes.position, v = new Vector3();
  const lists = [...PINIONS.map(() => []), []];
  for (let t = 0; t < idx.length; t += 3) {
    v.fromBufferAttribute(src, idx[t]).applyMatrix4(mesh.matrixWorld).divideScalar(INCH);
    let own = PINIONS.findIndex((p) => v.y > 9.5 && v.y < 9.9 && Math.hypot(v.x - p.x, v.z - p.z) < 1.2);
    if (own < 0) own = PINIONS.length;
    lists[own].push(idx[t], idx[t + 1], idx[t + 2]);
  }
  PINIONS.forEach((p, i) => {
    if (!lists[i].length) return;
    const pivot = new Group();
    pivot.name = "pinion"; pivot.userData.pinion = true;
    pivot.position.copy(deck.worldToLocal(v.set(p.x, 9.7, p.z).multiplyScalar(INCH)));
    deck.add(pivot); pivot.updateWorldMatrix(true, false);
    const g = mesh.geometry.clone(); g.setIndex(lists[i]);
    const part = new Mesh(g, mesh.material);
    part.applyMatrix4(new Matrix4().copy(pivot.matrixWorld).invert().multiply(mesh.matrixWorld));
    pivot.add(part);
  });
  const rest = mesh.geometry.clone(); rest.setIndex(lists[PINIONS.length]); mesh.geometry = rest;
}

function useGLB(scene) {
  // The file is already centred, sitting on the floor, intake towards +Z,
  // with top-level groups named after the PARTS ids. Fit it to ~1.6 units.
  const root = new Group();
  const groups = {};
  scene.updateMatrixWorld(true);
  const frame = scene.children.find((c) => c.name === "chassis");
  if (frame) splitPlates(frame);
  scene.getObjectByName("vision")?.traverse((o) => { if (o.isMesh) o.geometry = crispNormals(o.geometry); });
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
        paint(m);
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
      if (id === "chassis") for (const p of child.children) if (p.userData.panel) p.userData.offset.divideScalar(k);
    }
  }
  return { root, groups };
}

export function createRobot(canvas, { onFrame } = {}) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  // How good can it look on this device? (see quality.js)
  let Q = pickQuality(renderer.getContext());
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, Q.pixelRatio));
  canvas.dataset.quality = Q.name;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = SRGBColorSpace;

  const scene = new Scene();
  scene.environment = new PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.85;
  const key = new DirectionalLight(0xffffff, 2.2); key.position.set(3, 6, 4); scene.add(key);
  const rim = new DirectionalLight(0x56aeff, 1.6); rim.position.set(-4, 3, -5); scene.add(rim);
  scene.add(new HemisphereLight(0xffffff, 0x0a0c0f, 0.4));

  const camera = new PerspectiveCamera(30, 1, 0.1, 100);
  const pivot = new Group(); scene.add(pivot);
  let model = { root: new Group(), groups: {} };
  pivot.add(model.root);
  const contact = contactShadow();
  pivot.add(contact);
  // real shadows from the key light (high and ultra)
  let shadowPlane = null;
  function setShadows(on) {
    renderer.shadowMap.enabled = on;
    key.castShadow = on;
    if (on && !shadowPlane) {
      renderer.shadowMap.type = PCFShadowMap;
      key.shadow.mapSize.set(Q.shadowSize, Q.shadowSize);
      const sc = key.shadow.camera;
      sc.left = -1.5; sc.right = 1.5; sc.top = 1.5; sc.bottom = -1.5; sc.near = 2; sc.far = 14;
      key.shadow.bias = -0.0004; key.shadow.normalBias = 0.015; key.shadow.radius = 4;
      shadowPlane = new Mesh(new PlaneGeometry(7, 7), new ShadowMaterial({ opacity: 0.22 }));
      shadowPlane.rotation.x = -Math.PI / 2; shadowPlane.position.y = -0.553; shadowPlane.receiveShadow = true;
      pivot.add(shadowPlane);
    }
    if (shadowPlane) shadowPlane.visible = on;
    scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
  }
  if (Q.shadows) setShadows(true);
  let labelAt = {};
  const setHomes = () => {
    for (const g of Object.values(model.groups)) g.userData.home = g.position.clone();
    model.groups.drive?.children.forEach((m) => (m.userData.home = m.position.clone()));
    // where each label points, fixed to the part itself. (Measuring the part every frame made the
    // shooter's label shake, because its outline changes size as the flywheel spins.)
    model.root.updateWorldMatrix(true, true);
    labelAt = {};
    for (const [id, g] of Object.entries(model.groups)) {
      // the drive label points at one wheel module, not at the empty space between the four
      const on = id === "drive" ? g.children.find((c) => c.name === "drive-fr") || g : g;
      const b = new Box3().setFromObject(on), c = b.getCenter(new Vector3());
      if (id === "electronics") c.x += (b.max.x - b.min.x) * 0.3; // two hubs: point at one, not the gap
      if (!b.isEmpty()) labelAt[id] = { on, at: on.worldToLocal(c) };
    }
  };
  const loaded = tryLoadGLB(modelURL(PHONE || Q.lightModel), (f) => canvas.dispatchEvent(new CustomEvent("robot-progress", { detail: f }))).then((glb) => {
    pivot.remove(model.root);
    model = glb ? useGLB(glb) : buildProcedural();
    setHomes();
    pivot.add(model.root);
    // part anchors in the robot's own space, for camera shots
    const keepRot = pivot.rotation.y; pivot.rotation.y = 0; pivot.updateMatrixWorld(true);
    anchors = {};
    const addAnchor = (key, obj) => { const b = new Box3().setFromObject(obj); if (!b.isEmpty()) anchors[key] = pivot.worldToLocal(b.getCenter(new Vector3())); };
    for (const [id, g] of Object.entries(model.groups)) addAnchor(id, g);
    model.groups.drive?.children.forEach((c) => addAnchor(c.name, c));
    pinions = [];
    model.root.traverse((o) => o.userData.pinion && pinions.push(o));
    // spin the flywheel about its own centre
    flywheels = [];
    model.root.traverse((o) => {
      if (o.isMesh && /flywheel/.test(o.material?.name || "")) {
        o.geometry.computeBoundingBox();
        const c = o.geometry.boundingBox.getCenter(new Vector3());
        o.geometry.translate(-c.x, -c.y, -c.z); o.position.add(c);
        flywheels.push(o);
      }
    });
    addAnchor("flywheel", flywheels[0] || model.root);
    // intake wheels share one axle, so they spin together about their centre
    intakeWheels = [];
    model.root.traverse((o) => {
      if (o.isMesh && /intakewheel/.test(o.material?.name || "")) {
        o.geometry.computeBoundingBox();
        const c = o.geometry.boundingBox.getCenter(new Vector3());
        o.geometry.translate(-c.x, -c.y, -c.z); o.position.add(c);
        intakeWheels.push(o);
      }
    });
    // the turret swings about the centre of its bearing
    const tg = model.groups.turret;
    if (tg && tg.parent) {
      turretCentre = tg.parent.worldToLocal(new Box3().setFromObject(tg).getCenter(new Vector3()));
    }
    // the CAD's number plate digits barely show on screen, so add a crisp decal.
    // Measured in the robot's own space (the file's coordinates are compressed).
    pivot.updateMatrixWorld(true);
    model.root.traverse((o) => {
      if (!o.isMesh || !/numberplate/.test(o.material?.name || "")) return;
      const pos = o.geometry.attributes.position;
      const sides = {};
      const v = new Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        pivot.worldToLocal(v);
        const k = v.x >= 0 ? 1 : -1;
        (sides[k] = sides[k] || new Box3()).expandByPoint(v);
      }
      for (const [k, b] of Object.entries(sides)) {
        const s = Number(k), size = b.getSize(new Vector3()), c = b.getCenter(new Vector3());
        if (size.z < 0.05 || true) continue; // the CAD has real raised digits now (category "digits"), so no decal
        const back = new Mesh(new PlaneGeometry(size.z * 0.92, size.y * 0.7), new MeshBasicMaterial({ map: plateTexture(), transparent: true, depthWrite: false }));
        back.rotation.y = s * Math.PI / 2;
        back.position.set(s > 0 ? b.max.x + 0.004 : b.min.x - 0.004, c.y, c.z);
        pivot.add(back);
        plateBacks.push(back);
      }
    });
    pivot.updateMatrixWorld(true);
    model.root.traverse((o) => {
      if (!o.isMesh) return;
      const clear = /polycarb/.test(o.material?.name || "");
      o.castShadow = !clear; o.receiveShadow = true;
    });
    if (Q.wear) applyWear();
    pivot.rotation.y = keepRot;
    model.root.scale.setScalar(0.001);
    reveal = 0;
    canvas.dispatchEvent(new CustomEvent("robot-ready", { detail: { real: !!glb } }));
    return !!glb;
  });

  let fading = false;
  const state = { hold: false, explode: 0, rotY: -0.6, tilt: 0.32, dist: 7, shift: 0.2, shiftY: 0, focus: null, spin: 1, driveOut: 0, swing: 0, roll2: 0, mix: 0, fov: 30, roll: 0, camPos: new Vector3(0, 1, 4), look: new Vector3(0, 0.2, 0) };
  const target = { ...state, camPos: state.camPos.clone(), look: state.look.clone() };
  let w = 0, h = 0, running = false, visible = true, last = performance.now(), reveal = 1, anchors = {}, flywheels = [], intakeWheels = [], pinions = [], turretCentre = null, clock = 0, plateBacks = [];

  // Surface wear: each moving part gets its own frame so the pattern sticks to it.
  const wearFrames = []; // [frameObject, restMatrix, uniformMatrix]
  function applyWear() {
    const spinning = new Set([...flywheels, ...intakeWheels]);
    const groupSet = new Set(Object.values(model.groups));
    const frameOf = (o) => {
      if (spinning.has(o)) return o;
      for (let p = o; p && p !== model.root; p = p.parent) {
        if (p.parent === model.groups.drive) return p; // each drive corner moves on its own
        if (p.userData.panel || p.userData.pinion || groupSet.has(p)) return p;
      }
      return model.root;
    };
    const mats = new Map(), frames = new Map();
    model.root.traverse((o) => {
      if (!o.isMesh) return;
      const cat = (o.material?.name || "").replace("cat:", "");
      if (!WEAR_KIND[cat]) return;
      const f = frameOf(o);
      if (!frames.has(f)) { const u = new Matrix4(); frames.set(f, u); wearFrames.push([f, f.matrixWorld.clone(), u]); }
      const keyM = o.material.uuid + f.uuid;
      if (!mats.has(keyM)) {
        const m = o.material.clone();
        m.name = o.material.name;
        if (cat === "numberplate") plateMats.add(m);
        addWear(m, cat, 1 / 1.6, frames.get(f));
        mats.set(keyM, m);
      }
      o.material = mats.get(keyM);
    });
  }
  function updateWear() {
    for (const [f, rest, u] of wearFrames) u.copy(f.matrixWorld).invert().premultiply(rest);
  }

  let capture = null; // { resolve, onProgress } while a photo is being taken
  const prevCam = new Matrix4(), prevProj = new Matrix4();
  function cameraMoved() {
    const a = camera.matrixWorld.elements, b = prevCam.elements, c = camera.projectionMatrix.elements, d = prevProj.elements;
    let diff = 0;
    for (let i = 0; i < 16; i++) diff += Math.abs(a[i] - b[i]) + Math.abs(c[i] - d[i]);
    prevCam.copy(camera.matrixWorld); prevProj.copy(camera.projectionMatrix);
    return diff > 1e-5;
  }
  function settling() {
    for (const key of ["explode", "rotY", "tilt", "dist", "shift", "shiftY", "driveOut", "swing", "roll2", "mix", "fov", "roll"]) if (Math.abs(target[key] - state[key]) > 0.002) return true;
    return state.camPos.distanceTo(target.camPos) > 0.002 || state.look.distanceTo(target.look) > 0.002 || reveal < 1 || fading;
  }

  // Step down a level if this device can't keep up.
  const watch = frameWatch(() => {
    if (Q.name === "low" || Q.forced) return false;
    const next = TIERS[lower(Q.name)];
    Q = { ...Q, ...next };
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, Q.pixelRatio));
    if (!Q.shadows && renderer.shadowMap.enabled) setShadows(false);
    canvas.dataset.quality = Q.name;
    canvas.dispatchEvent(new CustomEvent("robot-quality", { detail: { name: Q.name, stepped: true } }));
    resize();
    return Q.name !== "low";
  });

  let fixedSize = null; // set by setRenderSize, for photos at an exact resolution
  function resize() {
    const r = canvas.getBoundingClientRect();
    w = Math.max(1, r.width); h = Math.max(1, r.height);
    if (fixedSize) {
      renderer.setPixelRatio(1);
      renderer.setSize(fixedSize.w, fixedSize.h, false);
      camera.aspect = fixedSize.w / fixedSize.h;
      camera.updateProjectionMatrix();
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, Q.pixelRatio));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  function apply(dt) {
    const k = 1 - Math.pow(0.0015, dt); // frame-rate independent smoothing
    for (const key of ["explode", "rotY", "tilt", "dist", "shift", "shiftY", "driveOut", "swing", "roll2"]) state[key] += (target[key] - state[key]) * k;
    // the camera moves on a heavier, slower spring so shots feel filmed
    const kc = 1 - Math.pow(0.03, dt);
    for (const key of ["mix", "fov", "roll"]) state[key] += (target[key] - state[key]) * kc;
    state.camPos.lerp(target.camPos, kc); state.look.lerp(target.look, kc);
    const e = ease(MathUtils.clamp(state.explode, 0, 1));

    fading = false;
    const adt = dt;
    for (const [id, g] of Object.entries(model.groups)) {
      if (id === "drive" && g.children.length && g.children[0].userData.offset) {
        // driveOut slides just the front-right module out for its close-up
        g.children.forEach((m) => m.position.copy(m.userData.home).addScaledVector(m.userData.offset, m.name === "drive-fr" ? Math.max(e, state.driveOut) : e));
      } else if (g.userData.home) {
        g.position.copy(g.userData.home).addScaledVector(g.userData.offset, e);
        if (id === "chassis") for (const p of g.children) if (p.userData.panel) p.position.copy(p.userData.offset).multiplyScalar(e);
        g.rotation.y = id === "turret" || id === "shooter" || id === "vision" ? e * 0.35 : 0;
      }
      const lit = state.focus === null ? 0 : (state.focus === id ? 1 : -1);
      g.traverse((o) => {
        if (!o.isMesh || !o.material || o.material === undefined) return;
        const mat = o.material;
        if (mat.userData.noFade) return; // a page's own special material (X-ray etc.)
        if (mat.userData.baseOpacity === undefined) { mat.userData.baseOpacity = mat.opacity; mat.userData.baseTransparent = mat.transparent; }
        const goal = lit < 0 ? 0.18 : mat.userData.baseOpacity;
        mat.opacity += (goal - mat.opacity) * k;
        if (Math.abs(goal - mat.opacity) > 0.01) fading = true;
        mat.transparent = mat.opacity < 0.999 || mat.userData.baseTransparent;
        // faded parts keep writing depth, so only their front surface shows; otherwise
        // stacked inner faces (shooter, hubs) add up and look nearly solid
        mat.depthWrite = mat.opacity > 0.5 || lit < 0;
      });
    }

    // spin flywheel and wheels
    model.root.traverse((o) => {
      if (o.userData.flywheel) o.rotation.x -= adt * 22 * state.spin;
    });
    for (const f of flywheels) f.rotation.x -= adt * 14 * state.spin;
    clock += adt;
    for (const bk of plateBacks) bk.visible = e < 0.02;
    // intake wheels spin and the turret swings when those parts are featured
    const intakeOn = Math.max(state.roll2, state.focus === "intake" ? 1 : 0);
    for (const iw of intakeWheels) iw.rotation.x += adt * 9 * intakeOn;
    const swingOn = Math.max(state.swing, state.focus === "turret" ? 1 : 0);
    if (turretCentre && swingOn > 0.001) {
      const a = Math.sin(clock * 1.3) * 0.7 * swingOn;
      const ca = Math.cos(a), sa = Math.sin(a);
      for (const id of ["turret", "shooter", "vision"]) {
        const g = model.groups[id];
        if (!g) continue;
        const px = g.position.x - turretCentre.x, pz = g.position.z - turretCentre.z;
        g.position.x = turretCentre.x + px * ca + pz * sa;
        g.position.z = turretCentre.z - px * sa + pz * ca;
        g.rotation.y += a;
      }
    }

    // the two small gears roll with the ring gear: opposite way, 84/20 times as far
    if (model.groups.turret) for (const g of pinions) g.rotation.y = -model.groups.turret.rotation.y * PINION_RATIO;

    if (reveal < 1) { reveal = Math.min(1, reveal + dt * 1.6); const r = 1 - Math.pow(1 - reveal, 3); model.root.scale.setScalar(0.85 + 0.15 * r); model.root.position.y = (1 - r) * -0.15; }
    pivot.rotation.y = state.rotY;
    pivot.updateMatrixWorld(true);
    const d = state.dist;
    const ly = 0.35 + e * 0.65;
    orbitPos.set(0, Math.sin(state.tilt) * d + ly, Math.cos(state.tilt) * d);
    orbitLook.set(0, ly, 0);
    const m = Math.min(1, Math.max(0, state.mix));
    if (m > 0.001) {
      shotPos.copy(state.camPos); pivot.localToWorld(shotPos);
      shotLook.copy(state.look); pivot.localToWorld(shotLook);
      orbitPos.lerp(shotPos, m); orbitLook.lerp(shotLook, m);
    }
    camera.position.copy(orbitPos);
    camera.up.set(Math.sin(state.roll), Math.cos(state.roll), 0);
    camera.lookAt(orbitLook);
    const fov = 30 + (state.fov - 30) * m;
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    const sx = state.shift * (1 - m), sy = state.shiftY * (1 - m);
    if (Math.abs(sx) > 0.001 || Math.abs(sy) > 0.001) camera.setViewOffset(w, h, -sx * w, sy * h, w, h);
    else camera.clearViewOffset();
  }

  const tmpV = new Vector3();
  const orbitPos = new Vector3(), orbitLook = new Vector3(), shotPos = new Vector3(), shotLook = new Vector3();
  function project(id) {
    const l = labelAt[id];
    if (!l) return null;
    l.on.localToWorld(tmpV.copy(l.at));
    tmpV.project(camera);
    return { x: (tmpV.x * 0.5 + 0.5) * w, y: (-tmpV.y * 0.5 + 0.5) * h };
  }

  function frame(now) {
    if (!running) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    apply(dt);
    if (wearFrames.length) updateWear();
    const moving = cameraMoved() | settling();
    renderer.render(scene, camera);
    if (moving) watch(dt * 1000);
    if (capture) {
      const ready = !moving;
      if (capture.onProgress) capture.onProgress(ready ? 1 : 0);
      if (ready) { const c = capture; capture = null; canvas.toBlob((b) => c.resolve(b), "image/png"); }
    }
    if (onFrame) onFrame({ state, project, w, h });
    requestAnimationFrame(frame);
  }
  function start() { if (running || !visible || document.hidden) return; running = true; last = performance.now(); requestAnimationFrame(frame); }
  function stop() { running = false; }

  new IntersectionObserver(([en]) => { visible = en.isIntersecting; visible ? start() : stop(); }).observe(canvas);
  document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()));
  start();

  // Photos: render at an exact size, wait for the picture to settle, then hand back a PNG with a transparent background.
  function setRenderSize(width, height) { fixedSize = width ? { w: width, h: height } : null; resize(); }
  function takePhoto({ samples = 400, onProgress } = {}) {
    return new Promise((resolve) => { capture = { samples, resolve, onProgress }; start(); });
  }

  return { root: () => model.root, renderer, scene, setRenderSize, takePhoto, quality: () => ({ name: Q.name, forced: Q.forced, gpu: Q.auto.gpu, why: Q.auto.why, auto: Q.auto.tier }), target, state, start, stop, project, loaded, anchors: () => anchors, debug: () => ({ backs: plateBacks.map((b) => [b.position.toArray().map((x) => +x.toFixed(3)), b.geometry.parameters.width.toFixed(3), b.geometry.parameters.height.toFixed(3)]), turret: model.groups.turret?.rotation.y, intakeWheels: intakeWheels.length, intakeRot: intakeWheels[0]?.rotation.x, turretCentre, clock }), renderOnce: () => { apply(1); renderer.render(scene, camera); } };
}
