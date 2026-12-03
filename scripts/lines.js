/**
 * Line and route tools (uMap-style): routing along roads, measuring, elevation profile,
 * split / join / extend / reverse / simplify, line <-> polygon, holes, GPX / KML.
 * Pure helpers are exported; the interactive parts are installed onto MapView with installLineTools().
 */

let ctx = null;
const t = (key, data) => ctx.t(key, data);
const esc = value => ctx.esc(value);
const notify = (type, msg) => ctx.notify(type, msg);
const lang = () => (ctx?.lang?.() || "en");

export const ROUTER = "https://routing.openstreetmap.de";
export const ROUTE_PROFILES = {
  car: { service: "routed-car", icon: "fa-solid fa-car" },
  bike: { service: "routed-bike", icon: "fa-solid fa-bicycle" },
  foot: { service: "routed-foot", icon: "fa-solid fa-person-walking" }
};
const MAX_WAYPOINTS = 60;
const SNAP_WAYPOINTS = 25;

/* Line dash styles. Older maps stored `dash: true`, which means "dash". */
export const DASHES = { dash: "10 8", dot: "1 7", dashdot: "12 6 2 6", long: "20 10" };
export function dashArray(p) {
  if (!p?.dash) return null;
  return DASHES[p.dash === true ? "dash" : p.dash] ?? DASHES.dash;
}
export function dashKey(p) {
  if (!p?.dash) return "";
  return p.dash === true ? "dash" : String(p.dash);
}

const round6 = n => Math.round(n * 1e6) / 1e6;

/* -------------------------------------------- */
/*  Measuring                                   */
/* -------------------------------------------- */

const R = 6378137;
const RAD = Math.PI / 180;

/** Distance between two [lng, lat] points: meters on geo maps, map units (pixels) on image maps. */
export function dist(a, b, geo) {
  if (!geo) return Math.hypot(b[0] - a[0], b[1] - a[1]);
  const dLat = (b[1] - a[1]) * RAD;
  const dLng = (b[0] - a[0]) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function pathLength(coords, geo) {
  let s = 0;
  for (let i = 1; i < coords.length; i++) s += dist(coords[i - 1], coords[i], geo);
  return s;
}

function ringArea(ring, geo) {
  if (ring.length < 3) return 0;
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const p1 = ring[i];
    const p2 = ring[(i + 1) % ring.length];
    if (geo) a += (p2[0] - p1[0]) * RAD * (2 + Math.sin(p1[1] * RAD) + Math.sin(p2[1] * RAD));
    else a += p1[0] * p2[1] - p2[0] * p1[1];
  }
  return Math.abs(geo ? (a * R * R) / 2 : a / 2);
}

function polygonArea(rings, geo) {
  return rings.reduce((s, ring, i) => s + (i === 0 ? 1 : -1) * ringArea(ring, geo), 0);
}

/** Length / area numbers for a feature. */
export function featureStats(f, geo) {
  const g = f.geometry;
  const p = f.properties ?? {};
  const out = {};
  if (!g) return out;
  if (g.type === "Point" && p.radius) {
    out.radius = Number(p.radius);
    out.area = Math.PI * out.radius ** 2;
    out.perimeter = 2 * Math.PI * out.radius;
  } else if (g.type === "LineString") {
    out.length = pathLength(g.coordinates, geo);
    out.vertices = g.coordinates.length;
  } else if (g.type === "MultiLineString") {
    out.length = g.coordinates.reduce((s, c) => s + pathLength(c, geo), 0);
    out.vertices = g.coordinates.reduce((s, c) => s + c.length, 0);
  } else if (g.type === "Polygon" || g.type === "MultiPolygon") {
    const polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
    out.area = polys.reduce((s, rings) => s + polygonArea(rings, geo), 0);
    out.perimeter = polys.reduce((s, rings) => s + pathLength(rings[0] ?? [], geo), 0);
    out.vertices = polys.reduce((s, rings) => s + rings.reduce((a, r) => a + Math.max(0, r.length - 1), 0), 0);
    out.holes = polys.reduce((s, rings) => s + Math.max(0, rings.length - 1), 0);
  }
  return out;
}

const num = (n, digits = 2) => Number(n).toLocaleString(lang(), { maximumFractionDigits: digits });

/**
 * Format a length. Geo maps: meters / kilometers. Image maps: pixels, or the map's own scale
 * (`scale = { per, unit }`: one pixel is `per` units).
 */
export function fmtLength(m, geo, scale) {
  if (!geo) {
    if (scale?.per > 0) return `${num(m * scale.per, 2)} ${scale.unit || ""}`.trim();
    return `${num(Math.round(m), 0)} px`;
  }
  if (m < 1000) return `${Math.round(m)} m`;
  return `${num(m / 1000, m < 10000 ? 2 : 1)} km`;
}

export function fmtArea(a, geo, scale) {
  if (!geo) {
    if (scale?.per > 0) return `${num(a * scale.per ** 2, 2)} ${scale.unit || ""}²`;
    return `${num(Math.round(a), 0)} px²`;
  }
  if (a < 10000) return `${num(Math.round(a), 0)} m²`;
  if (a < 1e6) return `${num(a / 1e4, 2)} ha`;
  return `${num(a / 1e6, 2)} km²`;
}

