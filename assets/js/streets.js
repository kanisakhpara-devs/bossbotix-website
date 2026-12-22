// The street layer of the outreach map: real roads, water, parks, buildings and names.
// Map data is OpenStreetMap, served free by OpenFreeMap (no key, no account). The drawing library is
// MapLibre, stored in assets/vendor. reach.js only loads this once someone zooms in.
// Country borders are left out on purpose: OpenStreetMap doesn't draw India's official ones.

const TILES = "https://tiles.openfreemap.org";
const LIB = new URL("../vendor/maplibre-gl-5.24.2.js", import.meta.url).href;

const C = {
  land: "#eceef0", water: "#bfd3e6", park: "#cfe3c8", wood: "#c6dcbf", sand: "#efe8d3", built: "#e4e6e9", school: "#e9e4d6",
  building: "#d5d8dd", buildingEdge: "#c3c7cd",
  road: "#ffffff", roadEdge: "#c7cbd1", main: "#fff0b8", mainEdge: "#d8bd62", highway: "#ffdf80", highwayEdge: "#c9a53c",
  rail: "#a9aeb6", text: "#2a2e33", soft: "#5d636b", waterText: "#3d668c", parkText: "#3f6b38",
};
const NAME = ["coalesce", ["get", "name:en"], ["get", "name_en"], ["get", "name:latin"], ["get", "name"]];
const cls = (...c) => ["match", ["get", "class"], c, true, false];
const isLine = ["match", ["geometry-type"], ["LineString", "MultiLineString"], true, false];
const isPoint = ["match", ["geometry-type"], ["Point", "MultiPoint"], true, false];
// width that grows with zoom: [zoom, pixels], ...
const grow = (...stops) => ["interpolate", ["exponential", 1.5], ["zoom"], ...stops.flat()];

const fill = (id, src, color, filter, more = {}) => ({ id, type: "fill", source: "osm", "source-layer": src, ...(filter && { filter }), paint: { "fill-color": color, ...more } });
const line = (id, classes, color, width, minzoom, more = {}) => ({
  id, type: "line", source: "osm", "source-layer": "transportation", minzoom, filter: ["all", isLine, cls(...classes)],
  layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": color, "line-width": width, ...more },
});
const label = (id, src, { filter, minzoom = 0, maxzoom = 24, size, color = C.text, bold, layout = {} }) => ({
  id, type: "symbol", source: "osm", "source-layer": src, minzoom, maxzoom, ...(filter && { filter }),
  layout: { "text-field": NAME, "text-font": [bold ? "Noto Sans Bold" : "Noto Sans Regular"], "text-size": size, "text-max-width": 8, ...layout },
  paint: { "text-color": color, "text-halo-color": "rgba(255,255,255,0.9)", "text-halo-width": 1.4 },
});

