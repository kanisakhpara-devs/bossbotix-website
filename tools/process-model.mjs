// Turn the Onshape export into web models with named, explodable part groups.
// Setup once:  npm i @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions draco3dgltf meshoptimizer
// Run:         node tools/process-model.mjs export.gltf assets/models/apotheosis.glb assets/models/apotheosis-phone.glb
// The Onshape export (GLTF, Y axis up, Compress on) can be 200+ MB; this script
// groups parts for the explode, removes fasteners and simplifies for phones,
// and keeps the desktop copy within Cloudflare Pages' 25 MiB file limit.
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

  function classify(p) {
    const nm = p.name, [x, y, z] = p.c, maxs = Math.max(...p.s);
    if (/limelight|light receptor/i.test(nm) || (/glass/i.test(nm) && y > 9.5)) return 'vision';
    if (/control hub|expansion hub/i.test(nm)) return 'electronics';
    if (/battery/i.test(nm)) return 'battery';
    if (/6inchbearing/i.test(nm)) return 'turret';
    if (/tread|inner_3|sr-drive|planetgear/i.test(nm)) return 'drive';
    if (y > 9.8 && maxs < 11) return 'shooter';
    if (y >= 8.9 && y <= 9.8 && p.s[0] < 10) return 'turret';
    if (z < -4.3 && y > 3 && y < 9.6 && maxs < 13) return 'intake';
    if (y < 2.6 && maxs < 5 && Math.abs(x) > 2.6 && Math.abs(z) > 3) return 'drive';
    return 'chassis';
  }

  const groups = {};
  const scn = scene;
  const mk = (name, parent) => { const g = doc.createNode(name); (parent || scn).addChild(g); return g; };
  for (const id of ['chassis', 'drive', 'turret', 'shooter', 'vision', 'intake', 'electronics', 'battery']) groups[id] = mk(id);
  const corners = {};
  let removed = 0;
  for (const p of info) {
    if (phone && FASTENER.test(p.name) && Math.max(...p.s) < 2) { p.n.setMesh(null); removed++; continue; }
    const id = classify(p);
    let parent = groups[id];
    if (id === 'drive') {
      // the -Z intake end becomes +Z after the 180 degree turn, and X flips too
      const key = `drive-${p.c[2] < 0 ? 'f' : 'b'}${p.c[0] < 0 ? 'r' : 'l'}`;
      corners[key] = corners[key] || mk(key, groups.drive);
      parent = corners[key];
    }
    const node = doc.createNode(p.name).setMesh(p.n.getMesh()).setMatrix(mat4mul(R, p.world));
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
  console.log('groups', Object.fromEntries(Object.entries(groups).map(([k, g]) => [k, g.listChildren().length])), Object.keys(corners));
  await io.write(out, doc);
  console.log(out, (fs.statSync(out).size / 1e6).toFixed(1), 'MB');
}

await build(OUT_PHONE, true);
await build(OUT_DESK, false);
