// Surface imperfections for high and ultra quality, worked out in the shader.
// The CAD export has no texture coordinates, so everything comes from the
// surface position itself: brushed grain on aluminium, powder-coat texture
// and worn edges on black parts, fine scratches, faint smudges.

export const WEAR_KIND = {
  silver: "brushed", shaft: "steel", fastener: "steel",
  darkgrey: "powder", drivebody: "powder", ringgear: "powder", black: "powder",
  gear: "powder", battery: "plastic", hub: "plastic", bearing: "steel",
  gobilda: "paint", numberplate: "paint", greekplate: "paint",
  intakewheel: "rubber", roller: "rubber", wheelhub: "plastic", vecroller: "plastic", digits: "paint", flywheel: "plastic",
};

// [roughness wobble, bump strength, grain frequency, edge wear, scratches, smudges]
const KINDS = {
  brushed: [0.10, 0.35, 1.0, 0.0, 1.0, 1.0],
  steel:   [0.06, 0.20, 1.6, 0.0, 0.6, 0.5],
  powder:  [0.10, 0.55, 2.2, 1.0, 0.4, 0.6],
  paint:   [0.06, 0.25, 1.8, 0.7, 0.3, 0.5],
  plastic: [0.08, 0.30, 2.6, 0.3, 0.2, 0.6],
  rubber:  [0.05, 0.45, 3.0, 0.0, 0.0, 0.0],
};

const COMMON = /* glsl */ `
varying vec3 vWearPos;
varying vec3 vWearNrm;
uniform float uWearUnit;
uniform vec3 uWearK0;
uniform vec3 uWearK1;
float wHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float wNoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(wHash(i), wHash(i + vec3(1,0,0)), f.x), mix(wHash(i + vec3(0,1,0)), wHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(wHash(i + vec3(0,0,1)), wHash(i + vec3(1,0,1)), f.x), mix(wHash(i + vec3(0,1,1)), wHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
// fade detail that's too small to see, so it doesn't sparkle
float wFade(float freq, float fw) { return clamp(1.6 - fw * freq * 2.0, 0.0, 1.0); }
`;

// frameMatrix: maps a point from where it is now back to where it sits on the assembled
// robot, so the pattern stays stuck to each part while it explodes, swings or spins.
export function addWear(material, category, unit, frameMatrix) {
  const kind = WEAR_KIND[category];
  if (!kind) return;
  const k = KINDS[kind];
  material.userData.wear = kind;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWearUnit = { value: unit };
    shader.uniforms.uWearFrame = { value: frameMatrix };
    shader.uniforms.uWearK0 = { value: { x: k[0], y: k[1], z: k[2] } };
    shader.uniforms.uWearK1 = { value: { x: k[3], y: k[4], z: k[5] } };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWearPos;\nvarying vec3 vWearNrm;\nuniform float uWearUnit;\nuniform mat4 uWearFrame;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nmat4 wearM = uWearFrame * modelMatrix;\nvWearPos = (wearM * vec4(transformed, 1.0)).xyz * uWearUnit;\nvWearNrm = mat3(wearM) * objectNormal;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\n" + COMMON)
      .replace("#include <metalnessmap_fragment>", /* glsl */ `#include <metalnessmap_fragment>
        vec3 wp = vWearPos;
        float fw = length(fwidth(wp));
        vec3 an = abs(normalize(vWearNrm));
        vec2 wuv = an.x > an.y && an.x > an.z ? wp.yz : (an.y > an.z ? wp.xz : wp.xy);
        float gf = 240.0 * uWearK0.z;
        // grain: brushed streaks on metal, fine orange-peel elsewhere
        float grain = ${kind === "brushed" || kind === "steel"
          ? "wNoise(vec3(wuv.x * 6.0, wuv.y * gf * 3.0, 0.5)) * 0.7 + wNoise(vec3(wuv.x * 20.0, wuv.y * gf * 7.0, 3.1)) * 0.3"
          : "wNoise(wp * gf) * 0.6 + wNoise(wp * gf * 2.3 + 7.0) * 0.4"};
        float grainFade = wFade(gf * ${kind === "brushed" || kind === "steel" ? "3.0" : "1.0"}, fw);
        // scratches: thin random arcs, only in some patches
        float sc = 1.0 - smoothstep(0.0, 0.035, abs(wNoise(vec3(wuv * vec2(38.0, 9.0), 2.0)) - 0.5));
        sc *= smoothstep(0.55, 0.75, wNoise(wp * 5.0 + 11.0)) * uWearK1.y * wFade(40.0, fw);
        // smudges and handling marks: soft blotches
        float sm = smoothstep(0.45, 0.8, wNoise(wp * 3.0 + 4.0) * 0.6 + wNoise(wp * 9.0) * 0.4) * uWearK1.z;
        // worn edges: where the surface bends sharply
        float edge = clamp(length(fwidth(normalize(vWearNrm))) * 2.2 - 0.15, 0.0, 1.0) * uWearK1.x;
        edge *= smoothstep(0.35, 0.65, wNoise(wp * 30.0));
        roughnessFactor = clamp(roughnessFactor + (grain - 0.5) * uWearK0.x * grainFade + sm * 0.12 - sc * 0.15 + edge * 0.1, 0.04, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.44, 0.46), edge * 0.55);
        metalnessFactor = mix(metalnessFactor, 0.85, edge * 0.6);
        diffuseColor.rgb *= 1.0 - sm * 0.04 + sc * 0.05;
        float wearHeight = (grain * grainFade) * uWearK0.y - sc * 0.6;`)
      .replace("#include <normal_fragment_maps>", /* glsl */ `#include <normal_fragment_maps>
        {
          vec2 dH = vec2(dFdx(wearHeight), dFdy(wearHeight)) * 0.6;
          vec3 sp = -vViewPosition;
          vec3 sX = normalize(dFdx(sp)), sY = normalize(dFdy(sp));
          vec3 R1 = cross(sY, normal), R2 = cross(normal, sX);
          float det = dot(sX, R1) * faceDirection;
          vec3 grad = sign(det) * (dH.x * R1 + dH.y * R2);
          normal = normalize(abs(det) * normal - grad);
        }`);
  };
  material.customProgramCacheKey = () => "wear-" + kind;
  material.needsUpdate = true;
}
