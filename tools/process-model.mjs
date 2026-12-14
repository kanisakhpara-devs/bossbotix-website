// Turn the Onshape export into web models with named, explodable part groups.
// usage: node process.mjs in.gltf out-desktop.glb out-phone.glb
import { NodeIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { dedup, prune, weld, join, quantize, simplify, instance } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import fs from 'fs';

const [, , IN, OUT_DESK, OUT_PHONE] = process.argv;
await MeshoptEncoder.ready; await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder': await draco3d.createDecoderModule(),
  'meshopt.encoder': MeshoptEncoder,
});

const IN_ = 0.0254;
const DEBUG = process.env.DEBUG;
const FASTENER = /screw|nut|washer|bearing|socket|set screw|spacer|standoff|rivet|M[23]x|ZZ/i;

function mat4mul(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}

async function build(out, phone) {
  const doc = await io.read(IN);
  const root = doc.getRoot();
  const scene = root.listScenes()[0];
  const sb = getBounds(scene);
  const cx = (sb.min[0] + sb.max[0]) / 2, cz = (sb.min[2] + sb.max[2]) / 2, y0 = sb.min[1];
  // Rotate 180 degrees about Y so the intake faces +Z, centre on X/Z, sit on the floor.
  const R = [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, cx, -y0, cz, 1];

  const meshNodes = root.listNodes().filter((n) => n.getMesh());
  const info = meshNodes.map((n) => {
    const b = getBounds(n);
    const c = b.min.map((v, k) => (v + b.max[k]) / 2);
    const s = b.min.map((v, k) => b.max[k] - v);
    return { n, name: n.getName(), world: n.getWorldMatrix(), c: [(c[0] - cx) / IN_, (c[1] - y0) / IN_, (c[2] - cz) / IN_], s: s.map((v) => v / IN_) };
  });

  // Swyft wheel centres, from the tread parts, one per corner
  const wheelC = {};
  for (const p of info) {
    if (!/tread/i.test(p.name)) continue;
    const k = `${p.c[0] < 0 ? 'L' : 'R'}${p.c[2] < 0 ? 'F' : 'B'}`;
    (wheelC[k] = wheelC[k] || []).push(p.c);
  }
  const wheels = Object.values(wheelC).map((l) => l.reduce((a, c) => a.map((v, i) => v + c[i] / l.length), [0, 0, 0]));
  const nearWheel = (c) => wheels.some((w) => Math.hypot(c[0] - w[0], c[1] - w[1], c[2] - w[2]) < 2.6);
  const shaft = info.find((p) => /2106 Series/i.test(p.name) && p.c[1] > 9.8);

  const VEC_SPLIT = Number(process.env.VEC_SPLIT || 0.62);
  function classify(p) {
    const nm = p.name, [x, y, z] = p.c, maxs = Math.max(...p.s);
    // group (what flies apart) and category (what colour it gets)
    if (/limelight|light receptor|^lens|^glass/i.test(nm) && y > 9.5) return ['vision', 'vision'];
    if (/control hub|expansion hub/i.test(nm)) return ['electronics', 'hub'];
    if (/battery/i.test(nm)) return ['battery', 'battery'];
    if (/6inchbearing/i.test(nm)) return ['turret', 'bearing'];
    if (/spur gear \(84/i.test(nm)) return ['turret', 'ringgear'];
    // vector wheels beside the gecko wheels on the intake: one CAD mesh each,
    // split into a yellow hub and black rollers further down (splitVector)
    if (/^TTB-0010/i.test(nm)) return ['intake', 'vectorwheel'];
    if (y < 4 && maxs < 4.5 && nearWheel(p.c)) {
      if (/tread/i.test(nm)) return ['drive', 'roller'];
      if (FASTENER.test(nm) && maxs < 1) return ['drive', 'fastener'];
      return ['drive', 'drivebody'];
    }
    let group = 'chassis';
    if (y > 9.8 && maxs < 11) group = 'shooter';
    else if (y >= 8.9 && y <= 9.8 && p.s[0] < 10) group = 'turret';
    else if (z < -4.3 && y > 3 && y < 9.6 && maxs < 13) group = 'intake';
    let cat = { chassis: 'silver', shooter: 'darkgrey', turret: 'darkgrey', intake: 'silver' }[group];
    // parts Kanishq named by sight: the sloped guards next to the front wheels,
    // the intake motor holder, and the plate with the Greek lettering above it
    if (/^part \d+$/i.test(nm) && y < 3.5 && z < -4 && Math.abs(x) > 4 && p.s[1] > 3.5 && maxs < 5) { if (DEBUG) console.log('guard', nm, p.c.map(v=>v.toFixed(1))); return [group, 'black']; }
    if (z < -6.5 && y > 8.8 && y < 9.8 && p.s[0] > 5 && p.s[1] < 0.4) { if (DEBUG) console.log('greek', nm, p.c.map(v=>v.toFixed(1))); return ['intake', 'greekplate']; }
    if (/^part \d+$/i.test(nm) && z < -6.5 && y > 7.5 && y < 8.8 && p.s[0] > 5) { if (DEBUG) console.log('holder', nm, p.c.map(v=>v.toFixed(1)), group); return ['intake', 'black']; }
    if (/^plate 2mm/i.test(nm)) return [group, 'polycarb'];
    // the raised "33829" digits on each number plate (five thin parts)
    if (/^part \d+$/i.test(nm) && Math.abs(x) > 5.95 && p.s[0] < 0.1 && p.s[1] > 1.4 && p.s[1] < 2.1 && p.s[2] > 0.8 && p.s[2] < 1.4) { if (DEBUG) console.log('digit', nm, p.c.map(v=>v.toFixed(2))); return [group, 'digits']; }
    // intake guide ramp: the two long sloped rails along the middle of the floor
    if (/^part \d+$/i.test(nm) && Math.abs(x) < 2.5 && y < 2.5 && p.s[2] > 6.5 && p.s[2] < 8.5 && p.s[1] > 1.8 && p.s[1] < 2.6) { if (DEBUG) console.log('ramp', nm, p.c.map(v=>v.toFixed(2))); return [group, 'black']; }
    if (/compliant/i.test(nm)) cat = 'intakewheel';
    else if (/gearbox/i.test(nm) && /5203|gearbox/i.test(nm)) cat = 'gobilda';
    else if (/motor|5203|ultraplanetary|case top|^case$|servo case/i.test(nm)) cat = 'black';
    else if (/gear|pulley|helical|spline|sprocket/i.test(nm)) cat = 'gear';
    else if (/shaft/i.test(nm)) cat = 'shaft';
    else if (FASTENER.test(nm) && maxs < 1.5) cat = 'fastener';
    else if (/^part 3$/i.test(nm) && maxs > 4 && Math.abs(x) > 5) cat = 'numberplate';
    if (group === 'shooter' && shaft && maxs > 1.8 && Math.abs(p.c[1] - shaft.c[1]) < 0.6 && Math.abs(p.c[2] - shaft.c[2]) < 0.6 && p.s[1] > 2) cat = 'flywheel';
    return [group, cat];
  }

  const groups = {};
  const scn = scene;
  const mk = (name, parent) => { const g = doc.createNode(name); (parent || scn).addChild(g); return g; };
  for (const id of ['chassis', 'drive', 'turret', 'shooter', 'vision', 'intake', 'electronics', 'battery']) groups[id] = mk(id);
  const corners = {};
  let removed = 0;
  const catMats = new Map();
  const matFor = (cat, orig) => {
    const key = cat === 'vision' ? `${cat}|${orig?.getName()}` : cat;
    if (!catMats.has(key)) {
      // a unique placeholder colour per category stops dedup() from merging
      // categories that share a CAD colour; the site repaints by name anyway
      const CATS = ['silver','darkgrey','roller','wheelhub','vecroller','digits','drivebody','ringgear','bearing','gear','shaft','fastener','black','gobilda','hub','intakewheel','flywheel','battery','numberplate','greekplate','polycarb'];
      const base = cat === 'vision' && orig ? orig.getBaseColorFactor() : [(CATS.indexOf(cat) + 1) / 40, 0.123, 0.456, 1];
      const m = doc.createMaterial(`cat:${cat}`).setBaseColorFactor(base);
      catMats.set(key, m);
    }
    return catMats.get(key);
  };
  const meshCat = new Map();
  // each face of a vector wheel: rollers sit out at the rim, the hub is everything inside
  const splitVector = (mesh) => {
    const prims = mesh.listPrimitives().map((pr) => { const a = pr.getAttribute('POSITION'); return [pr, a.getMin([]), a.getMax([])]; });
    const lo = [0, 1, 2].map((k) => Math.min(...prims.map((q) => q[1][k]))), hi = [0, 1, 2].map((k) => Math.max(...prims.map((q) => q[2][k])));
    const size = hi.map((v, k) => v - lo[k]), axis = size.indexOf(Math.min(...size)), mid = lo.map((v, k) => (v + hi[k]) / 2);
    const rim = Math.max(...size) / 2;
    for (const [pr, a, b] of prims) {
      const r = Math.hypot(...[0, 1, 2].filter((k) => k !== axis).map((k) => (a[k] + b[k]) / 2 - mid[k]));
      pr.setMaterial(matFor(r > rim * VEC_SPLIT ? 'vecroller' : 'wheelhub'));
    }
  };
  for (const p of info) {
    const [id, cat] = classify(p);
    if (phone && cat === 'fastener') { p.n.setMesh(null); removed++; continue; }
    let mesh = p.n.getMesh();
    if (meshCat.has(mesh) && meshCat.get(mesh) !== cat) {
      const copy = doc.createMesh(mesh.getName());
      for (const pr of mesh.listPrimitives()) copy.addPrimitive(pr.clone());
      mesh = copy;
    }
    meshCat.set(mesh, cat);
    if (cat === 'vectorwheel') splitVector(mesh);
    else for (const pr of mesh.listPrimitives()) pr.setMaterial(matFor(cat, pr.getMaterial()));
    p.n.setMesh(mesh);
    let parent = groups[id];
    if (id === 'drive') {
      // the -Z intake end becomes +Z after the 180 degree turn, and X flips too
      const key = `drive-${p.c[2] < 0 ? 'f' : 'b'}${p.c[0] < 0 ? 'r' : 'l'}`;
      corners[key] = corners[key] || mk(key, groups.drive);
      parent = corners[key];
    }
    const node = doc.createNode(p.name).setMesh(mesh).setMatrix(mat4mul(R, p.world));
    // R includes the recentring as a translation applied after rotation of the original world coords
    parent.addChild(node);
    p.n.setMesh(null);
  }
  // detach the original Onshape hierarchy
  for (const child of scn.listChildren()) if (!groups[child.getName()]) scn.removeChild(child);

  const tris = () => root.listMeshes().reduce((a, m) => a + m.listPrimitives().reduce((b, pr) => b + (pr.getIndices()?.getCount() || 0) / 3, 0), 0);
  await doc.transform(prune(), dedup(), weld());
  console.log(out, 'before simplify tris', Math.round(tris()), 'fasteners removed', removed);
  if (phone) {
    await doc.transform(join({ keepNamed: false }), weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.1, error: 0.004 }), prune());
  } else {
    await doc.transform(join({ keepNamed: false }), weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.0, error: 0.0002, lockBorder: true }), prune());
  }
  await doc.transform(quantize({ quantizePosition: 14, quantizeNormal: 10 }));
  for (const e of root.listExtensionsUsed()) if (/draco|PTC/i.test(e.extensionName)) e.dispose();
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  console.log(out, 'final tris', Math.round(tris()), 'meshes', root.listMeshes().length, 'materials', root.listMaterials().length);
  console.log('cats', [...new Set([...meshCat.values()])].join(','), 'wheels', wheels.length);
  console.log('groups', Object.fromEntries(Object.entries(groups).map(([k, g]) => [k, g.listChildren().length])), Object.keys(corners));
  await io.write(out, doc);
  console.log(out, (fs.statSync(out).size / 1e6).toFixed(1), 'MB');
}

await build(OUT_PHONE, true);
await build(OUT_DESK, false);