export function fmtDuration(s) {
  const m = Math.max(1, Math.round(s / 60));
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

/* -------------------------------------------- */
/*  Routing (FOSSGIS OSRM, the same as osm.org) */
/* -------------------------------------------- */

export async function fetchRoute(profile, waypoints, signal) {
  const svc = ROUTE_PROFILES[profile]?.service ?? ROUTE_PROFILES.car.service;
  const pts = waypoints.map(w => `${w[0].toFixed(6)},${w[1].toFixed(6)}`).join(";");
  const res = await fetch(`${ROUTER}/${svc}/route/v1/driving/${pts}?overview=full&geometries=geojson`, { signal });
  const json = await res.json().catch(() => null);
  if (!res.ok || json?.code !== "Ok" || !json.routes?.length) {
    throw new Error(json?.message || json?.code || `HTTP ${res.status}`);
  }
  const route = json.routes[0];
  return {
    coordinates: thinMeters(route.geometry.coordinates, 5).map(c => [round6(c[0]), round6(c[1])]),
    distance: Math.round(route.distance),
    duration: Math.round(route.duration)
  };
}

/** Douglas-Peucker with a tolerance in meters (routes come back with a point every few meters). */
function thinMeters(coords, tol) {
  if (coords.length < 3) return coords;
  const k = Math.cos(coords[0][1] * RAD);
  const pts = coords.map((c, i) => Object.assign(L.point(c[0] * 111320 * k, c[1] * 110540), { i }));
  return L.LineUtil.simplify(pts, tol).map(p => coords[p.i]);
}

/** Pick up to n points of a line (always both ends) to use as route waypoints. */
function sampleVertices(coords, n) {
  if (coords.length <= n) return coords.map(c => [c[0], c[1]]);
  const out = [];
  for (let i = 0; i < n; i++) out.push(coords[Math.round((i * (coords.length - 1)) / (n - 1))]);
  return out.map(c => [c[0], c[1]]);
}

/* -------------------------------------------- */
/*  Elevation profile                           */
/* -------------------------------------------- */

const ELEVATION_API = "https://api.open-meteo.com/v1/elevation";

/** Points spaced evenly along the line. */
function samplePath(coords, n, geo) {
  const total = pathLength(coords, geo);
  if (!total) return [{ c: coords[0], d: 0 }];
  const out = [];
  let seg = 0;
  let segStart = 0;
  let segLen = dist(coords[0], coords[1], geo);
  for (let i = 0; i < n; i++) {
    const target = (total * i) / (n - 1);
    while (seg < coords.length - 2 && segStart + segLen < target) {
      segStart += segLen;
      seg++;
      segLen = dist(coords[seg], coords[seg + 1], geo);
    }
    const k = segLen ? Math.min(1, Math.max(0, (target - segStart) / segLen)) : 0;
    const a = coords[seg];
    const b = coords[seg + 1];
    out.push({ c: [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k], d: target });
  }
  return out;
}

function lineCoords(g) {
  if (g.type === "LineString") return g.coordinates;
  if (g.type === "MultiLineString") return g.coordinates.flat();
  return [];
}

/** Elevation profile of a line. Uses the line's own altitudes (e.g. from GPX) when it has them. */
export async function elevationProfile(geometry) {
  const coords = lineCoords(geometry);
  if (coords.length < 2) throw new Error("line too short");
  let pts;
  if (coords.every(c => Number.isFinite(c[2]))) {
    const step = Math.max(1, Math.ceil(coords.length / 400));
    let d = 0;
    pts = [];
    coords.forEach((c, i) => {
      if (i) d += dist(coords[i - 1], c, true);
      if (i % step === 0 || i === coords.length - 1) pts.push({ c, d, e: c[2] });
    });
  } else {
    pts = samplePath(coords, 100, true);
    const lat = pts.map(p => p.c[1].toFixed(5)).join(",");
    const lng = pts.map(p => p.c[0].toFixed(5)).join(",");
    const res = await fetch(`${ELEVATION_API}?latitude=${lat}&longitude=${lng}`);
    const json = await res.json().catch(() => null);
    if (!res.ok || !Array.isArray(json?.elevation)) throw new Error(json?.reason || `HTTP ${res.status}`);
    json.elevation.forEach((e, i) => (pts[i].e = Number(e)));
  }
  let up = 0;
  let down = 0;
  for (let i = 1; i < pts.length; i++) {
    const diff = pts[i].e - pts[i - 1].e;
    if (diff > 0) up += diff;
    else down -= diff;
  }
  const es = pts.map(p => p.e);
  return { pts, up, down, min: Math.min(...es), max: Math.max(...es), total: pts.at(-1).d };
}

export function elevationHTML(prof) {
  const W = 300;
  const H = 100;
  const span = Math.max(1, prof.max - prof.min);
  const x = d => (prof.total ? (d / prof.total) * W : 0);
  const y = e => H - 4 - ((e - prof.min) / span) * (H - 12);
  const line = prof.pts.map((p, i) => `${i ? "L" : "M"}${x(p.d).toFixed(1)},${y(p.e).toFixed(1)}`).join("");
  const area = `${line}L${W},${H}L0,${H}Z`;
  return `<div class="imaps-elev">
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
      <path class="area" d="${area}"></path>
      <path class="line" d="${line}" vector-effect="non-scaling-stroke"></path>
      <line class="cursor" x1="-10" x2="-10" y1="0" y2="${H}" vector-effect="non-scaling-stroke"></line>
    </svg>
    <div class="imaps-elev-axis"><span>${Math.round(prof.max)} m</span><span>${Math.round(prof.min)} m</span></div>
    <div class="imaps-elev-stats">
      <span title="${esc(t("Ascent"))}"><i class="fa-solid fa-arrow-trend-up"></i> ${Math.round(prof.up)} m</span>
      <span title="${esc(t("Descent"))}"><i class="fa-solid fa-arrow-trend-down"></i> ${Math.round(prof.down)} m</span>
      <span title="${esc(t("ElevMinMax"))}"><i class="fa-solid fa-mountain"></i> ${Math.round(prof.min)}–${Math.round(prof.max)} m</span>
    </div>
    <div class="imaps-elev-read muted"></div>
  </div>`;
}

/* -------------------------------------------- */
/*  Geometry operations                         */
/* -------------------------------------------- */

const same = (a, b) => Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9;

/** Nearest point on a line to a latlng, measured in screen pixels at the current zoom. */
export function nearestOnPath(map, coords, latlng) {
  const z = map.getZoom();
  const p = map.project(latlng, z);
  const pts = coords.map(c => map.project([c[1], c[0]], z));
  let best = { d: Infinity, i: -1, latlng: null };
  for (let i = 0; i < pts.length - 1; i++) {
    const q = L.LineUtil.closestPointOnSegment(p, pts[i], pts[i + 1]);
    const d = q.distanceTo(p);
    if (d < best.d) best = { d, i, latlng: map.unproject(q, z) };
  }
  return best;
}

export function joinCoords(a, b, geo) {
  const options = [
    [dist(a.at(-1), b[0], geo), () => [...a, ...b]],
    [dist(a.at(-1), b.at(-1), geo), () => [...a, ...[...b].reverse()]],
    [dist(a[0], b.at(-1), geo), () => [...b, ...a]],
    [dist(a[0], b[0], geo), () => [...[...b].reverse(), ...a]]
  ];
  options.sort((x, y) => x[0] - y[0]);
  const out = options[0][1]();
  return out.filter((c, i) => !i || !same(c, out[i - 1]));
}

/** Douglas-Peucker on screen pixels at the current zoom; keeps the original coordinates. */
export function simplifyCoords(map, coords, tolerance, closed) {
  const z = map.getZoom();
  const src = closed ? coords.slice(0, -1) : coords;
  const pts = src.map((c, i) => Object.assign(map.project([c[1], c[0]], z), { i }));
  const kept = L.LineUtil.simplify(pts, tolerance).map(p => src[p.i]);
  if (closed) {
    if (kept.length < 3) return coords;
    return [...kept, kept[0]];
  }
  return kept.length >= 2 ? kept : coords;
}

/* -------------------------------------------- */
/*  GPX / KML                                   */
/* -------------------------------------------- */

const kids = (el, name) => [...el.children].filter(c => c.localName === name);
const kid = (el, name) => kids(el, name)[0] ?? null;
const text = (el, name) => kid(el, name)?.textContent?.trim() ?? "";

function kmlColor(abgr) {
  const s = String(abgr ?? "").trim();
  if (!/^[0-9a-f]{8}$/i.test(s)) return null;
  return `#${s.slice(6, 8)}${s.slice(4, 6)}${s.slice(2, 4)}`;
}

function toKmlColor(hex, alpha = 1) {
  const h = String(hex || "#3388ff").replace("#", "");
  const a = Math.round(alpha * 255).toString(16).padStart(2, "0");
  return `${a}${h.slice(4, 6)}${h.slice(2, 4)}${h.slice(0, 2)}`;
}

function gpxPoint(pt) {
  const c = [Number(pt.getAttribute("lon")), Number(pt.getAttribute("lat"))];
  const ele = Number(text(pt, "ele"));
  if (text(pt, "ele") && Number.isFinite(ele)) c.push(ele);
  return c;
}

function parseGPX(doc, fileName) {
  const feats = [];
  const root = doc.documentElement;
  for (const w of kids(root, "wpt")) {
    feats.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: gpxPoint(w).slice(0, 2) },
      properties: { name: text(w, "name"), description: text(w, "desc") || text(w, "cmt") }
    });
  }
  for (const r of kids(root, "rte")) {
    const coords = kids(r, "rtept").map(gpxPoint);
    if (coords.length >= 2) feats.push({ type: "Feature", geometry: { type: "LineString", coordinates: coords }, properties: { name: text(r, "name"), description: text(r, "desc") } });
  }
  for (const trk of kids(root, "trk")) {
    const segs = kids(trk, "trkseg").map(s => kids(s, "trkpt").map(gpxPoint)).filter(s => s.length >= 2);
    if (!segs.length) continue;
    feats.push({
      type: "Feature",
      geometry: segs.length === 1 ? { type: "LineString", coordinates: segs[0] } : { type: "MultiLineString", coordinates: segs },
      properties: { name: text(trk, "name"), description: text(trk, "desc") }
    });
  }
  const name = text(kid(root, "metadata") ?? root, "name") || fileName.replace(/\.[^.]+$/, "");
  return [{ name, features: feats }];
}

