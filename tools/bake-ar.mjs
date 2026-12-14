// Bake the part colours into a Draco copy of the phone model for phone AR viewers.
// Run: node tools/bake-ar.mjs assets/models/apotheosis-phone.glb featuretest/ar/apotheosis-ar.glb
// Bake the site's part colours into a copy of the phone model, for AR viewers
// (Android Scene Viewer, iPhone Quick Look) that can't run the site's code.
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { draco, prune, dedup } from "@gltf-transform/functions";
import { MeshoptDecoder } from "meshoptimizer";
import draco3d from "draco3dgltf";
const [, , input, output] = process.argv;
const C = {
  silver: [0xa3a9b0, 0.9, 0.32], darkgrey: [0x4a4f56, 0.55, 0.48], roller: [0x4a4f56, 0.1, 0.85], drivebody: [0x16181b, 0.35, 0.55],
  ringgear: [0x16181b, 0.35, 0.5], bearing: [0x4a4f56, 0.6, 0.4], gear: [0x4a4f56, 0.5, 0.45], shaft: [0xd9dcdf, 0.95, 0.22],
  fastener: [0xd9dcdf, 0.95, 0.25], black: [0x141619, 0.3, 0.5], gobilda: [0xf5c400, 0.2, 0.45], hub: [0x3a3e44, 0.2, 0.6],
  intakewheel: [0x45d14e, 0, 0.7], flywheel: [0x45d14e, 0.1, 0.55], battery: [0x141619, 0.2, 0.6], greekplate: [0xb8e2f4, 0.15, 0.4],
  numberplate: [0x1f55c9, 0.15, 0.45],
};
const lin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const rgb = (hex) => [lin(((hex >> 16) & 255) / 255), lin(((hex >> 8) & 255) / 255), lin((hex & 255) / 255), 1];
const toSrgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
function hsl([r, g, b]) { [r, g, b] = [r, g, b].map(toSrgb); const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; const s = mx === mn ? 0 : (l > 0.5 ? (mx - mn) / (2 - mx - mn) : (mx - mn) / (mx + mn)); return { s, l }; }

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  "meshopt.decoder": MeshoptDecoder, "draco3d.encoder": await draco3d.createEncoderModule(), "draco3d.decoder": await draco3d.createDecoderModule(),
});
const doc = await io.read(input);
for (const m of doc.getRoot().listMaterials()) {
  const cat = m.getName().replace("cat:", "");
  if (cat === "polycarb") { m.setBaseColorFactor([...rgb(0xdfe8ee).slice(0, 3), 0.22]).setAlphaMode("BLEND").setMetallicFactor(0).setRoughnessFactor(0.08); continue; }
  if (cat === "vision") {
    const { s, l } = hsl(m.getBaseColorFactor());
    if (l > 0.8) m.setBaseColorFactor(rgb(0xf1f2f3)).setMetallicFactor(0).setRoughnessFactor(0.6);
    else if (s > 0.3) m.setBaseColorFactor(rgb(0x2b5fa8)).setMetallicFactor(0.2).setRoughnessFactor(0.05).setEmissiveFactor(rgb(0x0e2a55).slice(0, 3));
    else m.setBaseColorFactor(rgb(0x0a0b0d)).setMetallicFactor(0.1).setRoughnessFactor(0.35);
    continue;
  }
  const k = C[cat]; if (!k) continue;
  m.setBaseColorFactor(rgb(k[0])).setMetallicFactor(k[1]).setRoughnessFactor(k[2]);
}
// plain geometry + Draco: the format both AR viewers accept
for (const ext of doc.getRoot().listExtensionsUsed()) if (/meshopt|quantization/i.test(ext.extensionName)) ext.dispose();
await doc.transform(dedup(), prune(), draco({ quantizePosition: 14 }));
await io.write(output, doc);
console.log("wrote", output);
