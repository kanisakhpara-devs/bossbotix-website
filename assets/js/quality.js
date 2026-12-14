// Picks how good the 3D robot should look on this device.
//   low     software graphics or a weak phone: light model, no shadows
//   medium  most phones and laptops with built-in graphics
//   high    gaming laptops and desktops: real shadows and surface wear
//   ultra   strong graphics cards: high, plus a path tracer (real ray-traced light)
//           that takes over whenever the camera holds still
// Add ?quality=low|medium|high|ultra to the address to force a level (remembered),
// or ?quality=auto to go back to automatic.

export const TIERS = {
  low:    { name: "low",    pixelRatio: 1,    shadows: false, shadowSize: 0,    wear: false, pathTrace: false, lightModel: true },
  medium: { name: "medium", pixelRatio: 1.5,  shadows: false, shadowSize: 0,    wear: false, pathTrace: false, lightModel: false },
  high:   { name: "high",   pixelRatio: 1.75, shadows: true,  shadowSize: 2048, wear: true,  pathTrace: false, lightModel: false },
  ultra:  { name: "ultra",  pixelRatio: 2,    shadows: true,  shadowSize: 4096, wear: true,  pathTrace: true,  lightModel: false },
};
const ORDER = ["low", "medium", "high", "ultra"];
const KEY = "bbx-quality";

export function readOverride() {
  try {
    const q = new URLSearchParams(location.search).get("quality");
    if (q === "auto") localStorage.removeItem(KEY);
    else if (TIERS[q]) localStorage.setItem(KEY, q);
    return TIERS[localStorage.getItem(KEY)] ? localStorage.getItem(KEY) : null;
  } catch { return null; }
}
export function setOverride(name) {
  try { name && TIERS[name] ? localStorage.setItem(KEY, name) : localStorage.removeItem(KEY); } catch {}
}

// What graphics chip is this? Browsers now report it plainly in most cases.
export function gpuName(gl) {
  try {
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || "");
  } catch { return ""; }
}

// First guess, before anything is drawn.
export function guessTier(gl) {
  const phone = matchMedia("(pointer: coarse)").matches || innerWidth < 820;
  const gpu = gpuName(gl).toLowerCase();
  const cores = navigator.hardwareConcurrency || 4;
  const mem = navigator.deviceMemory || 8; // Chrome only; caps at 8
  if (/swiftshader|llvmpipe|software|basic render|mesa offscreen/.test(gpu)) return { tier: "low", gpu, why: "software graphics" };
  if (phone) {
    if (mem < 4 || cores < 6) return { tier: "low", gpu, why: "small phone" };
    return { tier: "medium", gpu, why: "phone" };
  }
  const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096;
  // Graphics cards strong enough to path trace a 1.5 million triangle robot
  if (/rtx\s?(20[6-8]0|[3-5]0[5-9]0)|rx\s?(6[6-9]|7[6-9]|9[0-9])\d\d|radeon pro w|apple m\d (pro|max|ultra)|arc a7/.test(gpu) && maxTex >= 16384) return { tier: "ultra", gpu, why: "strong graphics card" };
  if (/rtx|gtx\s?1[06-9]|gtx\s?16|radeon rx|rx\s?\d{3,4}|arc|quadro|apple m\d|radeon 7[6-9]0m|radeon 8[0-9]0m/.test(gpu)) return { tier: "high", gpu, why: "dedicated or fast graphics" };
  if (/intel|uhd|iris|vega|radeon\(tm\) graphics|radeon graphics|adreno|mali/.test(gpu)) return { tier: "medium", gpu, why: "built-in graphics" };
  return { tier: cores >= 8 ? "high" : "medium", gpu, why: "unknown graphics" };
}

export function pickQuality(gl) {
  const forced = readOverride();
  const guess = guessTier(gl);
  const phone = matchMedia("(pointer: coarse)").matches || innerWidth < 820;
  let tier = forced || guess.tier;
  if (phone && !forced && ORDER.indexOf(tier) > 1) tier = "medium";
  return { ...TIERS[tier], forced: !!forced, auto: guess, phone };
}

export function lower(name) { return ORDER[Math.max(0, ORDER.indexOf(name) - 1)]; }

// Watches real frame times and steps the level down if the device can't keep up.
export function frameWatch(onSlow) {
  const times = [];
  let strikes = 0, done = false;
  return function sample(ms) {
    if (done) return;
    times.push(ms);
    if (times.length < 90) return;
    const sorted = times.slice().sort((a, b) => a - b);
    const median = sorted[45];
    times.length = 0;
    if (median > 24) {          // under about 40 frames a second
      strikes++;
      if (!onSlow(median)) done = true;
    } else if (++strikes > 4 || median < 18) done = true; // steady: stop watching
  };
}