function kmlCoords(el) {
  return (el?.textContent ?? "").trim().split(/\s+/).filter(Boolean).map(s => {
    const [lng, lat, alt] = s.split(",").map(Number);
    return Number.isFinite(alt) && alt !== 0 ? [lng, lat, alt] : [lng, lat];
  }).filter(c => Number.isFinite(c[0]) && Number.isFinite(c[1]));
}

function kmlGeometries(el) {
  const out = [];
  for (const c of el.children) {
    switch (c.localName) {
      case "Point": out.push({ type: "Point", coordinates: kmlCoords(kid(c, "coordinates"))[0]?.slice(0, 2) }); break;
      case "LineString": out.push({ type: "LineString", coordinates: kmlCoords(kid(c, "coordinates")) }); break;
      case "Polygon": {
        const ring = b => kmlCoords(kid(kid(b, "LinearRing") ?? b, "coordinates"));
        const rings = [...kids(c, "outerBoundaryIs"), ...kids(c, "innerBoundaryIs")].map(ring).filter(r => r.length >= 4);
        if (rings.length) out.push({ type: "Polygon", coordinates: rings });
        break;
      }
      case "MultiGeometry": out.push(...kmlGeometries(c)); break;
    }
  }
  return out.filter(g => g.coordinates && (g.type === "Point" || g.coordinates.length));
}

function mergeGeometries(geoms) {
  if (geoms.length === 1) return geoms[0];
  const types = new Set(geoms.map(g => g.type));
  if (types.size === 1 && types.has("LineString")) return { type: "MultiLineString", coordinates: geoms.map(g => g.coordinates) };
  if (types.size === 1 && types.has("Polygon")) return { type: "MultiPolygon", coordinates: geoms.map(g => g.coordinates) };
  return null;
}