const style = {
  version: 8,
  glyphs: `${TILES}/fonts/{fontstack}/{range}.pbf`,
  sources: { osm: { type: "vector", url: `${TILES}/planet` } },
  layers: [
    { id: "land", type: "background", paint: { "background-color": C.land } },
    fill("built", "landuse", C.built, cls("residential", "suburb", "neighbourhood", "commercial", "industrial", "retail")),
    fill("school", "landuse", C.school, cls("school", "university", "college", "hospital")),
    fill("wood", "landcover", C.wood, cls("wood")),
    fill("grass", "landcover", C.park, cls("grass")),
    fill("sand", "landcover", C.sand, cls("sand")),
    fill("park", "park", C.park, null, { "fill-opacity": 0.7 }),
    fill("water", "water", C.water, ["!=", ["get", "brunnel"], "tunnel"]),
    { id: "river", type: "line", source: "osm", "source-layer": "waterway", filter: ["!=", ["get", "brunnel"], "tunnel"], paint: { "line-color": C.water, "line-width": grow([8, 0.8], [13, 2], [17, 7]) } },
    { ...fill("building", "building", C.building, null, { "fill-outline-color": C.buildingEdge }), minzoom: 13 },
    { id: "runway", type: "line", source: "osm", "source-layer": "aeroway", minzoom: 10, filter: ["all", isLine, cls("runway", "taxiway")], paint: { "line-color": "#d3d6db", "line-width": grow([10, 1], [14, 8], [17, 40]) } },
    line("path", ["path", "track"], "#b9bec5", grow([14, 0.8], [17, 2.5]), 14, { "line-dasharray": [2, 1.5] }),
    line("rail", ["rail", "transit"], C.rail, grow([9, 0.5], [14, 1], [17, 2]), 9),
    line("rail-ties", ["rail", "transit"], C.rail, grow([14, 3], [17, 7]), 14, { "line-dasharray": [0.12, 1.6] }),
    line("minor-edge", ["minor", "service"], C.roadEdge, grow([12, 0.8], [14, 3.4], [17, 15]), 12),
    line("mid-edge", ["secondary", "tertiary"], C.roadEdge, grow([9, 0.9], [13, 4.6], [17, 22]), 9),
    line("main-edge", ["primary"], C.mainEdge, grow([7, 0.9], [13, 6], [17, 26]), 7),
    line("highway-edge", ["motorway", "trunk"], C.highwayEdge, grow([5, 1.1], [9, 3], [13, 7], [17, 30]), 4),
    line("minor", ["minor", "service"], C.road, grow([13, 1.4], [14, 2.2], [17, 13]), 13),
    line("mid", ["secondary", "tertiary"], C.road, grow([10, 0.8], [13, 3.4], [17, 19]), 10),
    line("main", ["primary"], C.main, grow([8, 0.7], [13, 4.6], [17, 23]), 8),
    line("highway", ["motorway", "trunk"], C.highway, grow([5, 0.6], [9, 1.8], [13, 5.4], [17, 26]), 5),
    label("water-name", "water_name", { filter: isPoint, minzoom: 5, size: 12, color: C.waterText }),
    label("road-name", "transportation_name", { minzoom: 13, size: grow([13, 10.5], [17, 14]), color: C.soft, layout: { "symbol-placement": "line", "text-max-angle": 30, "symbol-spacing": 320 } }),
    label("poi-name", "poi", { filter: ["all", isPoint, ["<", ["get", "rank"], 20]], minzoom: 15.5, size: 11, color: C.soft, layout: { "text-padding": 8 } }),
    label("park-name", "poi", { filter: ["all", isPoint, cls("park")], minzoom: 13, maxzoom: 15.5, size: 11, color: C.parkText }),
    label("station-name", "poi", { filter: ["all", isPoint, cls("railway"), ["match", ["get", "subclass"], ["station", "halt"], true, false]], minzoom: 13, maxzoom: 15.5, size: 11.5, bold: true, color: C.soft }),
    label("area-name", "place", { filter: cls("suburb", "quarter", "neighbourhood", "village", "hamlet"), minzoom: 11, size: grow([11, 11], [16, 15]), color: C.soft, layout: { "symbol-sort-key": ["get", "rank"] } }),
    label("town-name", "place", { filter: cls("town"), minzoom: 7, maxzoom: 15, size: grow([7, 11], [13, 17]), layout: { "symbol-sort-key": ["get", "rank"] } }),
    label("city-name", "place", { filter: cls("city"), minzoom: 4, maxzoom: 14, size: grow([4, 12], [10, 20]), bold: true, layout: { "symbol-sort-key": ["get", "rank"] } }),
  ],
};

let lib = null;
const loadLib = () => (lib ||= new Promise((res, rej) => {
  const s = document.createElement("script");
  s.src = LIB; s.onload = () => res(window.maplibregl); s.onerror = () => { lib = null; rej(new Error("map library didn't load")); };
  document.head.appendChild(s);
}));

// Puts a street map in `el` and resolves once it can draw; rejects if WebGL or the map server isn't available.
export async function createStreets(el, center, zoom) {
  const ml = await loadLib();
  const map = new ml.Map({
    container: el, style, center, zoom, interactive: false, attributionControl: false,
    trackResize: false, renderWorldCopies: false, fadeDuration: 150, maxZoom: 18, pixelRatio: Math.min(2, devicePixelRatio || 1),
  });
  map.getCanvas().setAttribute("tabindex", "-1");
  await new Promise((res, rej) => {
    const stop = (err) => { clearTimeout(timer); map.remove(); rej(err); };
    const timer = setTimeout(() => stop(new Error("timed out")), 15000);
    // a single missing tile is fine; only the tile list itself failing means no streets
    map.on("error", (e) => { if (!map.getSource("osm")?.tiles) stop(e.error); });
    map.on("sourcedata", function ready(e) {
      if (e.sourceId === "osm" && e.sourceDataType === "metadata") { clearTimeout(timer); map.off("sourcedata", ready); res(); }
    });
  });
  return map;
}