function parseKML(doc, fileName) {
  const styles = new Map();
  for (const s of doc.getElementsByTagNameNS("*", "Style")) {
    if (s.getAttribute("id")) styles.set(`#${s.getAttribute("id")}`, s);
  }
  for (const m of doc.getElementsByTagNameNS("*", "StyleMap")) {
    const normal = [...m.getElementsByTagNameNS("*", "Pair")].find(p => text(p, "key") === "normal");
    const target = styles.get(text(normal ?? m, "styleUrl"));
    if (target && m.getAttribute("id")) styles.set(`#${m.getAttribute("id")}`, target);
  }
  const groups = new Map();
  for (const pm of doc.getElementsByTagNameNS("*", "Placemark")) {
    const folder = pm.parentElement?.localName === "Folder" ? text(pm.parentElement, "name") : "";
    const style = kid(pm, "Style") ?? styles.get(text(pm, "styleUrl"));
    const lineStyle = style ? kid(style, "LineStyle") : null;
    const polyStyle = style ? kid(style, "PolyStyle") : null;
    const iconStyle = style ? kid(style, "IconStyle") : null;
    const props = { name: text(pm, "name"), description: text(pm, "description").replace(/<[^>]+>/g, " ").trim() };
    const color = kmlColor(text(lineStyle ?? polyStyle ?? iconStyle ?? pm, "color"));
    if (color) props.color = color;
    if (lineStyle && text(lineStyle, "width")) props["stroke-width"] = Number(text(lineStyle, "width"));
    const geoms = kmlGeometries(pm);
    const merged = mergeGeometries(geoms);
    const list = merged ? [merged] : geoms;
    if (!groups.has(folder)) groups.set(folder, []);
    for (const g of list) groups.get(folder).push({ type: "Feature", geometry: g, properties: { ...props } });
  }
  const docName = text(doc.getElementsByTagNameNS("*", "Document")[0] ?? doc.documentElement, "name") || fileName.replace(/\.[^.]+$/, "");
  return [...groups.entries()].filter(([, f]) => f.length).map(([name, features]) => ({ name: name || docName, features }));
}

/** GPX / KML text -> [{ name, features }] (one entry per layer). */
export function parseXmlImport(src, fileName = "import") {
  const doc = new DOMParser().parseFromString(src, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("XML");
  const root = doc.documentElement.localName;
  if (root === "gpx") return parseGPX(doc, fileName);
  if (root === "kml") return parseKML(doc, fileName);
  throw new Error(t("ImportUnknown"));
}

const xml = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function toGPX(map) {
  const wpts = [];
  const trks = [];
  for (const layer of map.layers) {
    for (const f of layer.features) {
      const g = f.geometry;
      const p = f.properties ?? {};
      const meta = `<name>${xml(p.name)}</name>${p.description ? `<desc>${xml(p.description)}</desc>` : ""}`;
      const pt = (c, tag) => `<${tag} lat="${c[1]}" lon="${c[0]}">${Number.isFinite(c[2]) ? `<ele>${c[2]}</ele>` : ""}</${tag}>`;
      if (g.type === "Point") wpts.push(`<wpt lat="${g.coordinates[1]}" lon="${g.coordinates[0]}">${meta}</wpt>`);
      else {
        const segs = g.type === "LineString" ? [g.coordinates]
          : g.type === "MultiLineString" ? g.coordinates
          : g.type === "Polygon" ? [g.coordinates[0]]
          : g.type === "MultiPolygon" ? g.coordinates.map(r => r[0]) : [];
        if (segs.length) trks.push(`<trk>${meta}${segs.map(s => `<trkseg>${s.map(c => pt(c, "trkpt")).join("")}</trkseg>`).join("")}</trk>`);
      }
    }
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Maxicze's Interactive Maps" xmlns="http://www.topografix.com/GPX/1/1">
<metadata><name>${xml(map.name)}</name></metadata>
${wpts.join("\n")}
${trks.join("\n")}
</gpx>`;
}

export function toKML(map) {
  const coordStr = cs => cs.map(c => c.slice(0, 3).join(",")).join(" ");
  const geomKML = g => {
    switch (g.type) {
      case "Point": return `<Point><coordinates>${g.coordinates.join(",")}</coordinates></Point>`;
      case "LineString": return `<LineString><coordinates>${coordStr(g.coordinates)}</coordinates></LineString>`;
      case "Polygon": return `<Polygon>${g.coordinates.map((r, i) => `<${i ? "innerBoundaryIs" : "outerBoundaryIs"}><LinearRing><coordinates>${coordStr(r)}</coordinates></LinearRing></${i ? "innerBoundaryIs" : "outerBoundaryIs"}>`).join("")}</Polygon>`;
      case "MultiLineString": return `<MultiGeometry>${g.coordinates.map(c => geomKML({ type: "LineString", coordinates: c })).join("")}</MultiGeometry>`;
      case "MultiPolygon": return `<MultiGeometry>${g.coordinates.map(c => geomKML({ type: "Polygon", coordinates: c })).join("")}</MultiGeometry>`;
      default: return "";
    }
  };
  const folders = map.layers.map(layer => {
    const marks = layer.features.map(f => {
      const p = f.properties ?? {};
      const color = p.color || layer.color;
      const style = `<Style><IconStyle><color>${toKmlColor(color)}</color></IconStyle><LineStyle><color>${toKmlColor(color, p.opacity ?? 1)}</color><width>${p.weight ?? 3}</width></LineStyle><PolyStyle><color>${toKmlColor(color, p.fillOpacity ?? 0.25)}</color></PolyStyle></Style>`;
      return `<Placemark><name>${xml(p.name)}</name>${p.description ? `<description>${xml(p.description)}</description>` : ""}${style}${geomKML(f.geometry)}</Placemark>`;
    }).join("\n");
    return `<Folder><name>${xml(layer.name)}</name>${layer.hidden ? "<visibility>0</visibility>" : ""}\n${marks}\n</Folder>`;
  }).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${xml(map.name)}</name>
${folders}
</Document></kml>`;
}

/* -------------------------------------------- */
/*  Interactive tools on MapView                */
/* -------------------------------------------- */

function wpIcon(n) {
  return L.divIcon({ className: "imaps-wp", html: `<span>${n}</span>`, iconSize: [22, 22], iconAnchor: [11, 11] });
}

const methods = {
  isGeo() {
    return this.data.kind !== "image";
  },

  scale() {
    return this.isGeo() ? null : this.data.scale;
  },

  fmtLength(m) {
    return fmtLength(m, this.isGeo(), this.scale());
  },

  fmtArea(a) {
    return fmtArea(a, this.isGeo(), this.scale());
  },

  stats(fid) {
    const hit = this.find(fid);
    return hit ? featureStats(hit.feature, this.isGeo()) : {};
  },

  /* ---------- modes (route / measure / split / join / extend) ---------- */

  _startMode(mode) {
    this.stopMode(false);
    const pm = this.map.pm;
    if (pm) {
      pm.disableDraw?.();
      pm.disableGlobalEditMode?.();
      pm.disableGlobalDragMode?.();
      pm.disableGlobalRemovalMode?.();
      pm.disableGlobalCutMode?.();
    }
    this.map.closePopup();
    this._mode = mode;
    this.map.doubleClickZoom.disable();
    this.el.classList.add("imaps-in-mode");

    const bar = L.DomUtil.create("div", "imaps-modebar", this.el);
    L.DomEvent.disableClickPropagation(bar);
    L.DomEvent.disableScrollPropagation(bar);
    bar.innerHTML = `<i class="${mode.icon}"></i>
      <span class="imaps-mode-text">${esc(mode.hint)}</span>
      ${mode.extra ?? ""}
      <span class="imaps-mode-info"></span>
      ${(mode.buttons ?? []).map(b => `<button type="button" data-mode-act="${b.act}" title="${esc(b.title ?? b.label)}"><i class="${b.icon}"></i> ${esc(b.label)}</button>`).join("")}
      <button type="button" data-mode-act="finish" class="primary"><i class="fa-solid fa-check"></i> ${esc(t("Done"))}</button>
      ${mode.cancel ? `<button type="button" data-mode-act="cancel" title="${esc(t("Cancel"))}"><i class="fa-solid fa-xmark"></i></button>` : ""}`;
    bar.addEventListener("click", ev => {
      const b = ev.target.closest("[data-mode-act]");
      if (!b) return;
      const act = b.dataset.modeAct;
      if (act === "finish") this.stopMode(true);
      else if (act === "cancel") this.stopMode(false);
      else mode.action?.(act);
    });
    bar.addEventListener("change", ev => mode.barChange?.(ev.target));
    mode.bar = bar;

    this._modeKeys = ev => {
      if (!this._mode || ev.target.closest?.("input, textarea, select, [contenteditable]")) return;
      if (ev.key === "Enter") this.stopMode(true);
      else if (ev.key === "Escape") this.stopMode(!mode.cancel);
      else if ((ev.key === "Backspace" || ev.key === "Delete") && mode.undo) mode.undo();
      else return;
      ev.preventDefault();
      ev.stopPropagation();
    };
    document.addEventListener("keydown", this._modeKeys, true);
    mode.start?.();
    this.onData?.();
  },

  setModeInfo(html) {
    const el = this._mode?.bar?.querySelector(".imaps-mode-info");
    if (el) el.innerHTML = html;
  },

  stopMode(commit = true) {
    const mode = this._mode;
    if (!mode) return;
    this._mode = null;
    document.removeEventListener("keydown", this._modeKeys, true);
    mode.bar?.remove();
    if (this.map) {
      this.map.doubleClickZoom.enable();
      this.el.classList.remove("imaps-in-mode");
    }
    try {
      mode.stop?.(commit);
    } finally {
      this.onData?.();
    }
  },

  modeName() {
    return this._mode?.name ?? null;
  },

  /* ---------- measure ---------- */

  startMeasure() {
    if (this._mode?.name === "measure") return this.stopMode();
    const view = this;
    const map = this.map;
    const style = { color: "#ff6400", weight: 3, dashArray: "6 6", interactive: false, pmIgnore: true };
    const group = L.layerGroup().addTo(map);
    const line = L.polyline([], style).addTo(group);
    const ghost = L.polyline([], Object.assign({}, style, { opacity: 0.5 })).addTo(group);
    const tip = L.tooltip({ permanent: true, direction: "right", offset: [12, 0], className: "imaps-measure-tip" });
    const mode = {
      name: "measure",
      icon: "fa-solid fa-ruler",
      hint: t("MeasureHelp"),
      pts: [],
      buttons: [
        { act: "clear", icon: "fa-solid fa-eraser", label: t("Clear") },
        ...(this.editable ? [{ act: "save", icon: "fa-solid fa-floppy-disk", label: t("SaveAsLine") }] : [])
      ],
      total() {
        let s = 0;
        for (let i = 1; i < this.pts.length; i++) s += map.distance(this.pts[i - 1], this.pts[i]);
        return s;
      },
      show(ll, extra = 0) {
        const s = this.total() + extra;
        const txt = view.fmtLength(s);
        if (ll) tip.setLatLng(ll).setContent(txt);
        if (ll && !map.hasLayer(tip)) tip.addTo(map);
        view.setModeInfo(`<b>${esc(txt)}</b>`);
      },
      click(ev) {
        this.pts.push(ev.latlng);
        line.setLatLngs(this.pts);
        L.circleMarker(ev.latlng, { radius: 4, color: "#ff6400", fillColor: "#fff", fillOpacity: 1, weight: 2, interactive: false, pmIgnore: true }).addTo(group);
        this.show(ev.latlng);
      },
      move(ev) {
        if (!this.pts.length) return;
        ghost.setLatLngs([this.pts.at(-1), ev.latlng]);
        this.show(ev.latlng, map.distance(this.pts.at(-1), ev.latlng));
      },
      undo() {
        this.pts.pop();
        group.clearLayers();
        line.setLatLngs(this.pts).addTo(group);
        ghost.setLatLngs([]).addTo(group);
        for (const p of this.pts) L.circleMarker(p, { radius: 4, color: "#ff6400", fillColor: "#fff", fillOpacity: 1, weight: 2, interactive: false, pmIgnore: true }).addTo(group);
        if (this.pts.length) this.show(this.pts.at(-1));
        else {
          tip.remove();
          view.setModeInfo("");
        }
      },
      action(act) {
        if (act === "clear") {
          this.pts = [];
          this.undo();
        } else if (act === "save" && this.pts.length >= 2) {
          const coords = this.pts.map(p => [round6(p.lng), round6(p.lat)]);
          view.stopMode();
          view.addFeature({ geometry: { type: "LineString", coordinates: coords }, properties: {} }, { focusName: true });
        }
      },
      stop() {
        group.remove();
        tip.remove();
      }
    };
    this._startMode(mode);
  },

  /* ---------- routing ---------- */

  /** Draw / edit a line that follows roads. */
  startRoute({ fid = null, from = null } = {}) {
    if (!this.editable || !this.isGeo()) return;
    const view = this;
    const map = this.map;
    const hit = fid ? this.find(fid) : null;
    const old = hit ? JSON.parse(JSON.stringify({ geometry: hit.feature.geometry, route: hit.feature.properties.route ?? null })) : null;
    const r = hit?.feature.properties.route;
    const group = L.layerGroup().addTo(map);
    const profiles = Object.keys(ROUTE_PROFILES);
    const mode = {
      name: "route",
      icon: "fa-solid fa-road",
      hint: t("RouteHelp"),
      cancel: true,
      fid,
      created: false,
      profile: r?.profile ?? this.routeProfile ?? "car",
      wps: (r?.waypoints ?? []).map(c => L.latLng(c[1], c[0])),
      busy: false,
      timer: null,
      abort: null,
      extra: `<select data-mode="profile" title="${esc(t("RouteProfile"))}">${profiles.map(p => `<option value="${p}">${esc(t(`Profile.${p}`))}</option>`).join("")}</select>`,
      start() {
        this.bar.querySelector('[data-mode="profile"]').value = this.profile;
        if (from) this.wps.push(from);
        this.draw();
        this.info();
      },
      barChange(el) {
        if (el.dataset.mode !== "profile") return;
        this.profile = el.value;
        view.routeProfile = el.value;
        this.changed();
      },
      click(ev) {
        if (this.wps.length >= MAX_WAYPOINTS) return notify("warn", t("RouteTooMany", { n: MAX_WAYPOINTS }));
        this.wps.push(ev.latlng);
        this.changed();
      },
      featureClick(ev, id) {
        if (id === this.fid && this.wps.length >= 2) this.insert(ev.latlng);
        else this.click(ev);
      },
      insert(ll) {
        let best = 1;
        let bestCost = Infinity;
        for (let i = 1; i < this.wps.length; i++) {
          const cost = map.distance(this.wps[i - 1], ll) + map.distance(ll, this.wps[i]) - map.distance(this.wps[i - 1], this.wps[i]);
          if (cost < bestCost) {
            bestCost = cost;
            best = i;
          }
        }
        this.wps.splice(best, 0, ll);
        this.changed();
      },
      undo() {
        if (!this.wps.length) return;
        this.wps.pop();
        this.changed();
      },
      draw() {
        group.clearLayers();
        if (this.busy || !this.fid) {
          L.polyline(this.wps, { color: "#ff6400", weight: 2, dashArray: "4 6", interactive: false, pmIgnore: true }).addTo(group);
        }
        this.wps.forEach((ll, i) => {
          const m = L.marker(ll, { draggable: true, icon: wpIcon(i + 1), pmIgnore: true, zIndexOffset: 1000, title: t("WaypointHint") });
          m.on("click", e => L.DomEvent.stopPropagation(e));
          m.on("dragend", () => {
            this.wps[i] = m.getLatLng();
            this.changed();
          });
          m.on("contextmenu", e => {
            L.DomEvent.stopPropagation(e);
            L.DomEvent.preventDefault(e.originalEvent);
            this.wps.splice(i, 1);
            this.changed();
          });
          m.addTo(group);
        });
      },
      info() {
        const f = this.fid ? view.find(this.fid)?.feature : null;
        const rr = f?.properties.route;
        const parts = [t("RoutePoints", { n: this.wps.length })];
        if (this.busy) parts.push(`<i class="fa-solid fa-spinner fa-spin"></i>`);
        else if (rr?.distance != null && this.wps.length >= 2) parts.push(`<b>${esc(fmtLength(rr.distance, true))}</b>`, esc(fmtDuration(rr.duration)));
        view.setModeInfo(parts.join(" · "));
      },
      changed() {
        clearTimeout(this.timer);
        this.timer = setTimeout(() => this.compute(), 250);
        this.draw();
        this.info();
      },
      async compute() {
        this.timer = null;
        if (this.wps.length < 2) {
          this.draw();
          return;
        }
        this.abort?.abort();
        const abort = (this.abort = new AbortController());
        this.busy = true;
        this.draw();
        this.info();
        const wps = this.wps.map(ll => [round6(ll.lng), round6(ll.lat)]);
        try {
          const res = await fetchRoute(this.profile, wps, abort.signal);
          if (abort.signal.aborted) return;
          const route = { profile: this.profile, waypoints: wps, distance: res.distance, duration: res.duration };
          const geometry = { type: "LineString", coordinates: res.coordinates };
          const target = this.fid ? view.find(this.fid) : null;
          if (target) {
            target.feature.geometry = geometry;
            target.feature.properties.route = route;
            view._replaceLeaflet(this.fid);
            view.save();
          } else if (view._mode === this) {
            const f = view.addFeature({ geometry, properties: { route } });
            this.fid = f.id;
            this.created = true;
          }
        } catch (err) {
          if (err.name === "AbortError") return;
          console.warn(err);
          notify("warn", t("RouteFailed", { error: err.message }));
        } finally {
          if (this.abort === abort) {
            this.busy = false;
            if (view._mode === this) {
              this.draw();
              this.info();
            }
          }
        }
      },
      stop(commit) {
        clearTimeout(this.timer);
        this.abort?.abort();
        group.remove();
        if (!commit) {
          if (this.created && this.fid) {
            view.layerById.get(this.fid)?.remove();
            view.removeFeature(this.fid);
          } else if (old && this.fid) {
            const target = view.find(this.fid);
            if (target) {
              target.feature.geometry = old.geometry;
              if (old.route) target.feature.properties.route = old.route;
              else delete target.feature.properties.route;
              view._replaceLeaflet(this.fid);
              view.save();
            }
          }
          return;
        }
        if (this.timer !== null && this.wps.length >= 2) this.compute();
        if (this.fid) view.select(this.fid);
      }
    };
    this._startMode(mode);
  },

  /** Recompute a route line (after changing its profile, or when snapping a drawn line to roads). */
  async recomputeRoute(fid, { profile, snap = false } = {}) {
    const hit = this.find(fid);
    if (!hit) return;
    const p = hit.feature.properties;
    const coords = lineCoords(hit.feature.geometry);
    const route = Object.assign({}, p.route ?? {}, { profile: profile ?? p.route?.profile ?? this.routeProfile ?? "car" });
    if (snap || !route.waypoints) route.waypoints = sampleVertices(coords, SNAP_WAYPOINTS).map(c => [round6(c[0]), round6(c[1])]);
    if (route.waypoints.length < 2) return;
    this._routing = true;
    this.onData?.();
    try {
      const res = await fetchRoute(route.profile, route.waypoints);
      const target = this.find(fid);
      if (!target) return;
      route.distance = res.distance;
      route.duration = res.duration;
      target.feature.geometry = { type: "LineString", coordinates: res.coordinates };
      target.feature.properties.route = route;
      this._replaceLeaflet(fid);
      this.save();
    } catch (err) {
      notify("warn", t("RouteFailed", { error: err.message }));
    } finally {
      this._routing = false;
      this.onData?.();
    }
  },

  /** Make a route an ordinary line again (keeps its shape, drops the waypoints). */
  detachRoute(fid) {
    const hit = this.find(fid);
    if (!hit) return;
    delete hit.feature.properties.route;
    this.save();
  },

  /* ---------- line / polygon operations ---------- */

  _setGeometry(fid, geometry, { dropRoute = true } = {}) {
    const hit = this.find(fid);
    if (!hit) return null;
    hit.feature.geometry = geometry;
    if (dropRoute) delete hit.feature.properties.route;
    this._elev?.delete(fid);
    this._replaceLeaflet(fid);
    this.save();
    return hit;
  },

  reverseLine(fid) {
    const hit = this.find(fid);
    if (!hit) return;
    const g = hit.feature.geometry;
    const route = hit.feature.properties.route;
    if (g.type === "LineString") g.coordinates.reverse();
    else if (g.type === "MultiLineString") g.coordinates = g.coordinates.reverse().map(c => c.reverse());
    else return;
    if (route?.waypoints) route.waypoints.reverse();
    this._setGeometry(fid, g, { dropRoute: false });
    notify("info", t("Reversed"));
  },

  simplifyFeature(fid) {
    const hit = this.find(fid);
    if (!hit) return;
    const g = hit.feature.geometry;
    const before = featureStats(hit.feature, this.isGeo()).vertices;
    let next;
    if (g.type === "LineString") next = { type: "LineString", coordinates: simplifyCoords(this.map, g.coordinates, 3, false) };
    else if (g.type === "MultiLineString") next = { type: "MultiLineString", coordinates: g.coordinates.map(c => simplifyCoords(this.map, c, 3, false)) };
    else if (g.type === "Polygon") next = { type: "Polygon", coordinates: g.coordinates.map(r => simplifyCoords(this.map, r, 3, true)) };
    else if (g.type === "MultiPolygon") next = { type: "MultiPolygon", coordinates: g.coordinates.map(p => p.map(r => simplifyCoords(this.map, r, 3, true))) };
    else return;
    this._setGeometry(fid, next);
    const after = featureStats(this.find(fid).feature, this.isGeo()).vertices;
    notify("info", t("Simplified", { before, after }));
  },

  lineToPolygon(fid) {
    const hit = this.find(fid);
    const g = hit?.feature.geometry;
    if (g?.type !== "LineString" || g.coordinates.length < 3) return notify("warn", t("NeedThreePoints"));
    const ring = [...g.coordinates];
    if (!same(ring[0], ring.at(-1))) ring.push(ring[0]);
    this._setGeometry(fid, { type: "Polygon", coordinates: [ring] });
  },

  polygonToLine(fid) {
    const hit = this.find(fid);
    const g = hit?.feature.geometry;
    if (!g) return;
    if (g.type === "Polygon") this._setGeometry(fid, { type: "LineString", coordinates: g.coordinates[0] });
    else if (g.type === "MultiPolygon") this._setGeometry(fid, { type: "MultiLineString", coordinates: g.coordinates.map(p => p[0]) });
  },

  /** Split a multi-line into separate features, or a multi-polygon into separate polygons. */
  explodeFeature(fid) {
    const hit = this.find(fid);
    const g = hit?.feature.geometry;
    if (!g || !g.type.startsWith("Multi")) return;
    const single = g.type.slice(5);
    const [first, ...rest] = g.coordinates;
    hit.feature.geometry = { type: single, coordinates: first };
    rest.forEach((coords, i) => {
      const copy = JSON.parse(JSON.stringify(hit.feature));
      copy.id = ctx.randomID();
      copy.geometry = { type: single, coordinates: coords };
      if (copy.properties.name) copy.properties.name += ` (${i + 2})`;
      hit.layer.features.push(copy);
      this._addLeaflet(copy, hit.layer);
    });
    this._replaceLeaflet(fid);
    this.save();
  },

  startSplit(fid) {
    const hit = this.find(fid);
    if (hit?.feature.geometry.type !== "LineString") return;
    const view = this;
    const mode = {
      name: "split",
      icon: "fa-solid fa-scissors",
      hint: t("SplitHelp"),
      featureClick(ev, id) {
        if (id === fid) this.click(ev);
      },
      click(ev) {
        const h = view.find(fid);
        if (!h) return view.stopMode();
        const coords = h.feature.geometry.coordinates;
        const near = nearestOnPath(view.map, coords, ev.latlng);
        if (near.d > 15) return notify("warn", t("SplitMiss"));
        const pt = [round6(near.latlng.lng), round6(near.latlng.lat)];
        const a = coords.slice(0, near.i + 1);
        const b = coords.slice(near.i + 1);
        if (!same(a.at(-1), pt)) a.push(pt);
        if (!same(b[0], pt)) b.unshift(pt);
        if (a.length < 2 || b.length < 2) return notify("warn", t("SplitEnd"));
        view.stopMode();
        h.feature.geometry = { type: "LineString", coordinates: a };
        delete h.feature.properties.route;
        const copy = JSON.parse(JSON.stringify(h.feature));
        copy.id = ctx.randomID();
        copy.geometry = { type: "LineString", coordinates: b };
        if (copy.properties.name) copy.properties.name += " (2)";
        h.layer.features.splice(h.layer.features.indexOf(h.feature) + 1, 0, copy);
        view._addLeaflet(copy, h.layer);
        view._replaceLeaflet(fid);
        view.save();
        view.select(fid);
        notify("info", t("SplitDone"));
      }
    };
    this._startMode(mode);
  },

  startJoin(fid) {
    const view = this;
    const mode = {
      name: "join",
      icon: "fa-solid fa-link",
      hint: t("JoinHelp"),
      featureClick(ev, id) {
        if (id === fid) return;
        const a = view.find(fid);
        const b = view.find(id);
        if (!a || !b) return view.stopMode();
        if (a.feature.geometry.type !== "LineString" || b.feature.geometry.type !== "LineString") return notify("warn", t("JoinOnlyLines"));
        const coords = joinCoords(a.feature.geometry.coordinates, b.feature.geometry.coordinates, view.isGeo());
        view.stopMode();
        view.layerById.get(id)?.remove();
        view.removeFeature(id);
        view._setGeometry(fid, { type: "LineString", coordinates: coords });
        view.select(fid);
        notify("info", t("JoinDone"));
      },
      click() {}
    };
    this._startMode(mode);
  },

  /** Keep drawing a line from one of its ends. */
  startExtend(fid, fromStart = false) {
    const hit = this.find(fid);
    if (hit?.feature.geometry.type !== "LineString") return;
    const view = this;
    const map = this.map;
    const old = JSON.parse(JSON.stringify(hit.feature.geometry));
    const color = hit.feature.properties.color || hit.layer.color;
    const ghost = L.polyline([], { color, weight: 2, dashArray: "5 5", interactive: false, pmIgnore: true }).addTo(map);
    const end = () => {
      const c = view.find(fid)?.feature.geometry.coordinates;
      if (!c) return null;
      const p = fromStart ? c[0] : c.at(-1);
      return L.latLng(p[1], p[0]);
    };
    const mode = {
      name: "extend",
      icon: "fa-solid fa-pen-nib",
      hint: t("ExtendHelp"),
      cancel: true,
      click(ev) {
        const h = view.find(fid);
        if (!h) return view.stopMode();
        const c = h.feature.geometry.coordinates;
        const pt = [round6(ev.latlng.lng), round6(ev.latlng.lat)];
        if (fromStart) c.unshift(pt);
        else c.push(pt);
        view._setGeometry(fid, h.feature.geometry);
        this.show();
      },
      featureClick(ev) {
        this.click(ev);
      },
      move(ev) {
        const e = end();
        if (e) ghost.setLatLngs([e, ev.latlng]);
      },
      undo() {
        const h = view.find(fid);
        const c = h?.feature.geometry.coordinates;
        if (!c || c.length <= old.coordinates.length || c.length <= 2) return;
        if (fromStart) c.shift();
        else c.pop();
        view._setGeometry(fid, h.feature.geometry);
        this.show();
      },
      show() {
        view.setModeInfo(`<b>${esc(view.fmtLength(view.stats(fid).length ?? 0))}</b>`);
      },
      start() {
        this.show();
      },
      stop(commit) {
        ghost.remove();
        if (!commit) view._setGeometry(fid, old);
        view.select(fid);
      }
    };
    this._startMode(mode);
  },

  /** Cut a hole (or a bite) out of a polygon with Geoman's cut tool. */
  startHole(fid) {
    const l = this.layerById.get(fid);
    if (!l || !this.map.pm) return;
    this.stopMode(false);
    this.map.pm.enableGlobalCutMode({ layersToCut: [l], allowSelfIntersection: false });
    notify("info", t("HoleHelp"));
  },

  _onCut(e) {
    const fid = e.originalLayer?._imapsFid;
    const hit = fid ? this.find(fid) : null;
    const res = e.layer;
    res?.remove();
    this.groups.forEach(g => g.removeLayer(res));
    this.map.pm.disableGlobalCutMode?.();
    if (!hit || !res) return;
    const gj = res.toGeoJSON(8);
    const geoms = gj.type === "FeatureCollection" ? gj.features.map(f => f.geometry) : [gj.geometry ?? gj];
    const polys = geoms.flatMap(g => (g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : []));
    if (!polys.length) return this._replaceLeaflet(fid);
    this._setGeometry(fid, polys.length === 1 ? { type: "Polygon", coordinates: polys[0] } : { type: "MultiPolygon", coordinates: polys });
  },

  /* ---------- elevation ---------- */

  async loadElevation(fid) {
    const hit = this.find(fid);
    if (!hit) return;
    this._elev ??= new Map();
    const key = JSON.stringify(hit.feature.geometry).length + ":" + JSON.stringify(lineCoords(hit.feature.geometry).slice(0, 3));
    this._elev.set(fid, { key, loading: true });
    this.onData?.();
    try {
      const prof = await elevationProfile(hit.feature.geometry);
      this._elev.set(fid, { key, prof });
    } catch (err) {
      this._elev.delete(fid);
      notify("warn", t("ElevationFailed", { error: err.message }));
    }
    this.onData?.();
  },

  elevation(fid) {
    const hit = this.find(fid);
    const e = this._elev?.get(fid);
    if (!hit || !e) return null;
    const key = JSON.stringify(hit.feature.geometry).length + ":" + JSON.stringify(lineCoords(hit.feature.geometry).slice(0, 3));
    return e.key === key ? e : null;
  },

  showElevationPoint(fid, ratio) {
    const prof = this.elevation(fid)?.prof;
    this._elevMarker?.remove();
    this._elevMarker = null;
    if (!prof || ratio == null) return null;
    const d = ratio * prof.total;
    let best = prof.pts[0];
    for (const p of prof.pts) if (Math.abs(p.d - d) < Math.abs(best.d - d)) best = p;
    this._elevMarker = L.circleMarker([best.c[1], best.c[0]], { radius: 6, color: "#fff", weight: 2, fillColor: "#ff6400", fillOpacity: 1, interactive: false, pmIgnore: true }).addTo(this.map);
    return best;
  }
};

/** Add the line tools to MapView. `c` provides { t, esc, notify, lang, randomID }. */
export function installLineTools(MapView, c) {
  ctx = c;
  for (const [k, fn] of Object.entries(methods)) MapView.prototype[k] = fn;
}
