/* ============================================================
 *  Maxicze's Interactive Maps
 *  uMap-like maps inside Foundry VTT: OpenStreetMap / satellite
 *  tiles or your own image, Google-Maps style zoom, layers with
 *  points, lines, zones and circles, and scenes made from maps.
 * ============================================================ */

import {
  installLineTools, ROUTE_PROFILES, dashArray, dashKey, featureStats, fmtDuration, fmtLength,
  elevationHTML, parseXmlImport, toGPX, toKML
} from "./lines.js";
import { installAttributes, attrsHTML, featureSeen } from "./attributes.js";
import { getPref, foldedLayers, setFoldedLayers, liveViews } from "./prefs.js";

const MOD = "interactive-maps";
const SOCKET = `module.${MOD}`;
const TAB = "imaps";
const ICON = "fa-solid fa-map-location-dot";
const DEFAULT_ICON = "fa-solid fa-location-dot";
const DEFAULT_COLORS = ["#e6194b", "#3cb44b", "#4363d8", "#f58231", "#911eb4", "#42d4f4", "#f032e6", "#9a6324", "#000075", "#808000"];

const OSM_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

/* Open base maps, the same family uMap offers (only ones that need no API key). */
const BASES = {
  osm: {
    label: "OpenStreetMap",
    group: "osm",
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    maxZoom: 19,
    attribution: OSM_ATTR
  },
  osmde: {
    label: "OpenStreetMap DE",
    group: "osm",
    url: "https://tile.openstreetmap.de/{z}/{x}/{y}.png",
    maxZoom: 18,
    attribution: OSM_ATTR
  },
  osmfr: {
    label: "OpenStreetMap France",
    group: "osm",
    url: "https://{s}.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png",
    subdomains: "abc",
    maxZoom: 20,
    attribution: `${OSM_ATTR}, OSM France`
  },
  cyclosm: {
    label: "CyclOSM",
    group: "osm",
    url: "https://{s}.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png",
    subdomains: "abc",
    maxZoom: 20,
    attribution: `${OSM_ATTR}, <a href="https://www.cyclosm.org">CyclOSM</a>`
  },
  opnv: {
    label: "ÖPNVKarte (transport)",
    group: "osm",
    url: "https://tileserver.memomaps.de/tilegen/{z}/{x}/{y}.png",
    maxZoom: 18,
    attribution: `${OSM_ATTR}, &copy; memomaps.de`
  },
  osmhot: {
    group: "osm",
    label: "OpenStreetMap HOT",
    url: "https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png",
    subdomains: "abc",
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, HOT / OSM France'
  },
  topo: {
    label: "OpenTopoMap",
    group: "terrain",
    url: "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
    subdomains: "abc",
    maxZoom: 17,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, SRTM | &copy; <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)'
  },
  esritopo: {
    label: "Esri World Topo",
    group: "terrain",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}",
    maxZoom: 19,
    attribution: "Tiles &copy; Esri"
  },
  sat: {
    label: "Esri World Imagery",
    group: "sat",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    maxZoom: 19,
    attribution: "Tiles &copy; Esri, Maxar, Earthstar Geographics"
  },
  esristreet: {
    label: "Esri World Street",
    group: "other",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
    maxZoom: 19,
    attribution: "Tiles &copy; Esri"
  },
  voyager: {
    label: "CARTO Voyager",
    group: "other",
    url: "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png",
    subdomains: "abcd",
    maxZoom: 20,
    attribution: `${OSM_ATTR} &copy; <a href="https://carto.com/attributions">CARTO</a>`
  },
  light: {
    label: "CARTO Positron",
    group: "other",
    url: "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png",
    subdomains: "abcd",
    maxZoom: 20,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>'
  },
  dark: {
    label: "CARTO Dark Matter",
    group: "other",
    url: "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
    subdomains: "abcd",
    maxZoom: 20,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>'
  }
};

/* Transparent tile overlays that can be stacked on any base map. */
const OVERLAYS = {
  places: {
    label: "Esri – places & borders (for satellite)",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
    maxZoom: 19,
    attribution: "Labels &copy; Esri"
  },
  labels: {
    label: "CARTO labels",
    url: "https://{s}.basemaps.cartocdn.com/rastertiles/voyager_only_labels/{z}/{x}/{y}{r}.png",
    subdomains: "abcd",
    maxZoom: 20,
    attribution: "&copy; CARTO"
  },
  hillshade: {
    label: "Esri Hillshade",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/Elevation/World_Hillshade/MapServer/tile/{z}/{y}/{x}",
    maxZoom: 16,
    opacity: 0.35,
    attribution: "Hillshade &copy; Esri"
  },
  hiking: {
    label: "Waymarked Trails – hiking",
    url: "https://tile.waymarkedtrails.org/hiking/{z}/{x}/{y}.png",
    maxZoom: 18,
    attribution: '&copy; <a href="https://waymarkedtrails.org">Waymarked Trails</a>'
  },
  cycling: {
    label: "Waymarked Trails – cycling",
    url: "https://tile.waymarkedtrails.org/cycling/{z}/{x}/{y}.png",
    maxZoom: 18,
    attribution: '&copy; <a href="https://waymarkedtrails.org">Waymarked Trails</a>'
  },
  railway: {
    label: "OpenRailwayMap",
    url: "https://{s}.tiles.openrailwaymap.org/standard/{z}/{x}/{y}.png",
    subdomains: "abc",
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openrailwaymap.org">OpenRailwayMap</a>'
  },
  seamap: {
    label: "OpenSeaMap",
    url: "https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png",
    maxZoom: 18,
    attribution: '&copy; <a href="https://www.openseamap.org">OpenSeaMap</a>'
  }
};

const BASE_GROUPS = ["osm", "terrain", "sat", "other"];

const DRAW_TOOLS = [
  { shape: "Marker", icon: "fa-solid fa-location-dot", key: "ToolMarker" },
  { shape: "Line", icon: "fa-solid fa-route", key: "ToolLine" },
  { shape: "Route", icon: "fa-solid fa-road", key: "ToolRoute", geo: true },
  { shape: "Polygon", icon: "fa-solid fa-draw-polygon", key: "ToolPolygon" },
  { shape: "Rectangle", icon: "fa-regular fa-square", key: "ToolRectangle" },
  { shape: "Circle", icon: "fa-regular fa-circle", key: "ToolCircle" }
];

const MARKER_ICONS = [
  "fa-solid fa-location-dot", "fa-solid fa-star", "fa-solid fa-flag", "fa-solid fa-house", "fa-solid fa-city",
  "fa-solid fa-chess-rook", "fa-solid fa-landmark", "fa-solid fa-church", "fa-solid fa-dungeon", "fa-solid fa-skull",
  "fa-solid fa-dragon", "fa-solid fa-ghost", "fa-solid fa-crown", "fa-solid fa-shield-halved", "fa-solid fa-khanda",
  "fa-solid fa-campground", "fa-solid fa-tree", "fa-solid fa-mountain", "fa-solid fa-water", "fa-solid fa-anchor",
  "fa-solid fa-ship", "fa-solid fa-car", "fa-solid fa-plane", "fa-solid fa-train", "fa-solid fa-shop",
  "fa-solid fa-utensils", "fa-solid fa-beer-mug-empty", "fa-solid fa-bed", "fa-solid fa-hospital", "fa-solid fa-gem",
  "fa-solid fa-coins", "fa-solid fa-key", "fa-solid fa-scroll", "fa-solid fa-book", "fa-solid fa-user",
  "fa-solid fa-users", "fa-solid fa-crosshairs", "fa-solid fa-circle-exclamation", "fa-solid fa-circle-question", "fa-solid fa-bolt",
  "fa-solid fa-fire", "fa-solid fa-biohazard", "fa-solid fa-moon", "fa-solid fa-eye", "fa-solid fa-paw"
];

/* -------------------------------------------- */
/*  Helpers                                     */
/* -------------------------------------------- */

/* True when this file runs in the standalone web editor (editor.html) instead of Foundry. */
const STANDALONE = !!globalThis.IMAPS_STANDALONE;

/**
 * Everything the map code needs from its surroundings. Inside Foundry these use the Foundry API;
 * the standalone editor replaces them with setHost().
 */
const host = {
  lang: () => game.i18n.lang,
  t: (key, data) => (data ? game.i18n.format(`IMAPS.${key}`, data) : game.i18n.localize(`IMAPS.${key}`)),
  isGM: () => game.user.isGM,
  allMaps: () => game.settings.get(MOD, "maps") ?? {},
  setAllMaps: all => game.settings.set(MOD, "maps", all),
  notify: (type, msg, opts) => ui.notifications[type](msg, opts),
  confirm: (title, html) => Dialog2().confirm({ window: { title }, content: html }),
  prompt: (title, html, label, read, icon) => Dialog2().prompt({
    window: { title, icon },
    content: html,
    ok: { label, callback: (_e, button) => read(button.form) },
    rejectClose: false
  }),
  enrich: html => TE().enrichHTML(html, { secrets: game.user.isGM }),
  dropDoc: async ev => {
    const data = TE().getDragEventData(ev);
    if (!data?.uuid) return null;
    const doc = await fromUuid(data.uuid);
    return doc ? { uuid: data.uuid, name: doc.name, documentName: doc.documentName, type: doc.type } : null;
  },
  linkName: uuid => {
    const doc = fromUuidSync(uuid);
    if (!doc) return uuid;
    return doc.documentName === "JournalEntryPage" && doc.parent ? `${doc.parent.name}: ${doc.name}` : doc.name;
  },
  /** Does this user own (OWNER) any of these actors, or any actor inside these folders (or their subfolders)? */
  ownsAny: uuids => {
    const owned = game.actors.filter(a => a.testUserPermission(game.user, "OWNER"));
    return uuids.some(uuid => {
      const [kind, id] = String(uuid).split(".");
      if (kind === "Actor") return owned.some(a => a.id === id);
      if (kind !== "Folder") return false;
      return owned.some(a => {
        for (let f = a.folder; f; f = f.folder) if (f.id === id) return true;
        return false;
      });
    });
  },
  /** Actor folders and actors the GM can pick as viewers. */
  actorChoices: () => {
    const path = f => (f.folder ? `${path(f.folder)} / ${f.name}` : f.name);
    const folders = game.folders.filter(f => f.type === "Actor")
      .map(f => ({ uuid: f.uuid, name: path(f), folder: true }))
      .sort((a, b) => a.name.localeCompare(b.name));
    const actors = game.actors.contents
      .map(a => ({ uuid: a.uuid, name: a.folder ? `${a.name} (${a.folder.name})` : a.name, folder: false }))
      .sort((a, b) => a.name.localeCompare(b.name));
    return [...folders, ...actors];
  },
  journalList: () => game.journal.contents
    .filter(j => j.testUserPermission(game.user, "LIMITED"))
    .map(j => ({ uuid: j.uuid, name: j.name, folder: j.folder?.name ?? "" }))
    .sort((a, b) => (a.folder || "").localeCompare(b.folder || "") || a.name.localeCompare(b.name)),
  openLink: uuid => openLink(uuid),
  pickImage: current => new Promise(resolve => {
    new (FP())({ type: "image", current, callback: path => resolve(path) }).render(true);
  }),
  download: (text, mime, name) => foundry.utils.saveDataToFile(text, mime, name),
  url: path => path,
  features: { scenes: true, links: true },
  createScene: async mapId => (await createInteractiveScene(mapId))?.view(),
  snapshot: view => snapshotToScene(view),
  openEditor: mapId => openMapWindow(mapId),
  broadcastView: view => broadcastView(view),
  editorUrl: mapId => `${foundry.utils.getRoute(`modules/${MOD}/editor.html`)}${mapId ? `#${mapId}` : ""}`
};

export function setHost(overrides) {
  Object.assign(host, overrides);
}

const t = (key, data) => host.t(key, data);
const clone = obj => JSON.parse(JSON.stringify(obj));
const randomID = () => {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let id = "";
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  for (const b of bytes) id += chars[b % chars.length];
  return id;
};
const isGM = () => host.isGM();
const notify = (type, msg, opts) => host.notify(type, msg, opts);

function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function TE() {
  return foundry.applications.ux?.TextEditor?.implementation ?? globalThis.TextEditor;
}

function FP() {
  return foundry.applications.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
}

const Dialog2 = () => foundry.applications.api.DialogV2;

function debounce(fn, ms) {
  let timer = null;
  const wrapped = (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      fn(...args);
    }, ms);
  };
  wrapped.pending = () => timer !== null;
  return wrapped;
}

function loadImage(src, cors = false) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (cors) img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Image failed: ${src}`));
    img.src = src;
  });
}

function pinIcon(icon, color) {
  return L.divIcon({
    className: "imaps-pin",
    html: `<div class="imaps-pin-body" style="--pin:${esc(color)}"><i class="${esc(icon || DEFAULT_ICON)}"></i></div>`,
    iconSize: [30, 38],
    iconAnchor: [15, 37],
    popupAnchor: [0, -36],
    tooltipAnchor: [0, -38]
  });
}

/** Documents linked to an object (old maps kept a single `link`). */
function featureLinks(p) {
  const out = Array.isArray(p?.links) ? [...p.links] : [];
  if (p?.link && !out.includes(p.link)) out.unshift(p.link);
  return out;
}

/** Icon for a linked document, read from its UUID. */
function linkIcon(uuid) {
  const parts = String(uuid).split(".");
  const type = ["JournalEntryPage", "JournalEntry", "Actor", "Item", "Scene", "RollTable", "Playlist", "Macro", "Cards"]
    .find(k => parts.includes(k));
  return {
    JournalEntryPage: "fa-solid fa-file-lines", JournalEntry: "fa-solid fa-book-open", Actor: "fa-solid fa-user",
    Item: "fa-solid fa-gem", Scene: "fa-solid fa-map", RollTable: "fa-solid fa-table-list",
    Playlist: "fa-solid fa-music", Macro: "fa-solid fa-code", Cards: "fa-solid fa-cards-blank"
  }[type] ?? "fa-solid fa-link";
}

/** Changes that store a new list of links on an object. */
function linkChanges(links) {
  return { links: links.length ? [...new Set(links)] : null, link: null };
}

function featureKind(f) {
  const g = f.geometry?.type;
  if (g === "Point") return f.properties?.radius ? "circle" : "marker";
  if (g === "LineString" || g === "MultiLineString") return "line";
  if (g === "Polygon" || g === "MultiPolygon") return "polygon";
  return "other";
}

function featureIcon(f) {
  switch (featureKind(f)) {
    case "marker": return f.properties?.icon || DEFAULT_ICON;
    case "circle": return "fa-regular fa-circle";
    case "line": return "fa-solid fa-route";
    case "polygon": return "fa-solid fa-draw-polygon";
    default: return "fa-solid fa-shapes";
  }
}

function baseDef(map) {
  if (map.base === "custom") {
    return {
      url: map.customUrl || BASES.osm.url,
      attribution: map.customAttribution || "",
      subdomains: "abc",
      maxZoom: 19
    };
  }
  return BASES[map.base] ?? BASES.osm;
}

function tileLayerFor(def) {
  return L.tileLayer(def.url, {
    subdomains: def.subdomains ?? "abc",
    maxNativeZoom: def.maxZoom ?? 19,
    maxZoom: 20,
    opacity: def.opacity ?? 1,
    attribution: def.attribution
  });
}

function baseOptionsHTML(selected, withCustom) {
  let html = "";
  for (const g of BASE_GROUPS) {
    html += `<optgroup label="${esc(t(`BaseGroup.${g}`))}">`;
    for (const [k, b] of Object.entries(BASES)) {
      if (b.group === g) html += `<option value="${k}" ${selected === k ? "selected" : ""}>${esc(b.label)}</option>`;
    }
    html += "</optgroup>";
  }
  if (withCustom) html += `<option value="custom" ${selected === "custom" ? "selected" : ""}>${esc(t("CustomTiles"))}</option>`;
  return html;
}

function imageBounds(map) {
  return L.latLngBounds([[-(map.imageH || 1000), 0], [0, map.imageW || 1000]]);
}

/* -------------------------------------------- */
/*  Storage (world setting)                     */
/* -------------------------------------------- */

function newLayer(name, color) {
  return { id: randomID(), name, color: color ?? DEFAULT_COLORS[0], visible: true, hidden: false, features: [] };
}

function newMap(name) {
  return {
    id: randomID(),
    name,
    kind: "geo",
    base: "osm",
    customUrl: "",
    customAttribution: "",
    overlays: [],
    image: "",
    imageW: 0,
    imageH: 0,
    shared: false,
    view: { lat: 52.07, lng: 19.48, zoom: 6 },
    layers: [newLayer(t("DefaultLayer"))]
  };
}

function normalizeMap(m) {
  const base = newMap(m.name ?? "Map");
  delete base.layers;
  const out = Object.assign(base, m);
  out.view = Object.assign({ lat: 52.07, lng: 19.48, zoom: 6 }, m.view ?? {});
  out.layers = (m.layers ?? []).map(l => Object.assign({ visible: true, hidden: false, color: DEFAULT_COLORS[0], features: [] }, l));
  out.attributes = Array.isArray(m.attributes) ? m.attributes : [];
  for (const l of out.layers) {
    l.features = l.features.filter(f => f?.geometry).map(f => {
      f.type = "Feature";
      f.id ??= randomID();
      f.properties ??= {};
      return f;
    });
  }
  return out;
}

function allMaps() {
  return host.allMaps() ?? {};
}

function getMap(id) {
  const m = allMaps()[id];
  return m ? normalizeMap(clone(m)) : null;
}

function listMaps() {
  return Object.values(allMaps())
    .filter(m => isGM() || m.shared)
    .sort((a, b) => String(a.name).localeCompare(String(b.name), host.lang()));
}

async function saveMap(map) {
  if (!isGM()) return;
  const all = clone(allMaps());
  all[map.id] = clone(map);
  await host.setAllMaps(all);
}

async function removeMap(id) {
  const all = clone(allMaps());
  delete all[id];
  await host.setAllMaps(all);
}

/* -------------------------------------------- */
/*  Import (GeoJSON / uMap)                     */
/* -------------------------------------------- */

function umapColor(opts) {
  return opts?.color || opts?.fillColor || null;
}

function featureFromImport(f) {
  if (!f?.geometry) return null;
  const src = f.properties ?? {};
  const opts = src._umap_options ?? src._storage_options ?? {};
  const props = {
    name: src.name ?? src.title ?? "",
    description: src.description ?? ""
  };
  const color = umapColor(opts) ?? src.color ?? src.stroke ?? src["marker-color"] ?? null;
  if (color) props.color = color;
  if (src.radius) props.radius = Number(src.radius);
  if (opts.weight || src["stroke-width"]) props.weight = Number(opts.weight ?? src["stroke-width"]);
  if (opts.fillOpacity ?? src["fill-opacity"]) props.fillOpacity = Number(opts.fillOpacity ?? src["fill-opacity"]);
  if (src.icon && String(src.icon).startsWith("fa-")) props.icon = src.icon;
  return { type: "Feature", id: randomID(), geometry: f.geometry, properties: props };
}

/** Turn GeoJSON / uMap JSON into { layers, view? } */
function parseImport(json, fileName = "import") {
  const layers = [];
  let view = null;
  let name = null;
  let extra = {};
  const pushCollection = (fc, layerName, color) => {
    const layer = newLayer(layerName, color ?? DEFAULT_COLORS[layers.length % DEFAULT_COLORS.length]);
    const feats = fc.type === "Feature" ? [fc] : (fc.features ?? []);
    layer.features = feats.map(featureFromImport).filter(Boolean);
    layers.push(layer);
  };

  if (json?.type !== "umap" && Array.isArray(json?.layers) && json.layers.some(l => Array.isArray(l?.features))) {
    // Our own export format (a FeatureCollection that also carries the layers, attributes and start area)
    name = json.name ?? null;
    if (json.view) view = json.view;
    for (const l of json.layers) {
      const layer = newLayer(l.name ?? t("Layer"), l.color);
      layer.hidden = !!l.hidden;
      layer.visible = l.visible !== false;
      layer.features = (l.features ?? []).filter(f => f?.geometry).map(f => Object.assign(clone(f), { id: randomID() }));
      layers.push(layer);
    }
    if (Array.isArray(json.attributes)) extra.attributes = clone(json.attributes);
    if (json.viewBy) extra.viewBy = json.viewBy;
    if (Array.isArray(json.startBounds)) extra.startBounds = json.startBounds;
    if (json.kind === "image") Object.assign(extra, { kind: "image", image: json.image, imageW: json.imageW, imageH: json.imageH, scale: json.scale });
    else if (json.base) Object.assign(extra, { base: json.base, customUrl: json.customUrl, overlays: json.overlays });
  } else if (json?.type === "umap") {
    name = json.properties?.name ?? null;
    if (json.geometry?.type === "Point") {
      const [lng, lat] = json.geometry.coordinates;
      view = { lat, lng, zoom: Number(json.properties?.zoom ?? 6) };
    }
    for (const fc of json.layers ?? []) {
      const opts = fc._umap_options ?? fc._storage ?? {};
      pushCollection(fc, opts.name ?? `${t("Layer")} ${layers.length + 1}`, umapColor(opts));
    }
  } else if (json?.type === "FeatureCollection" || json?.type === "Feature") {
    pushCollection(json, fileName.replace(/\.[^.]+$/, ""));
  } else {
    throw new Error(t("ImportUnknown"));
  }
  return { layers, view, name, extra };
}

function pickFile(accept) {
  return new Promise(resolve => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.addEventListener("change", async () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      resolve({ name: file.name, text: await file.text() });
    });
    input.click();
  });
}

function fileSlug(name) {
  return String(name ?? "").replace(/[^\p{L}\p{N}_-]+/gu, "_") || "map";
}

const IMPORT_ACCEPT = ".json,.geojson,.umap,.gpx,.kml";

/** Parse an imported file: GeoJSON, uMap, our own export, GPX or KML. */
function parseImportFile(file) {
  const src = file.text.replace(/^﻿/, "").trim();
  if (src.startsWith("<")) {
    const layers = parseXmlImport(src, file.name).map((g, i) => {
      const layer = newLayer(g.name, DEFAULT_COLORS[i % DEFAULT_COLORS.length]);
      layer.features = g.features.map(featureFromImport).filter(Boolean);
      return layer;
    });
    if (!layers.length) throw new Error(t("ImportUnknown"));
    return { layers, view: null, name: file.name.replace(/\.[^.]+$/, "") };
  }
  return parseImport(JSON.parse(src), file.name);
}

function exportMap(map) {
  const data = {
    type: "FeatureCollection",
    name: map.name,
    view: map.view,
    features: map.layers.flatMap(l => l.features.map(f => ({
      type: "Feature",
      geometry: f.geometry,
      properties: Object.assign({}, f.properties, { layer: l.name, color: f.properties.color || l.color })
    }))),
    layers: map.layers,
    attributes: map.attributes ?? [],
    viewBy: map.viewBy,
    startBounds: map.startBounds,
    kind: map.kind,
    base: map.base,
    customUrl: map.customUrl,
    overlays: map.overlays,
    image: map.image,
    imageW: map.imageW,
    imageH: map.imageH,
    scale: map.scale
  };
  const fname = `${fileSlug(map.name)}.geojson`;
  host.download(JSON.stringify(data, null, 2), "application/geo+json", fname);
}

/* -------------------------------------------- */
/*  MapView: one Leaflet map bound to map data  */
/* -------------------------------------------- */

const VIEWS = new Set();

class MapView {
  constructor(el, mapId, { editable = false, overlay = false, onSelect = null, onData = null, onGone = null } = {}) {
    this.onGone = onGone;
    this.el = el;
    this.mapId = mapId;
    this.editable = editable && isGM();
    this.overlay = overlay;
    this.onSelect = onSelect;
    this.onData = onData;
    this.data = getMap(mapId);
    el._imapsView = this;
    // Foundry opens every clicked <a href> in a new browser tab; Leaflet's buttons are <a href="#">,
    // so keep those clicks inside the map (real links such as the attribution still open normally).
    if (!el._imapsLinkGuard) {
      el._imapsLinkGuard = true;
      el.addEventListener("click", ev => {
        const a = ev.target.closest?.("a[href]");
        if (a && a.getAttribute("href").startsWith("#")) {
          ev.preventDefault();
          ev.stopPropagation();
        }
      });
    }
    this.lastJSON = JSON.stringify(this.data);
    this.groups = new Map();
    this.layerById = new Map();
    this.hiddenLocal = new Set();
    this.selected = null;
    this.activeLayerId = this.data.layers[0]?.id ?? null;
    this._save = debounce(() => this._flush(), 350);
    this._saving = 0;
    this._build(true);
    VIEWS.add(this);
  }

  /* ---------- lifecycle ---------- */

  _build(first) {
    const d = this.data;
    const image = d.kind === "image";
    this.map = L.map(this.el, {
      crs: image ? L.CRS.Simple : L.CRS.EPSG3857,
      minZoom: image ? -5 : 2,
      maxZoom: image ? 5 : 20,
      zoomSnap: 0.25,
      zoomDelta: 0.5,
      wheelPxPerZoomLevel: 100,
      worldCopyJump: !image,
      attributionControl: true
    });
    this.map.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank">Leaflet</a>');
    this.fitStart({ animate: false });
    this._setBase();
    this._addHomeControl();
    this.renderFeatures();
    if (this.editable) this._setupEditing();
    if (!image) this._addSearch();
    if (!this.editable) this._addLayerToggle();
    this._addAttrControl();
    if (this.overlay && isGM()) this._addGMControls();
    this._addMeasureControl();
    this.map.on("click", ev => {
      if (this._mode) return this._mode.click?.(ev);
      if (this.editable) this.select(null);
    });
    this.map.on("mousemove", ev => this._mode?.move?.(ev));

    if (first) {
      this._ro = new ResizeObserver(() => {
        if (!this.map) return;
        this.map.invalidateSize();
        // the container had no size when the map was built: fit the start area now
        if (this._needFit && this.el.clientWidth && this.el.clientHeight) this.fitStart({ animate: false });
      });
      this._ro.observe(this.el);
      if (this.editable) {
        this.el.addEventListener("dragover", ev => ev.preventDefault());
        this.el.addEventListener("drop", ev => this._onDrop(ev));
      }
    }
  }

  /* ---------- start area ("default zoom") ---------- */

  startBounds() {
    const d = this.data;
    if (Array.isArray(d.startBounds) && d.startBounds.length === 2) return L.latLngBounds(d.startBounds);
    if (d.kind === "image" && d.image && !d.viewSet) return imageBounds(d);
    return null;
  }

  /** Zoom to the start area (or the old saved center/zoom when there is none). */
  fitStart({ animate = true } = {}) {
    if (!this.map) return;
    const b = this.startBounds();
    const sized = this.el.clientWidth > 0 && this.el.clientHeight > 0;
    this._needFit = !sized;
    if (!sized) {
      // The container has no size yet (window still opening, tab in background): try again shortly.
      clearTimeout(this._fitTimer);
      this._fitTries = (this._fitTries ?? 0) + 1;
      if (this._fitTries < 50) {
        this._fitTimer = setTimeout(() => {
          if (!this.map || !this._needFit) return;
          this.map.invalidateSize();
          this.fitStart({ animate: false });
        }, 100);
      }
    } else this._fitTries = 0;
    if (b?.isValid()) {
      if (animate && sized) this.map.flyToBounds(b, { duration: 0.6 });
      else this.map.fitBounds(b, { animate: false });
    } else {
      const v = this.data.view;
      if (animate && sized) this.map.flyTo([v.lat, v.lng], v.zoom, { duration: 0.6 });
      else this.map.setView([v.lat, v.lng], v.zoom, { animate: false });
    }
  }

  _addHomeControl() {
    const view = this;
    const Home = L.Control.extend({
      onAdd() {
        const div = L.DomUtil.create("div", "imaps-home leaflet-bar");
        div.innerHTML = `<a href="#" role="button" title="${esc(t("GoHome"))}"><i class="fa-solid fa-house"></i></a>`;
        L.DomEvent.disableClickPropagation(div);
        div.querySelector("a").addEventListener("click", ev => {
          ev.preventDefault();
          view.fitStart();
        });
        return div;
      }
    });
    new Home({ position: "topleft" }).addTo(this.map);
  }

  /** Ruler button (for everyone): measure distances by clicking on the map. */
  _addMeasureControl() {
    const view = this;
    const Measure = L.Control.extend({
      onAdd() {
        const div = L.DomUtil.create("div", "imaps-measure leaflet-bar");
        div.innerHTML = `<a href="#" role="button" title="${esc(t("Measure"))}"><i class="fa-solid fa-ruler"></i></a>`;
        L.DomEvent.disableClickPropagation(div);
        div.querySelector("a").addEventListener("click", ev => {
          ev.preventDefault();
          view.startMeasure();
        });
        return div;
      }
    });
    new Measure({ position: "topleft" }).addTo(this.map);
  }

  setStartArea(bounds) {
    if (bounds) this.data.startBounds = bounds.map(p => [Number(p[0].toFixed(6)), Number(p[1].toFixed(6))]);
    else delete this.data.startBounds;
    this.showStartArea(this._startShown);
    if (this.editable) this.save();
    notify("info", t(bounds ? "StartAreaSet" : "StartAreaCleared"));
  }

  /** Draw a rectangle on the map that becomes the start area. */
  pickStartArea() {
    if (!this.editable) return;
    this._pickingStart = true;
    const pm = this.map.pm;
    pm.disableGlobalEditMode?.();
    pm.disableGlobalDragMode?.();
    pm.disableGlobalRemovalMode?.();
    pm.enableDraw("Rectangle", {
      continueDrawing: false,
      pathOptions: { color: "#ff6400", dashArray: "8 6", fillOpacity: 0.05, weight: 2 }
    });
    notify("info", t("PickStartAreaHelp"));
  }

  /** Show / hide the dashed outline of the start area (shown while the Map tab is open). */
  showStartArea(on) {
    this._startShown = !!on;
    this._startRect?.remove();
    this._startRect = null;
    if (!on || !this.map) return;
    const b = this.startBounds();
    if (!b?.isValid() || !this.data.startBounds) return;
    this._startRect = L.rectangle(b, {
      color: "#ff6400",
      weight: 2,
      dashArray: "8 6",
      fill: true,
      fillOpacity: 0.04,
      interactive: false,
      pmIgnore: true
    }).addTo(this.map);
  }

  rebuild() {
    this.stopMode(false);
    this.map.remove();
    this.groups.clear();
    this.layerById.clear();
    this._layerControl = null;
    this._startRect = null;
    this._build(false);
    if (this._startShown) this.showStartArea(true);
  }

  destroy() {
    VIEWS.delete(this);
    this.stopMode(true);
    if (this._save.pending()) this._flush();
    this._ro?.disconnect();
    this.map?.remove();
    this.map = null;
  }

  /** Called when the world setting changed. */
  externalUpdate() {
    if (!this.map || this._save.pending() || this._saving) return;
    const fresh = getMap(this.mapId);
    if (!fresh) return this.onGone?.();
    const json = JSON.stringify(fresh);
    if (json === this.lastJSON) return;
    const old = this.data;
    this.data = fresh;
    this.lastJSON = json;
    if (!this.data.layers.some(l => l.id === this.activeLayerId)) this.activeLayerId = this.data.layers[0]?.id ?? null;
    if (old.kind !== fresh.kind) this.rebuild();
    else {
      if (old.base !== fresh.base || old.customUrl !== fresh.customUrl || old.image !== fresh.image
        || JSON.stringify(old.overlays) !== JSON.stringify(fresh.overlays)) this._setBase();
      this.renderFeatures();
    }
    if (this._startShown) this.showStartArea(true);
    this.onData?.();
  }

  /* ---------- saving ---------- */

  save() {
    if (!this.editable) return;
    this.lastJSON = JSON.stringify(this.data);
    this._save();
    this.onData?.();
  }

  async _flush() {
    this._saving++;
    try {
      this.lastJSON = JSON.stringify(this.data);
      await saveMap(this.data);
    } catch (err) {
      console.error(err);
      notify("error", t("SaveFailed"));
    } finally {
      this._saving--;
    }
  }

  /* ---------- base map ---------- */

  _setBase() {
    if (this.base) this.base.remove();
    for (const o of this.overlayLayers ?? []) o.remove();
    this.base = null;
    this.overlayLayers = [];
    const d = this.data;
    if (d.kind === "image") {
      if (!d.image) return;
      const b = imageBounds(d);
      this.base = L.imageOverlay(host.url(d.image), b, { interactive: false }).addTo(this.map);
      this.base.bringToBack();
      this.map.setMaxBounds(b.pad(1));
    } else {
      const def = this.localBase ? BASES[this.localBase] : baseDef(d);
      this.base = tileLayerFor(def).addTo(this.map);
      this.base.bringToBack();
      for (const key of d.overlays ?? []) {
        const o = OVERLAYS[key];
        if (o) this.overlayLayers.push(tileLayerFor(o).addTo(this.map));
      }
    }
  }

  /* ---------- features ---------- */

  layerData(id) {
    return this.data.layers.find(l => l.id === id) ?? null;
  }

  find(fid) {
    for (const layer of this.data.layers) {
      const index = layer.features.findIndex(f => f.id === fid);
      if (index >= 0) return { layer, feature: layer.features[index], index };
    }
    return null;
  }

  isLayerShown(layer) {
    if (!isGM() && layer.hidden) return false;
    if (this.forcedLayer(layer)) return true;
    if (this.editable) return layer.visible;
    return layer.visible ? !this.hiddenLocal.has(layer.id) : this.hiddenLocal.has(`show:${layer.id}`);
  }

  renderFeatures() {
    if (!this.map) return;
    // detach the old groups from the layer switcher first: removing a tracked group from the map
    // fires "overlayremove", which would be remembered as the user hiding that layer
    const ctl = this._layerControl;
    if (ctl) for (const entry of [...ctl._layers]) ctl.removeLayer(entry.layer);
    for (const g of this.groups.values()) g.remove();
    this.groups.clear();
    this.layerById.clear();
    for (const layer of this.data.layers) {
      if (!isGM() && layer.hidden) continue;
      const group = L.featureGroup();
      this.groups.set(layer.id, group);
      for (const f of layer.features) this._addLeaflet(f, layer, group);
      if (this.isLayerShown(layer)) group.addTo(this.map);
    }
    this._highlight();
    this._refreshLayerToggle();
    this._refreshAttrControl();
    if (this.editable && this.map.pm.globalEditModeEnabled()) {
      this.map.pm.disableGlobalEditMode();
      this.map.pm.enableGlobalEditMode();
    }
  }

  _makeLayer(f, layer) {
    const p = f.properties;
    // "view by attribute": objects take the colour of their value, the rest turn grey (or are filtered out)
    const as = this.attrStyle(f);
    if (as?.hidden || !featureSeen(f.properties)) return null;
    const color = as ? as.color : p.color || layer.color;
    const style = {
      color,
      weight: Number(p.weight ?? 3),
      opacity: as?.dim ? 0.45 : Number(p.opacity ?? 1),
      fillColor: color,
      fillOpacity: as ? (as.dim ? 0.06 : Math.max(0.4, Number(p.fillOpacity ?? 0.25))) : Number(p.fillOpacity ?? 0.25),
      dashArray: dashArray(p)
    };
    const g = f.geometry;
    let l;
    try {
      if (g.type === "Point" && p.radius) {
        l = L.circle([g.coordinates[1], g.coordinates[0]], Object.assign({}, style, { radius: Number(p.radius) }));
      } else if (g.type === "Point") {
        l = L.marker([g.coordinates[1], g.coordinates[0]], { icon: pinIcon(p.icon, color) });
      } else {
        l = L.GeoJSON.geometryToLayer(f, Object.assign({}, style, {
          pointToLayer: (_ft, ll) => L.marker(ll, { icon: pinIcon(p.icon, color) })
        }));
      }
    } catch (err) {
      console.warn(`${MOD} | bad feature`, f, err);
      return null;
    }
    const hint = String(p.hint ?? "").trim();
    const hintHTML = (hint ? `<div class="imaps-tip-hint">${esc(hint).replace(/\n/g, "<br>")}</div>` : "") + attrsHTML(this.data, p);
    const nameHTML = p.name ? `<div class="imaps-tip-name">${esc(p.name)}</div>` : "";
    // hover tooltips follow the personal preference (separately for viewing and editing)
    const tips = getPref(this.editable ? "tipsEdit" : "tipsView");
    const label = !!p.showLabel && !!p.name;
    if (label || (tips && (p.name || hintHTML))) {
      const kind = featureKind(f);
      // a permanent label shows only the name; the short description joins it while hovering
      l.bindTooltip(label ? nameHTML : nameHTML + hintHTML, {
        permanent: label,
        direction: kind === "marker" ? "top" : "center",
        className: label ? "imaps-label" : `imaps-hover${hintHTML ? " imaps-has-hint" : ""}`,
        sticky: !label && kind !== "marker"
      });
      if (label && hintHTML && tips) {
        l.on("mouseover", () => l.setTooltipContent(nameHTML + hintHTML));
        l.on("mouseout", () => l.setTooltipContent(nameHTML));
      }
    }
    return l;
  }

  _addLeaflet(f, layer, group = this.groups.get(layer.id)) {
    const l = this._makeLayer(f, layer);
    if (!l) return null;
    l._imapsFid = f.id;
    l.on("click", ev => {
      // while Geoman draws or cuts, let the click reach the map so a vertex can be placed on top of other shapes
      const pm = this.map.pm;
      if (this.editable && (pm?.globalDrawModeEnabled?.() || pm?.globalCutModeEnabled?.())) return;
      L.DomEvent.stopPropagation(ev);
      if (this._mode) {
        const m = this._mode;
        return m.featureClick ? m.featureClick(ev, f.id) : m.click?.(ev);
      }
      if (this.editable) {
        if (this.map.pm.globalRemovalModeEnabled()) return;
        this.select(f.id);
      } else this.popup(f.id, ev.latlng);
    });
    if (this.editable) l.on("pm:edit", () => !l._pmTempLayer && this._geometryChanged(f.id, l));
    group?.addLayer(l);
    this.layerById.set(f.id, l);
    return l;
  }

  _replaceLeaflet(fid) {
    const hit = this.find(fid);
    const old = this.layerById.get(fid);
    if (old) old.remove();
    this.groups.forEach(g => old && g.removeLayer(old));
    this.layerById.delete(fid);
    if (!hit) return;
    const l = this._addLeaflet(hit.feature, hit.layer);
    if (l && this.editable && this.map.pm.globalEditModeEnabled()) l.pm?.enable();
    this._highlight();
  }

  _geometryChanged(fid, l) {
    const hit = this.find(fid);
    if (!hit) return;
    const gj = l.toGeoJSON(8);
    hit.feature.geometry = gj.geometry;
    if (l instanceof L.Circle) hit.feature.properties.radius = l.getRadius();
    // a route edited by hand no longer follows its waypoints
    delete hit.feature.properties.route;
    this.save();
  }

  addFeature(geojson, { focusName = false } = {}) {
    let layer = this.layerData(this.activeLayerId) ?? this.data.layers[0];
    if (!layer) {
      layer = newLayer(t("DefaultLayer"));
      this.data.layers.push(layer);
      this.renderFeatures();
    }
    this.activeLayerId = layer.id;
    const f = {
      type: "Feature",
      id: randomID(),
      geometry: geojson.geometry,
      properties: Object.assign({ name: "", description: "" }, geojson.properties ?? {})
    };
    layer.features.push(f);
    if (!layer.visible) {
      layer.visible = true;
      this.groups.get(layer.id)?.addTo(this.map);
    }
    this._addLeaflet(f, layer);
    this.focusName = focusName;
    this.save();
    this.select(f.id);
    return f;
  }

  duplicateFeature(fid) {
    const hit = this.find(fid);
    if (!hit) return;
    const copy = clone(hit.feature);
    copy.id = randomID();
    if (copy.properties.name) copy.properties.name += ` (${t("Copy")})`;
    // nudge the copy a little so it does not sit exactly on the original
    const px = this.map.latLngToContainerPoint(this.map.getCenter());
    const shift = this.map.containerPointToLatLng(px.add([20, 20]));
    const c = this.map.getCenter();
    const dLat = shift.lat - c.lat;
    const dLng = shift.lng - c.lng;
    const move = coords => (typeof coords[0] === "number" ? [coords[0] + dLng, coords[1] + dLat, ...coords.slice(2)] : coords.map(move));
    copy.geometry.coordinates = move(copy.geometry.coordinates);
    hit.layer.features.push(copy);
    this._addLeaflet(copy, hit.layer);
    this.save();
    this.select(copy.id);
  }

  updateFeature(fid, changes) {
    const hit = this.find(fid);
    if (!hit) return;
    for (const [k, v] of Object.entries(changes)) {
      if (v === null || v === undefined || v === "") delete hit.feature.properties[k];
      else hit.feature.properties[k] = v;
    }
    this._replaceLeaflet(fid);
    this.save();
  }

  moveFeature(fid, layerId) {
    const hit = this.find(fid);
    const target = this.layerData(layerId);
    if (!hit || !target || hit.layer === target) return;
    hit.layer.features.splice(hit.index, 1);
    target.features.push(hit.feature);
    this.renderFeatures();
    this.save();
  }

  removeFeature(fid, { leaflet = true } = {}) {
    const hit = this.find(fid);
    if (!hit) return;
    hit.layer.features.splice(hit.index, 1);
    if (leaflet) this.layerById.get(fid)?.remove();
    this.layerById.delete(fid);
    if (this.selected === fid) this.selected = null;
    this.save();
    this.onSelect?.(this.selected);
  }

  select(fid) {
    this.selected = fid;
    this._highlight();
    this.onSelect?.(fid);
  }

  _highlight() {
    for (const [fid, l] of this.layerById) {
      const on = fid === this.selected;
      const els = [];
      if (l._icon) els.push(l._icon);
      if (l.getElement?.()) els.push(l.getElement());
      l.eachLayer?.(sub => {
        if (sub._icon) els.push(sub._icon);
        if (sub.getElement?.()) els.push(sub.getElement());
      });
      for (const el of els) el?.classList.toggle("imaps-selected", on);
    }
  }

  focus(fid, { popup = false } = {}) {
    const l = this.layerById.get(fid);
    if (!l) return;
    if (l.getBounds) {
      const b = l.getBounds();
      if (b.isValid()) this.map.flyToBounds(b.pad(0.3), { maxZoom: Math.max(this.map.getZoom(), this.data.kind === "image" ? 1 : 15), duration: 0.6 });
    } else if (l.getLatLng) {
      this.map.flyTo(l.getLatLng(), Math.max(this.map.getZoom(), this.data.kind === "image" ? 0 : 14), { duration: 0.6 });
    }
    if (popup) this.map.once("moveend", () => this.popup(fid));
  }

  async popup(fid, latlng) {
    const hit = this.find(fid);
    const l = this.layerById.get(fid);
    if (!hit || !l) return;
    const p = hit.feature.properties;
    latlng ??= l.getLatLng?.() ?? l.getBounds?.().getCenter();
    let html = `<div class="imaps-popup"><h3>${esc(p.name || t("Unnamed"))}</h3>`;
    if (p.description) {
      const raw = esc(p.description).replace(/\n/g, "<br>");
      const enriched = await host.enrich(raw);
      html += `<div class="imaps-desc">${enriched}</div>`;
    }
    const attrRows = attrsHTML(this.data, p);
    if (attrRows) html += `<div class="imaps-popup-attrs">${attrRows}</div>`;
    const st = featureStats(hit.feature, this.isGeo());
    const facts = [];
    if (st.length != null) facts.push(`<i class="fa-solid fa-ruler"></i> ${esc(this.fmtLength(st.length))}`);
    if (st.area != null && !p.radius) facts.push(`<i class="fa-solid fa-vector-square"></i> ${esc(this.fmtArea(st.area))}`);
    if (p.route?.duration) facts.push(`<i class="${ROUTE_PROFILES[p.route.profile]?.icon ?? "fa-solid fa-road"}"></i> ${esc(fmtDuration(p.route.duration))}`);
    if (facts.length) html += `<div class="imaps-facts">${facts.join(" &nbsp; ")}</div>`;
    const links = host.features.links ? featureLinks(p) : [];
    if (links.length) {
      html += `<div class="imaps-popup-links">${links.map(uuid => `<button type="button" class="imaps-open-link" data-uuid="${esc(uuid)}">
        <i class="${esc(linkIcon(uuid))}"></i> ${esc(host.linkName(uuid))}</button>`).join("")}</div>`;
    }
    html += `</div>`;
    const pop = L.popup({ maxWidth: 340, className: "imaps-popup-wrap" }).setLatLng(latlng).setContent(html).openOn(this.map);
    const el = pop.getElement();
    el?.querySelectorAll(".imaps-open-link").forEach(b => b.addEventListener("click", () => host.openLink(b.dataset.uuid)));
  }

  /* ---------- editing ---------- */

  _setupEditing() {
    const map = this.map;
    map.pm.setLang(host.lang() === "pl" ? "pl" : "en");
    map.pm.addControls({
      position: "topleft",
      drawMarker: true,
      drawCircleMarker: false,
      drawPolyline: true,
      drawRectangle: true,
      drawPolygon: true,
      drawCircle: true,
      drawText: false,
      editMode: true,
      dragMode: true,
      cutPolygon: false,
      removalMode: true,
      rotateMode: false
    });
    this.updateDrawStyle();
    map.on("pm:create", e => {
      const l = e.layer;
      if (this._pickingStart) {
        this._pickingStart = false;
        const b = l.getBounds();
        map.removeLayer(l);
        this.setStartArea([[b.getSouth(), b.getWest()], [b.getNorth(), b.getEast()]]);
        return;
      }
      const gj = l.toGeoJSON(8);
      gj.properties = {};
      if (e.shape === "Circle") gj.properties.radius = l.getRadius();
      map.removeLayer(l);
      this.addFeature(gj, { focusName: !this.continuous });
    });
    map.on("pm:cut", e => this._onCut(e));
    map.on("pm:remove", e => {
      const fid = e.layer?._imapsFid;
      if (fid) this.removeFeature(fid, { leaflet: false });
    });
    map.on("pm:drawstart pm:drawend", e => {
      if (e.type === "pm:drawend") this._pickingStart = false;
      this.onData?.();
    });

    // Right click: quick actions at the cursor
    map.on("contextmenu", ev => {
      if (this._mode) return this._mode.contextmenu?.(ev);
      const ll = ev.latlng;
      const layer = this.layerData(this.activeLayerId);
      const coords = this.data.kind === "image"
        ? `x ${Math.round(ll.lng)}, y ${Math.round(-ll.lat)}`
        : `${ll.lat.toFixed(5)}, ${ll.lng.toFixed(5)}`;
      const html = `<div class="imaps-ctx">
        <div class="muted">${esc(coords)}</div>
        <a data-ctx="marker"><i class="${DEFAULT_ICON}"></i> ${esc(t("AddMarkerHere"))}</a>
        <a data-ctx="circle"><i class="fa-regular fa-circle"></i> ${esc(t("AddCircleHere"))}</a>
        ${this.isGeo() ? `<a data-ctx="route"><i class="fa-solid fa-road"></i> ${esc(t("RouteFromHere"))}</a>` : ""}
        <a data-ctx="measure"><i class="fa-solid fa-ruler"></i> ${esc(t("MeasureFromHere"))}</a>
        <a data-ctx="center"><i class="fa-solid fa-crosshairs"></i> ${esc(t("CenterHere"))}</a>
        <div class="muted">${esc(t("Layer"))}: <b>${esc(layer?.name ?? "—")}</b></div>
      </div>`;
      const pop = L.popup({ closeButton: false, className: "imaps-ctx-wrap", offset: [0, 0] }).setLatLng(ll).setContent(html).openOn(map);
      pop.getElement()?.addEventListener("click", e2 => {
        const a = e2.target.closest("[data-ctx]");
        if (!a) return;
        map.closePopup(pop);
        if (a.dataset.ctx === "center") return map.panTo(ll);
        if (a.dataset.ctx === "route") return this.startRoute({ from: ll });
        if (a.dataset.ctx === "measure") {
          this.startMeasure();
          return this._mode?.click({ latlng: ll });
        }
        const radius = a.dataset.ctx === "circle"
          ? (this.data.kind === "image" ? 50 : Math.max(20, Math.round(40075016 * Math.cos(ll.lat * Math.PI / 180) / 2 ** (map.getZoom() + 8) * 40)))
          : null;
        this.addFeature({
          geometry: { type: "Point", coordinates: [ll.lng, ll.lat] },
          properties: radius ? { radius } : {}
        }, { focusName: true });
      });
    });
  }

  /** Start drawing a shape on the active layer (used by the panel quick-add buttons). */
  startDraw(shape) {
    if (!this.editable) return;
    if (shape === "Route") {
      if (this._mode?.name === "route") return this.stopMode();
      return this.startRoute();
    }
    this.stopMode();
    const pm = this.map.pm;
    if (pm.globalDrawModeEnabled?.() && pm.Draw.getActiveShape?.() === shape) {
      pm.disableDraw();
      return;
    }
    pm.disableGlobalEditMode?.();
    pm.disableGlobalDragMode?.();
    pm.disableGlobalRemovalMode?.();
    this.updateDrawStyle();
    pm.enableDraw(shape, { continueDrawing: !!this.continuous });
  }

  activeShape() {
    if (this._mode?.name === "route") return "Route";
    const pm = this.map?.pm;
    return pm?.globalDrawModeEnabled?.() ? pm.Draw.getActiveShape?.() : null;
  }

  updateDrawStyle() {
    if (!this.editable || !this.map) return;
    const color = this.layerData(this.activeLayerId)?.color ?? DEFAULT_COLORS[0];
    this.map.pm.setGlobalOptions({
      pathOptions: { color, fillColor: color, fillOpacity: 0.25, weight: 3 },
      templineStyle: { color },
      hintlineStyle: { color, dashArray: [5, 5] },
      markerStyle: { icon: pinIcon(DEFAULT_ICON, color) },
      continueDrawing: !!this.continuous
    });
  }

  async _onDrop(ev) {
    ev.preventDefault();
    const doc = await host.dropDoc(ev);
    if (!doc) return;
    // dropped onto an existing point / zone / line: link it there instead of adding a new point
    const target = this._featureAt(ev.clientX, ev.clientY);
    if (target) {
      const hit = this.find(target);
      const links = featureLinks(hit.feature.properties);
      if (!links.includes(doc.uuid)) links.push(doc.uuid);
      const changes = linkChanges(links);
      if (!hit.feature.properties.name) changes.name = doc.name;
      this.updateFeature(target, changes);
      this.select(target);
      notify("info", t("LinkAdded", { doc: doc.name, name: hit.feature.properties.name || t("Unnamed") }));
      return;
    }
    const ll = this.map.mouseEventToLatLng(ev);
    const icon = doc.documentName === "Actor" ? "fa-solid fa-user"
      : doc.documentName === "Scene" ? "fa-solid fa-map"
      : doc.documentName === "Item" ? "fa-solid fa-gem" : "fa-solid fa-book";
    this.addFeature({
      geometry: { type: "Point", coordinates: [ll.lng, ll.lat] },
      properties: { name: doc.name, links: [doc.uuid], icon }
    });
  }

  /** The object drawn at a screen point (topmost), or null. */
  _featureAt(x, y) {
    const els = document.elementsFromPoint(x, y);
    for (const el of els) {
      if (!this.map.getContainer().contains(el)) continue;
      for (const [fid, l] of this.layerById) {
        const own = [l._icon, l._path];
        l.eachLayer?.(sub => own.push(sub._icon, sub._path));
        if (own.includes(el)) return fid;
      }
    }
    return null;
  }

  /* ---------- controls ---------- */

  _addSearch() {
    const view = this;
    const Search = L.Control.extend({
      onAdd() {
        const div = L.DomUtil.create("div", "imaps-search leaflet-bar");
        div.innerHTML = `<input type="search" placeholder="${esc(t("SearchPlace"))}"><ul class="imaps-results"></ul>`;
        L.DomEvent.disableClickPropagation(div);
        L.DomEvent.disableScrollPropagation(div);
        const input = div.querySelector("input");
        const list = div.querySelector("ul");
        input.addEventListener("keydown", async ev => {
          ev.stopPropagation();
          if (ev.key !== "Enter") return;
          ev.preventDefault();
          const q = input.value.trim();
          list.innerHTML = "";
          if (!q) return;
          list.innerHTML = `<li class="muted">${esc(t("Searching"))}</li>`;
          try {
            const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&accept-language=${encodeURIComponent(host.lang())}&q=${encodeURIComponent(q)}`;
            const res = await fetch(url, { headers: { Accept: "application/json" } });
            const items = await res.json();
            list.innerHTML = items.length ? "" : `<li class="muted">${esc(t("NoResults"))}</li>`;
            for (const it of items) {
              const li = document.createElement("li");
              const label = document.createElement("span");
              label.textContent = it.display_name;
              li.append(label);
              li.addEventListener("click", () => {
                const [s, n, w, e] = it.boundingbox.map(Number);
                view.map.flyToBounds([[s, w], [n, e]], { maxZoom: 17, duration: 0.8 });
                list.innerHTML = "";
              });
              if (view.editable) {
                const add = document.createElement("a");
                add.className = "imaps-add-result";
                add.title = t("AddMarkerFromSearch");
                add.innerHTML = '<i class="fa-solid fa-map-pin"></i>';
                add.addEventListener("click", ev => {
                  ev.stopPropagation();
                  const lat = Number(it.lat);
                  const lng = Number(it.lon);
                  view.map.flyTo([lat, lng], Math.max(view.map.getZoom(), 14), { duration: 0.8 });
                  view.addFeature({
                    geometry: { type: "Point", coordinates: [lng, lat] },
                    properties: { name: it.name || it.display_name.split(",")[0], description: it.display_name }
                  }, { focusName: true });
                  list.innerHTML = "";
                });
                li.append(add);
              }
              list.append(li);
            }
          } catch (err) {
            console.error(err);
            list.innerHTML = `<li class="muted">${esc(t("SearchFailed"))}</li>`;
          }
        });
        return div;
      }
    });
    new Search({ position: "topright" }).addTo(this.map);
  }

  _addLayerToggle() {
    // Viewers may switch the base map for themselves, like on uMap
    if (this.data.kind === "geo") {
      const view = this;
      const BaseSwitch = L.Control.extend({
        onAdd() {
          const div = L.DomUtil.create("div", "imaps-base-switch leaflet-bar");
          const sel = view.data.base === "custom" ? "custom" : view.data.base;
          div.innerHTML = `<i class="fa-solid fa-map"></i><select title="${esc(t("BaseMap"))}">${baseOptionsHTML(sel, view.data.base === "custom")}</select>`;
          L.DomEvent.disableClickPropagation(div);
          L.DomEvent.disableScrollPropagation(div);
          div.querySelector("select").addEventListener("change", ev => {
            view.localBase = ev.target.value === "custom" ? null : ev.target.value;
            view._setBase();
          });
          return div;
        }
      });
      new BaseSwitch({ position: "bottomleft" }).addTo(this.map);
    }
    this._layerControl = L.control.layers(null, {}, { position: "topright", collapsed: true }).addTo(this.map);
    this.map.on("overlayadd overlayremove", e => {
      const id = e.layer?._imapsLayerId;
      const layer = id && this.layerData(id);
      if (!layer) return;
      const show = e.type === "overlayadd";
      this.hiddenLocal.delete(id);
      this.hiddenLocal.delete(`show:${id}`);
      if (layer.visible && !show) this.hiddenLocal.add(id);
      if (!layer.visible && show) this.hiddenLocal.add(`show:${id}`);
    });
    this._refreshLayerToggle();
  }

  _refreshLayerToggle() {
    const ctl = this._layerControl;
    if (!ctl) return;
    for (const entry of [...ctl._layers]) ctl.removeLayer(entry.layer);
    for (const layer of this.data.layers) {
      const g = this.groups.get(layer.id);
      if (!g) continue;
      g._imapsLayerId = layer.id;
      ctl.addOverlay(g, `<span class="imaps-swatch" style="background:${esc(layer.color)}"></span> ${esc(layer.name)}`);
    }
  }

  _addGMControls() {
    const view = this;
    const GM = L.Control.extend({
      onAdd() {
        const div = L.DomUtil.create("div", "imaps-gm leaflet-bar");
        div.innerHTML = `
          <a href="#" data-act="edit" title="${esc(t("EditMap"))}"><i class="fa-solid fa-pen-to-square"></i></a>
          <a href="#" data-act="sync" title="${esc(t("SyncView"))}"><i class="fa-solid fa-tower-broadcast"></i></a>
          <a href="#" data-act="home" title="${esc(t("SaveStartView"))}"><i class="fa-solid fa-house-flag"></i></a>`;
        L.DomEvent.disableClickPropagation(div);
        div.addEventListener("click", ev => {
          const a = ev.target.closest("a[data-act]");
          if (!a) return;
          ev.preventDefault();
          if (a.dataset.act === "edit") host.openEditor(view.mapId);
          else if (a.dataset.act === "sync") host.broadcastView(view);
          else if (a.dataset.act === "home") saveStartView(view);
        });
        return div;
      }
    });
    new GM({ position: "topleft" }).addTo(this.map);
  }
}

installLineTools(MapView, { t: (k, d) => t(k, d), esc, notify: (type, msg) => notify(type, msg), lang: () => host.lang(), randomID });

async function openLink(uuid) {
  const doc = await fromUuid(uuid);
  if (!doc) return ui.notifications.warn(t("LinkMissing"));
  if (!doc.testUserPermission?.(game.user, "LIMITED") && !isGM()) return ui.notifications.warn(t("LinkNoPermission"));
  if (doc.documentName === "JournalEntryPage") return doc.parent.sheet.render(true, { pageId: doc.id });
  if (doc.documentName === "Scene") return doc.view();
  return doc.sheet?.render(true);
}

/** Store the area currently visible in the view as the map's start area. */
async function saveStartView(view) {
  const b = view.map.getBounds();
  view.setStartArea([[b.getSouth(), b.getWest()], [b.getNorth(), b.getEast()]]);
  if (view.editable) return;
  const m = getMap(view.mapId);
  if (!m) return;
  m.startBounds = clone(view.data.startBounds);
  await saveMap(m);
}

function broadcastView(view) {
  const c = view.map.getCenter();
  game.socket.emit(SOCKET, {
    type: "view",
    mapId: view.mapId,
    sceneId: canvas.scene?.id ?? null,
    lat: c.lat,
    lng: c.lng,
    zoom: view.map.getZoom()
  });
  ui.notifications.info(t("ViewSent"));
}

function onSocket(msg) {
  if (msg?.type !== "view") return;
  for (const v of VIEWS) {
    if (v.mapId !== msg.mapId || !v.map) continue;
    if (v.overlay && msg.sceneId && canvas.scene?.id !== msg.sceneId) continue;
    v.map.flyTo([msg.lat, msg.lng], msg.zoom, { duration: 1 });
  }
}

/* -------------------------------------------- */
/*  Scene overlay (interactive map scene)       */
/* -------------------------------------------- */

const SceneOverlay = {
  view: null,
  el: null,
  mapId: null,

  update() {
    const id = canvas?.ready ? canvas.scene?.getFlag(MOD, "mapId") : null;
    const m = id ? getMap(id) : null;
    // A map linked to a scene is shown to everyone viewing that scene, shared or not
    // (hidden layers stay GM-only).
    if (!m) return this.destroy();
    if (this.view && this.mapId === id) return;
    this.destroy();
    this.el = document.createElement("div");
    this.el.id = "imaps-scene-layer";
    const board = document.getElementById("board");
    if (board) board.after(this.el);
    else document.body.append(this.el);
    this.mapId = id;
    this.view = new MapView(this.el, id, { overlay: true });
    document.body.classList.add("imaps-scene-active");
  },

  destroy() {
    this.view?.destroy();
    this.el?.remove();
    this.view = null;
    this.el = null;
    this.mapId = null;
    document.body.classList.remove("imaps-scene-active");
  }
};

async function createInteractiveScene(mapId) {
  const m = getMap(mapId);
  if (!m) return;
  const scene = await Scene.create({
    name: m.name,
    width: 4000,
    height: 3000,
    padding: 0,
    backgroundColor: "#202020",
    grid: { type: CONST.GRID_TYPES.GRIDLESS },
    tokenVision: false,
    navigation: true,
    flags: { [MOD]: { mapId } }
  });
  ui.notifications.info(t("SceneCreated", { name: scene.name }));
  return scene;
}

/* -------------------------------------------- */
/*  Snapshot: render the view into a scene      */
/* -------------------------------------------- */

function tileUrl(def, z, x, y) {
  const subs = def.subdomains ?? "abc";
  const s = subs[Math.abs(x + y) % subs.length];
  return def.url
    .replace("{s}", s)
    .replace("{z}", z)
    .replace("{x}", x)
    .replace("{y}", y)
    .replace("{r}", "");
}

function faGlyph(cls) {
  const i = document.createElement("i");
  i.className = cls;
  i.style.position = "absolute";
  i.style.visibility = "hidden";
  document.body.append(i);
  const st = getComputedStyle(i, "::before");
  const glyph = { content: st.content.replace(/^["']|["']$/g, ""), family: st.fontFamily, weight: st.fontWeight };
  i.remove();
  return glyph;
}

function rings(latlngs) {
  if (!Array.isArray(latlngs) || !latlngs.length) return [];
  if (latlngs[0] instanceof L.LatLng) return [latlngs];
  return latlngs.flatMap(rings);
}

function drawLabel(ctx, text, x, y, scale) {
  ctx.font = `bold ${Math.round(13 * scale)}px Signika, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  ctx.lineWidth = 4 * scale;
  ctx.strokeStyle = "rgba(255,255,255,0.95)";
  ctx.strokeText(text, x, y);
  ctx.fillStyle = "#111";
  ctx.fillText(text, x, y);
}

function drawPin(ctx, x, y, color, icon, scale) {
  const r = 14 * scale;
  const cy = y - r * Math.SQRT2;
  ctx.save();
  ctx.translate(x, cy);
  ctx.rotate(-Math.PI / 4);
  ctx.beginPath();
  // rounded square with sharp bottom-left corner (same shape as the CSS pin)
  ctx.moveTo(-r, 0);
  ctx.arc(0, 0, r, Math.PI, Math.PI * 1.5);
  ctx.arc(0, 0, r, Math.PI * 1.5, 0);
  ctx.arc(0, 0, r, 0, Math.PI * 0.5);
  ctx.lineTo(-r, r);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 2 * scale;
  ctx.strokeStyle = "#fff";
  ctx.stroke();
  ctx.restore();
  const g = faGlyph(icon || DEFAULT_ICON);
  if (g.content && g.content !== "none") {
    ctx.font = `${g.weight} ${Math.round(13 * scale)}px ${g.family}`;
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(g.content, x, cy);
  }
}

async function rasterize(view, z, { features = true, bounds = null } = {}) {
  const map = view.map;
  const d = view.data;
  const b = bounds ?? map.getBounds();
  const nw = map.project(b.getNorthWest(), z).round();
  const se = map.project(b.getSouthEast(), z).round();
  const W = se.x - nw.x;
  const H = se.y - nw.y;
  if (W > 16384 || H > 16384 || W * H > 120e6) throw new Error(t("SnapshotTooBig"));

  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext("2d");
  ctx.fillStyle = d.kind === "image" ? "#202020" : "#dddddd";
  ctx.fillRect(0, 0, W, H);

  if (d.kind === "image") {
    if (d.image) {
      const img = await loadImage(d.image);
      const ib = imageBounds(d);
      const p1 = map.project(ib.getNorthWest(), z);
      const p2 = map.project(ib.getSouthEast(), z);
      ctx.drawImage(img, p1.x - nw.x, p1.y - nw.y, p2.x - p1.x, p2.y - p1.y);
    }
  } else {
    const n = 2 ** z;
    const ts = 256;
    const x0 = Math.floor(nw.x / ts);
    const x1 = Math.floor((se.x - 1) / ts);
    const y0 = Math.max(0, Math.floor(nw.y / ts));
    const y1 = Math.min(n - 1, Math.floor((se.y - 1) / ts));
    const cells = [];
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) cells.push([x, y]);
    const defs = [view.localBase ? BASES[view.localBase] : baseDef(d), ...(d.overlays ?? []).map(k => OVERLAYS[k]).filter(Boolean)];
    if (cells.length * defs.length > 1500) throw new Error(t("SnapshotTooManyTiles", { n: cells.length * defs.length }));
    let failed = 0;
    for (const def of defs) {
      // overlays may stop at a lower zoom: skip them above their native zoom
      if (def !== defs[0] && z > (def.maxZoom ?? 19)) continue;
      const jobs = [...cells];
      const images = new Map();
      const worker = async () => {
        while (jobs.length) {
          const [x, y] = jobs.shift();
          const wx = ((x % n) + n) % n;
          try {
            images.set(`${x},${y}`, await loadImage(tileUrl(def, z, wx, y), true));
          } catch {
            failed++;
          }
        }
      };
      await Promise.all(Array.from({ length: 6 }, worker));
      ctx.globalAlpha = def.opacity ?? 1;
      for (const [x, y] of cells) {
        const img = images.get(`${x},${y}`);
        if (img) ctx.drawImage(img, x * ts - nw.x, y * ts - nw.y, ts, ts);
      }
      ctx.globalAlpha = 1;
    }
    if (failed) ui.notifications.warn(t("SnapshotTilesFailed", { n: failed }));
  }

  if (features) {
    const scale = Math.min(4, Math.max(1, 2 ** (z - map.getZoom())));
    const proj = ll => map.project(ll, z).subtract(nw);
    const labels = [];
    const drawLayer = (l, f) => {
      if (l instanceof L.Marker) {
        const p = proj(l.getLatLng());
        const color = f.properties.color || view.find(f.id)?.layer.color;
        drawPin(ctx, p.x, p.y, color, f.properties.icon, scale);
        if (f.properties.name && f.properties.showLabel) labels.push([f.properties.name, p.x, p.y - 32 * scale]);
        return;
      }
      if (l instanceof L.Circle) {
        const c = proj(l.getLatLng());
        const r = (l._radius ?? 10) * 2 ** (z - map.getZoom());
        ctx.beginPath();
        ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
        styleAndPaint(l.options, true);
        if (f.properties.name && f.properties.showLabel) labels.push([f.properties.name, c.x, c.y]);
        return;
      }
      if (l instanceof L.Polyline) {
        const closed = l instanceof L.Polygon;
        ctx.beginPath();
        for (const ring of rings(l.getLatLngs())) {
          ring.forEach((ll, i) => {
            const p = proj(ll);
            if (i) ctx.lineTo(p.x, p.y);
            else ctx.moveTo(p.x, p.y);
          });
          if (closed) ctx.closePath();
        }
        styleAndPaint(l.options, closed);
        if (f.properties.name && f.properties.showLabel) {
          const c = proj(l.getBounds().getCenter());
          labels.push([f.properties.name, c.x, c.y]);
        }
        return;
      }
      l.eachLayer?.(sub => drawLayer(sub, f));
    };
    const styleAndPaint = (o, fill) => {
      if (fill && o.fill !== false) {
        ctx.globalAlpha = o.fillOpacity ?? 0.25;
        ctx.fillStyle = o.fillColor || o.color;
        ctx.fill("evenodd");
      }
      ctx.globalAlpha = o.opacity ?? 1;
      ctx.lineWidth = (o.weight ?? 3) * scale;
      ctx.strokeStyle = o.color;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.setLineDash(o.dashArray ? String(o.dashArray).split(/[ ,]+/).map(n => Number(n) * scale) : []);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    };
    for (const layer of d.layers) {
      if (layer.hidden || !view.groups.get(layer.id) || !map.hasLayer(view.groups.get(layer.id))) continue;
      for (const f of layer.features) {
        const l = view.layerById.get(f.id);
        if (l) drawLayer(l, f);
      }
    }
    for (const [text, x, y] of labels) drawLabel(ctx, text, x, y, scale);
  }

  // attribution
  const attrParts = d.kind === "image" ? [] : [
    (view.localBase ? BASES[view.localBase] : baseDef(d)).attribution,
    ...(d.overlays ?? []).map(k => OVERLAYS[k]?.attribution)
  ];
  const attr = attrParts.filter(Boolean).join(" | ").replace(/<[^>]+>/g, "").replace(/&copy;/g, "©").replace(/&amp;/g, "&");
  if (attr) {
    ctx.font = "12px sans-serif";
    const w = ctx.measureText(attr).width + 10;
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.fillRect(W - w, H - 18, w, 18);
    ctx.fillStyle = "#333";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(attr, W - 5, H - 9);
  }
  return { canvas: cv, W, H, nw, z };
}

/** Scenes made from a map: live ones (show the map itself) and snapshot ones (a picture of it). */
function scenesOfMap(mapId) {
  if (STANDALONE || typeof game === "undefined" || !game.scenes) return [];
  return game.scenes.contents
    .filter(s => s.getFlag(MOD, "mapId") === mapId || s.getFlag(MOD, "snapshotOf") === mapId)
    .map(s => ({ scene: s, live: s.getFlag(MOD, "mapId") === mapId }));
}

/** Ask for snapshot settings. With `scene`, the dialog updates that scene instead of creating one. */
async function snapshotDialog(view, scene = null) {
  const map = view.map;
  const image = view.data.kind === "image";
  const cur = map.getZoom();
  const choices = [];
  if (image) for (let z = -2; z <= 2; z++) choices.push(z);
  else {
    const maxNative = (view.localBase ? BASES[view.localBase] : baseDef(view.data)).maxZoom ?? 19;
    for (let z = Math.max(1, Math.floor(cur)); z <= Math.min(maxNative, Math.floor(cur) + 3); z++) choices.push(z);
  }
  const b = map.getBounds();
  const sizeOf = z => {
    const p1 = map.project(b.getNorthWest(), z);
    const p2 = map.project(b.getSouthEast(), z);
    return `${Math.round(p2.x - p1.x)} × ${Math.round(p2.y - p1.y)} px`;
  };
  const defZ = image ? 0 : Math.min(choices.at(-1), Math.floor(cur) + 1);
  const options = choices.map(z => `<option value="${z}" ${z === defZ ? "selected" : ""}>${z} — ${sizeOf(z)}</option>`).join("");
  const content = `
    <p class="hint">${esc(scene ? t("SnapshotUpdateHint") : t("SnapshotHint"))}</p>
    ${scene ? "" : `<div class="form-group"><label>${esc(t("SceneName"))}</label>
      <input type="text" name="name" value="${esc(view.data.name)}"></div>`}
    <div class="form-group"><label>${esc(t("SnapshotZoom"))}</label>
      <select name="zoom">${options}</select></div>
    <div class="form-group"><label>${esc(t("SnapshotFeatures"))}</label>
      <input type="checkbox" name="features" checked></div>
    <div class="form-group"><label>${esc(t("SnapshotNotes"))}</label>
      <input type="checkbox" name="notes" checked></div>`;
  const res = await Dialog2().prompt({
    window: { title: scene ? t("SceneUpdateTitle", { name: scene.name }) : t("SnapshotTitle"), icon: "fa-solid fa-camera" },
    content,
    ok: {
      label: scene ? t("SceneUpdate") : t("SnapshotCreate"),
      callback: (_ev, button) => ({
        name: button.form.elements.name?.value.trim() || scene?.name || view.data.name,
        zoom: Number(button.form.elements.zoom.value),
        features: button.form.elements.features.checked,
        notes: button.form.elements.notes.checked
      })
    },
    rejectClose: false
  });
  if (!res) return null;
  res.bounds = [[b.getSouth(), b.getWest()], [b.getNorth(), b.getEast()]];
  return res;
}

async function snapshotToScene(view) {
  const res = await snapshotDialog(view);
  if (res) await renderSnapshot(view, res);
}

/**
 * Bring a scene made from this map up to date, keeping the scene itself (tokens, walls, lights…).
 * Snapshot scenes remember the area and zoom they were made with and are rendered again.
 */
async function updateMapScene(view, sceneId) {
  const scene = game.scenes.get(sceneId);
  if (!scene) return;
  if (scene.getFlag(MOD, "mapId")) {
    // live scenes always show the current map; just keep the name in step
    if (scene.name !== view.data.name) await scene.update({ name: view.data.name });
    return ui.notifications.info(t("SceneLiveUpToDate", { name: scene.name }));
  }
  const stored = scene.getFlag(MOD, "snapshot");
  let res;
  if (stored?.bounds) {
    const ok = await Dialog2().confirm({
      window: { title: t("SceneUpdateTitle", { name: scene.name }), icon: "fa-solid fa-rotate" },
      content: `<p>${esc(t("SceneUpdateConfirm"))}</p>`,
      rejectClose: false
    });
    if (!ok) return;
    res = { ...stored, name: scene.name };
  } else {
    res = await snapshotDialog(view, scene);
    if (!res) return;
  }
  await renderSnapshot(view, res, scene);
}

async function renderSnapshot(view, res, scene = null) {
  const updating = !!scene;
  const progress = ui.notifications.info(t("SnapshotWorking"), { permanent: true });
  try {
    const bounds = L.latLngBounds(res.bounds);
    const { canvas: cv, W, H, nw, z } = await rasterize(view, res.zoom, { features: res.features, bounds });
    let blob;
    try {
      blob = await new Promise((resolve, reject) => cv.toBlob(b => (b ? resolve(b) : reject(new Error("blob"))), "image/webp", 0.9));
    } catch (err) {
      throw new Error(t("SnapshotCors"));
    }
    const dir = `worlds/${game.world.id}/interactive-maps`;
    const Picker = FP();
    try {
      await Picker.browse("data", dir);
    } catch {
      await Picker.createDirectory("data", dir).catch(() => null);
    }
    const slug = res.name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ł/g, "l")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "map";
    const file = new File([blob], `${slug}-${Date.now()}.webp`, { type: "image/webp" });
    const up = await Picker.upload("data", dir, file, {}, { notify: false });
    const path = up?.path;
    if (!path) throw new Error(t("UploadFailed"));

    const snapshot = { bounds: res.bounds, zoom: res.zoom, features: res.features, notes: res.notes };
    if (updating) {
      const changes = { "background.src": path, [`flags.${MOD}.snapshot`]: snapshot };
      if (scene.width !== W || scene.height !== H) Object.assign(changes, { width: W, height: H });
      await scene.update(changes);
    } else {
      scene = await Scene.create({
        name: res.name,
        width: W,
        height: H,
        padding: 0,
        background: { src: path },
        grid: { type: CONST.GRID_TYPES.GRIDLESS },
        tokenVision: false,
        navigation: true,
        flags: { [MOD]: { snapshotOf: view.mapId, snapshot } }
      });
    }

    const notes = [];
    if (res.notes) {
      for (const layer of view.data.layers) {
        if (layer.hidden) continue;
        for (const f of layer.features) {
          if (featureKind(f) !== "marker") continue;
          let doc = null;
          let entry = null;
          for (const uuid of featureLinks(f.properties)) {
            doc = await fromUuid(uuid).catch(() => null);
            entry = doc?.documentName === "JournalEntryPage" ? doc.parent : doc?.documentName === "JournalEntry" ? doc : null;
            if (entry) break;
          }
          if (!entry) continue;
          const p = view.map.project(L.latLng(f.geometry.coordinates[1], f.geometry.coordinates[0]), z).subtract(nw);
          if (p.x < 0 || p.y < 0 || p.x > W || p.y > H) continue;
          notes.push({
            entryId: entry.id,
            pageId: doc.documentName === "JournalEntryPage" ? doc.id : null,
            x: Math.round(p.x),
            y: Math.round(p.y - 20),
            text: f.properties.name || entry.name,
            flags: { [MOD]: { fid: f.id } }
          });
        }
      }
    }
    if (updating) {
      // replace the notes made from the map earlier (older ones had no flag: match them by entry and text)
      const old = scene.notes.filter(n => n.getFlag(MOD, "fid")
        || notes.some(m => m.entryId === n.entryId && m.text === n.text));
      if (old.length) await scene.deleteEmbeddedDocuments("Note", old.map(n => n.id));
    }
    if (notes.length) await scene.createEmbeddedDocuments("Note", notes);
    ui.notifications.info(t(updating ? "SceneUpdated" : "SceneCreated", { name: scene.name }));
  } catch (err) {
    console.error(err);
    ui.notifications.error(err.message);
  } finally {
    progress?.remove?.();
    if (progress && ui.notifications.remove) ui.notifications.remove(progress);
  }
}

/* -------------------------------------------- */
/*  Map window (editor / viewer)                */
/* -------------------------------------------- */

/** The map editor: Leaflet map + side panel with the Layers / Object / Map tabs. Used in Foundry and in editor.html. */
export class MapEditor {
    constructor(root, mapId, { onTitle = null } = {}) {
      this.root = root;
      this.mapId = mapId;
      this.onTitle = onTitle;
      this.tab = "layers";
      this.view = null;
      this.element = root;
      const gm = isGM();
      root.innerHTML = `
        <div class="imaps-layout">
          <div class="imaps-map"></div>
          <aside class="imaps-panel">
            <nav class="imaps-tabs">
              <a data-tab="layers"><i class="fa-solid fa-layer-group"></i> ${esc(t("TabLayers"))}</a>
              ${gm ? `<a data-tab="feature"><i class="fa-solid fa-draw-polygon"></i> ${esc(t("TabFeature"))}</a>
              <a data-tab="attrs"><i class="fa-solid fa-tags"></i> ${esc(t("TabAttrs"))}</a>
              <a data-tab="settings"><i class="fa-solid fa-sliders"></i> ${esc(t("TabMap"))}</a>` : ""}
            </nav>
            <section class="imaps-pane" data-pane="layers"></section>
            ${gm ? `<section class="imaps-pane" data-pane="feature"></section>
            <section class="imaps-pane" data-pane="attrs"></section>
            <section class="imaps-pane" data-pane="settings"></section>` : ""}
          </aside>
        </div>`;
      const panel = root.querySelector(".imaps-panel");
      panel.querySelector(".imaps-tabs").addEventListener("click", ev => {
        const a = ev.target.closest("a[data-tab]");
        if (a) this.showTab(a.dataset.tab);
      });
      panel.addEventListener("click", ev => this._onClick(ev));
      panel.addEventListener("change", ev => this._onChange(ev));
      panel.addEventListener("input", ev => this._onInput(ev));
      panel.addEventListener("keydown", ev => {
        if (ev.key !== "Enter" || ev.target.tagName !== "INPUT") return;
        ev.preventDefault();
        if (ev.target.dataset.field === "new-layer") panel.querySelector('[data-act="layer-add"]')?.click();
        else if (ev.target.matches("[data-attr-new]")) panel.querySelector('[data-act="attr-add"]')?.click();
        else if (ev.target.dataset.attrField === "new-opt") ev.target.closest(".imaps-attr-addopt")?.querySelector('[data-act="attr-opt-add"]')?.click();
        else ev.target.blur();
      });
      // elevation chart: show the hovered point on the map
      panel.addEventListener("mousemove", ev => {
        const svg = ev.target.closest(".imaps-elev svg");
        if (!svg || !this.view?.selected) return;
        const r = svg.getBoundingClientRect();
        const ratio = Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width));
        const pt = this.view.showElevationPoint(this.view.selected, ratio);
        const cur = svg.querySelector(".cursor");
        cur?.setAttribute("x1", ratio * 300);
        cur?.setAttribute("x2", ratio * 300);
        const read = svg.closest(".imaps-elev").querySelector(".imaps-elev-read");
        if (read && pt) read.textContent = `${fmtLength(pt.d, true)} · ${Math.round(pt.e)} m`;
      });
      panel.addEventListener("mouseout", ev => {
        if (ev.target.closest?.(".imaps-elev svg") && !ev.relatedTarget?.closest?.(".imaps-elev svg")) this.view?.showElevationPoint(null, null);
      });
      panel.addEventListener("dragover", ev => ev.preventDefault());
      panel.addEventListener("drop", ev => this._onPanelDrop(ev));

      this.view = new MapView(root.querySelector(".imaps-map"), mapId, {
        editable: isGM(),
        onSelect: fid => {
          if (fid && this.tab !== "feature" && (this.view.focusName || !this.view.continuous)) this.showTab("feature");
          else this.renderPanel();
          if (fid && this.view.focusName) {
            this.view.focusName = false;
            const input = root.querySelector('.imaps-pane[data-pane="feature"] input[data-prop="name"]');
            input?.focus();
            input?.select();
          }
        },
        onData: () => this.renderPanel(),
        onGone: () => this.onGone?.()
      });
      this.showTab("layers");
    }

    destroy() {
      this.view?.destroy();
      this.view = null;
      this.root.innerHTML = "";
    }

    close() {
      this.onClose?.();
    }

    get data() {
      return this.view?.data;
    }

    showTab(tab) {
      this.tab = tab;
      for (const a of this.root.querySelectorAll(".imaps-tabs a")) a.classList.toggle("active", a.dataset.tab === tab);
      for (const s of this.root.querySelectorAll(".imaps-pane")) s.classList.toggle("active", s.dataset.pane === tab);
      this.view?.showStartArea(tab === "settings");
      this.renderPanel();
    }

    renderPanel() {
      if (!this.view) return;
      this.onTitle?.(this.data.name);
      const pane = this.root.querySelector(`.imaps-pane[data-pane="${this.tab}"]`);
      if (!pane) return;
      const focused = document.activeElement;
      if (focused && pane.contains(focused) && focused.matches("input[type=text], textarea, input[type=number]")) return;
      if (this.tab === "layers") pane.innerHTML = this._layersHTML();
      else if (this.tab === "feature") pane.innerHTML = this._featureHTML();
      else if (this.tab === "attrs") pane.innerHTML = this._attrsHTML();
      else pane.innerHTML = this._settingsHTML();
    }

    /* ---------- panes ---------- */

    _layersHTML() {
      const v = this.view;
      const gm = isGM();
      this._folded ??= foldedLayers(v.mapId);
      const rows = this.data.layers.filter(l => gm || !l.hidden).map((l, i, arr) => {
        const shown = v.isLayerShown(l);
        const folded = this._folded.has(l.id);
        const fold = `<a data-act="layer-fold" class="imaps-fold" title="${esc(t(folded ? "Unfold" : "Fold"))}"><i class="fa-solid ${folded ? "fa-caret-right" : "fa-caret-down"}"></i></a>`;
        const feats = l.features.filter(f => featureSeen(f.properties)).map(f => `
          <li class="imaps-feat ${f.id === v.selected ? "selected" : ""}" data-feature="${f.id}">
            <i class="${esc(featureIcon(f))}" style="color:${esc(f.properties.color || l.color)}"></i>
            <span>${esc(f.properties.name || t("Unnamed"))}</span>
          </li>`).join("");
        if (!gm) {
          return `<li class="imaps-layer" data-layer="${l.id}">
            <div class="imaps-layer-head">
              ${fold}
              <a data-act="toggle-local" title="${esc(t("ToggleLayer"))}"><i class="fa-solid ${shown ? "fa-eye" : "fa-eye-slash"}"></i></a>
              <span class="imaps-swatch" style="background:${esc(l.color)}"></span>
              <span class="imaps-layer-name">${esc(l.name)}</span>
              <span class="imaps-count">${l.features.length}</span>
            </div>
            ${folded ? "" : `<ul class="imaps-feats">${feats}</ul>`}
          </li>`;
        }
        const active = l.id === v.activeLayerId;
        const shape = v.activeShape();
        const tools = active ? `
          <div class="imaps-quick-add">
            <span class="imaps-quick-label">${esc(t("AddHere"))}</span>
            ${DRAW_TOOLS.filter(tool => !tool.geo || v.isGeo()).map(tool => `<a data-act="draw" data-shape="${tool.shape}" class="${shape === tool.shape ? "drawing" : ""}" title="${esc(t(tool.key))}"><i class="${tool.icon}"></i><span>${esc(t(tool.key))}</span></a>`).join("")}
            <label class="imaps-continuous" title="${esc(t("ContinuousHint"))}"><input type="checkbox" data-field="continuous" ${v.continuous ? "checked" : ""}> ${esc(t("Continuous"))}</label>
          </div>` : "";
        return `<li class="imaps-layer ${active ? "active" : ""}" data-layer="${l.id}">
          <div class="imaps-layer-head" data-act="activate" title="${esc(t("ActiveLayer"))}">
            ${fold}
            <input type="radio" name="imaps-active" ${active ? "checked" : ""} title="${esc(t("ActiveLayer"))}">
            <a data-act="toggle-visible" title="${esc(t("ToggleLayer"))}"><i class="fa-solid ${l.visible ? "fa-eye" : "fa-eye-slash"}"></i></a>
            <input type="color" data-field="layer-color" value="${esc(l.color)}" title="${esc(t("Color"))}">
            <input type="text" data-field="layer-name" value="${esc(l.name)}">
            <a data-act="toggle-hidden" class="${l.hidden ? "warn" : ""}" title="${esc(l.hidden ? t("HiddenFromPlayers") : t("VisibleToPlayers"))}"><i class="fa-solid ${l.hidden ? "fa-user-secret" : "fa-users"}"></i></a>
            <a data-act="layer-up" class="${i === 0 ? "disabled" : ""}" title="${esc(t("MoveUp"))}"><i class="fa-solid fa-arrow-up"></i></a>
            <a data-act="layer-delete" title="${esc(t("DeleteLayer"))}"><i class="fa-solid fa-trash"></i></a>
          </div>
          ${tools}
          ${folded ? "" : `<ul class="imaps-feats">${feats || `<li class="muted">${esc(t("EmptyLayer"))}</li>`}</ul>`}
        </li>`;
      }).join("");
      return `
        ${gm ? `<div class="imaps-help">${esc(t("DrawHelp"))}</div>` : ""}
        <ol class="imaps-layers">${rows}</ol>
        ${gm ? `<div class="imaps-add-layer">
          <input type="text" data-field="new-layer" placeholder="${esc(t("NewLayerPlaceholder"))}">
          <button type="button" data-act="layer-add"><i class="fa-solid fa-plus"></i> ${esc(t("AddLayer"))}</button>
        </div>` : ""}`;
    }

    _featureHTML() {
      const v = this.view;
      const hit = v.selected ? v.find(v.selected) : null;
      if (!hit) return `<p class="imaps-help">${esc(t("NoSelection"))}</p>`;
      const f = hit.feature;
      const p = f.properties;
      const kind = featureKind(f);
      const color = p.color || hit.layer.color;
      const layerOpts = this.data.layers.map(l => `<option value="${l.id}" ${l.id === hit.layer.id ? "selected" : ""}>${esc(l.name)}</option>`).join("");
      const icons = kind === "marker" ? `
        <div class="form-group stacked"><label>${esc(t("Icon"))}</label>
          <div class="imaps-icons">${MARKER_ICONS.map(ic => `<a data-act="icon" data-icon="${ic}" class="${(p.icon || DEFAULT_ICON) === ic ? "active" : ""}"><i class="${ic}"></i></a>`).join("")}</div>
        </div>` : "";
      const pathOpts = kind !== "marker" ? `
        <div class="form-group"><label>${esc(t("Weight"))}</label>
          <input type="range" min="1" max="12" step="1" data-prop="weight" value="${esc(p.weight ?? 3)}"></div>
        ${kind !== "line" ? `<div class="form-group"><label>${esc(t("FillOpacity"))}</label>
          <input type="range" min="0" max="1" step="0.05" data-prop="fillOpacity" value="${esc(p.fillOpacity ?? 0.25)}"></div>` : ""}
        <div class="form-group"><label>${esc(t("Opacity"))}</label>
          <input type="range" min="0.1" max="1" step="0.05" data-prop="opacity" value="${esc(p.opacity ?? 1)}"></div>
        <div class="form-group"><label>${esc(t("LineStyle"))}</label>
          <select data-prop="dash">${["", "dash", "dot", "dashdot", "long"].map(k => `<option value="${k}" ${dashKey(p) === k ? "selected" : ""}>${esc(t(`Dash.${k || "solid"}`))}</option>`).join("")}</select></div>
        ${kind === "circle" ? `<div class="form-group"><label>${esc(this.data.kind === "image" ? t("RadiusPx") : t("RadiusM"))}</label>
          <input type="number" min="1" step="1" data-prop="radius" value="${Math.round(p.radius)}"></div>` : ""}` : "";
      const links = featureLinks(p);
      const journals = host.journalList?.() ?? [];
      const linkRows = links.map(uuid => `<li data-uuid="${esc(uuid)}">
          <a data-act="link-open"><i class="${esc(linkIcon(uuid))}"></i> ${esc(host.linkName(uuid))}</a>
          <a data-act="link-clear" title="${esc(t("Remove"))}"><i class="fa-solid fa-xmark"></i></a></li>`).join("");
      const journalOpts = journals.filter(j => !links.includes(j.uuid))
        .map(j => `<option value="${esc(j.uuid)}">${esc(j.folder ? `${j.folder} / ${j.name}` : j.name)}</option>`).join("");
      return `
        <div class="imaps-feature" data-feature="${f.id}">
          <h3><i class="${esc(featureIcon(f))}" style="color:${esc(color)}"></i> ${esc(t(`Kind.${kind}`))}</h3>
          <div class="form-group stacked"><label>${esc(t("Name"))}</label>
            <input type="text" data-prop="name" value="${esc(p.name ?? "")}"></div>
          <div class="form-group stacked"><label>${esc(t("Description"))}</label>
            <textarea data-prop="description" rows="5" placeholder="${esc(t("DescriptionHint"))}">${esc(p.description ?? "")}</textarea></div>
          <div class="form-group stacked"><label>${esc(t("HoverText"))}</label>
            <textarea data-prop="hint" rows="2" maxlength="300" placeholder="${esc(t("HoverTextHint"))}">${esc(p.hint ?? "")}</textarea></div>
          ${this._featureAttrsHTML(hit)}
          ${this._featureSeenHTML(hit)}
          <div class="form-group"><label>${esc(t("Color"))}</label>
            <input type="color" data-prop="color" value="${esc(color)}">
            <a data-act="color-reset" title="${esc(t("UseLayerColor"))}"><i class="fa-solid fa-rotate-left"></i></a></div>
          ${this._measureHTML(hit)}
          ${this._routeHTML(hit)}
          ${this._toolsHTML(hit)}
          ${icons}
          ${pathOpts}
          <div class="form-group"><label>${esc(t("ShowLabel"))}</label>
            <input type="checkbox" data-prop="showLabel" ${p.showLabel ? "checked" : ""}></div>
          ${host.features.links ? `<div class="form-group stacked"><label>${esc(t("Links"))}</label>
            <div class="imaps-link-drop" title="${esc(t("LinkHint"))}">
              ${links.length ? `<ul class="imaps-links">${linkRows}</ul>` : ""}
              <span class="muted">${esc(t("LinkHint"))}</span>
            </div>
            ${journalOpts ? `<select data-act="link-add"><option value="">${esc(t("LinkJournal"))}</option>${journalOpts}</select>` : ""}
            </div>` : ""}
          <div class="form-group"><label>${esc(t("Layer"))}</label>
            <select data-act="move-layer">${layerOpts}</select></div>
          <div class="imaps-buttons">
            <button type="button" data-act="feature-zoom"><i class="fa-solid fa-magnifying-glass-location"></i> ${esc(t("ZoomTo"))}</button>
            <button type="button" data-act="feature-edit"><i class="fa-solid fa-pen"></i> ${esc(t("EditShape"))}</button>
            <button type="button" data-act="feature-duplicate"><i class="fa-solid fa-copy"></i> ${esc(t("Duplicate"))}</button>
            <button type="button" data-act="feature-delete" class="danger"><i class="fa-solid fa-trash"></i> ${esc(t("Delete"))}</button>
          </div>
        </div>`;
    }

    /** Scenes already made from this map, each with buttons to view it and bring it up to date. */
    _scenesHTML() {
      const list = scenesOfMap(this.mapId);
      if (!list.length) return "";
      return `<ul class="imaps-scene-list">${list.map(({ scene, live }) => `<li data-scene="${scene.id}">
          <i class="${live ? "fa-solid fa-map" : "fa-solid fa-camera"}" title="${esc(live ? t("SceneKindLive") : t("SceneKindSnapshot"))}"></i>
          <span class="imaps-scene-name">${esc(scene.name)}${scene.active ? ` <i class="fa-solid fa-bullseye" title="${esc(t("SceneActive"))}"></i>` : ""}</span>
          <a data-act="scene-view" title="${esc(t("SceneView"))}"><i class="fa-solid fa-eye"></i></a>
          <a data-act="scene-update" title="${esc(live ? t("SceneLiveHint") : t("SceneUpdateHint"))}"><i class="fa-solid fa-rotate"></i> ${esc(t("SceneUpdate"))}</a>
        </li>`).join("")}</ul>`;
    }

    /** Length / area / coordinates, plus the elevation profile for lines on geo maps. */
    _measureHTML(hit) {
      const v = this.view;
      const f = hit.feature;
      const st = featureStats(f, v.isGeo());
      const rows = [];
      if (f.geometry.type === "Point" && !f.properties.radius) {
        const [lng, lat] = f.geometry.coordinates;
        rows.push([t("Coordinates"), v.isGeo() ? `${lat.toFixed(5)}, ${lng.toFixed(5)}` : `x ${Math.round(lng)}, y ${Math.round(-lat)}`]);
      }
      if (st.length != null) rows.push([t("Length"), v.fmtLength(st.length)]);
      if (st.radius != null) rows.push([t("Radius"), v.fmtLength(st.radius)]);
      if (st.area != null) rows.push([t("Area"), v.fmtArea(st.area)]);
      if (st.perimeter != null) rows.push([t("Perimeter"), v.fmtLength(st.perimeter)]);
      if (st.vertices != null) rows.push([t("Vertices"), String(st.vertices)]);
      if (st.holes) rows.push([t("Holes"), String(st.holes)]);
      let elev = "";
      if (featureKind(f) === "line" && v.isGeo()) {
        const e = v.elevation(f.id);
        elev = e?.prof ? elevationHTML(e.prof)
          : `<button type="button" data-act="elevation" ${e?.loading ? "disabled" : ""}><i class="fa-solid ${e?.loading ? "fa-spinner fa-spin" : "fa-chart-area"}"></i> ${esc(t("ElevationProfile"))}</button>`;
      }
      if (!rows.length && !elev) return "";
      return `<div class="imaps-measure-box">
        <dl>${rows.map(([k, val]) => `<dt>${esc(k)}</dt><dd>${esc(val)}</dd>`).join("")}</dl>
        ${elev}
      </div>`;
    }

    _routeHTML(hit) {
      const v = this.view;
      const f = hit.feature;
      if (!v.isGeo() || f.geometry.type !== "LineString") return "";
      const r = f.properties.route;
      const editing = v.modeName() === "route";
      const busy = v._routing ? `<i class="fa-solid fa-spinner fa-spin"></i>` : "";
      if (!r) {
        return `<div class="imaps-route-box">
          <button type="button" data-act="route-snap" ${v._routing ? "disabled" : ""} title="${esc(t("SnapToRoadsHint"))}"><i class="fa-solid fa-road"></i> ${esc(t("SnapToRoads"))} ${busy}</button>
        </div>`;
      }
      const profiles = Object.keys(ROUTE_PROFILES).map(k => `<option value="${k}" ${r.profile === k ? "selected" : ""}>${esc(t(`Profile.${k}`))}</option>`).join("");
      return `<div class="imaps-route-box">
        <div class="imaps-route-head"><i class="fa-solid fa-road"></i> <b>${esc(t("RouteAlongRoads"))}</b> ${busy}</div>
        <div class="form-group"><label>${esc(t("RouteProfile"))}</label>
          <select data-act="route-profile">${profiles}</select></div>
        <p class="hint">${esc(t("RoutePoints", { n: r.waypoints?.length ?? 0 }))}${r.distance != null ? ` · ${esc(fmtLength(r.distance, true))} · ${esc(fmtDuration(r.duration))}` : ""}</p>
        <div class="imaps-buttons">
          <button type="button" data-act="route-edit" class="${editing ? "active" : ""}"><i class="fa-solid fa-location-crosshairs"></i> ${esc(t("EditRoute"))}</button>
          <button type="button" data-act="route-detach" title="${esc(t("DetachRouteHint"))}"><i class="fa-solid fa-link-slash"></i> ${esc(t("DetachRoute"))}</button>
        </div>
      </div>`;
    }

    _toolsHTML(hit) {
      const v = this.view;
      const type = hit.feature.geometry.type;
      const mode = v.modeName();
      const btn = (act, icon, key, active = false) =>
        `<button type="button" data-act="${act}" class="${active ? "active" : ""}" title="${esc(t(`${key}Hint`))}"><i class="${icon}"></i> ${esc(t(key))}</button>`;
      const list = [];
      if (type === "LineString") {
        const route = !!hit.feature.properties.route;
        if (!route) {
          list.push(btn("line-extend", "fa-solid fa-pen-nib", "Extend", mode === "extend" && !this._extendStart));
          list.push(btn("line-extend-start", "fa-solid fa-backward-step", "ExtendStart", mode === "extend" && this._extendStart));
        }
        list.push(btn("line-split", "fa-solid fa-scissors", "Split", mode === "split"));
        list.push(btn("line-join", "fa-solid fa-link", "Join", mode === "join"));
        list.push(btn("line-reverse", "fa-solid fa-right-left", "Reverse"));
        list.push(btn("simplify", "fa-solid fa-wand-magic-sparkles", "Simplify"));
        list.push(btn("to-polygon", "fa-solid fa-draw-polygon", "ToPolygon"));
      } else if (type === "MultiLineString") {
        list.push(btn("line-reverse", "fa-solid fa-right-left", "Reverse"));
        list.push(btn("simplify", "fa-solid fa-wand-magic-sparkles", "Simplify"));
        list.push(btn("explode", "fa-solid fa-object-ungroup", "Explode"));
      } else if (type === "Polygon" || type === "MultiPolygon") {
        list.push(btn("hole", "fa-solid fa-circle-dot", "AddHole"));
        list.push(btn("simplify", "fa-solid fa-wand-magic-sparkles", "Simplify"));
        list.push(btn("to-line", "fa-solid fa-route", "ToLine"));
        if (type === "MultiPolygon") list.push(btn("explode", "fa-solid fa-object-ungroup", "Explode"));
      }
      if (!list.length) return "";
      return `<details class="imaps-tools" ${this._toolsOpen !== false ? "open" : ""}>
        <summary>${esc(t("ShapeTools"))}</summary>
        <div class="imaps-buttons">${list.join("")}</div>
      </details>`;
    }

    _settingsHTML() {
      const d = this.data;
      const bases = baseOptionsHTML(d.base, true);
      return `
        <div class="form-group stacked"><label>${esc(t("MapName"))}</label>
          <input type="text" data-map="name" value="${esc(d.name)}"></div>
        <div class="form-group"><label>${esc(t("SharedWithPlayers"))}</label>
          <input type="checkbox" data-map="shared" ${d.shared ? "checked" : ""}></div>
        <div class="form-group"><label>${esc(t("MapKind"))}</label>
          <select data-map="kind">
            <option value="geo" ${d.kind === "geo" ? "selected" : ""}>${esc(t("KindGeo"))}</option>
            <option value="image" ${d.kind === "image" ? "selected" : ""}>${esc(t("KindImage"))}</option>
          </select></div>
        ${d.kind === "geo" ? `
          <div class="form-group"><label>${esc(t("BaseMap"))}</label>
            <select data-map="base">${bases}</select></div>
          <div class="form-group stacked"><label>${esc(t("Overlays"))}</label>
            <div class="imaps-overlays">${Object.entries(OVERLAYS).map(([k, o]) => `
              <label><input type="checkbox" data-overlay="${k}" ${(d.overlays ?? []).includes(k) ? "checked" : ""}> ${esc(o.label)}</label>`).join("")}
            </div></div>
          ${d.base === "custom" ? `
            <div class="form-group stacked"><label>${esc(t("CustomUrl"))}</label>
              <input type="text" data-map="customUrl" value="${esc(d.customUrl)}" placeholder="https://{s}.example.com/{z}/{x}/{y}.png"></div>
            <div class="form-group stacked"><label>${esc(t("CustomAttribution"))}</label>
              <input type="text" data-map="customAttribution" value="${esc(d.customAttribution)}"></div>` : ""}`
        : `
          <div class="form-group stacked"><label>${esc(t("ImageFile"))}</label>
            <div class="imaps-inline"><input type="text" data-map="image" value="${esc(d.image)}">
            <button type="button" data-act="pick-image" title="${esc(host.uploadImage ? t("UploadImage") : t("Browse"))}"><i class="fa-solid ${host.uploadImage ? "fa-upload" : "fa-file-image"}"></i></button></div>
            <p class="hint">${d.image ? `${d.imageW} × ${d.imageH} px` : esc(t("ImageHint"))}</p></div>
          <div class="form-group stacked"><label>${esc(t("MapScale"))}</label>
            <div class="imaps-inline imaps-scale">1 px =
              <input type="number" min="0" step="any" data-scale="per" value="${esc(d.scale?.per ?? "")}" placeholder="0.1">
              <input type="text" data-scale="unit" value="${esc(d.scale?.unit ?? "")}" placeholder="km"></div>
            <p class="hint">${esc(t("MapScaleHint"))}</p></div>`}
        <h4>${esc(t("StartArea"))}</h4>
        <p class="hint">${esc(d.startBounds ? t("StartAreaHint") : t("StartAreaNone"))}</p>
        <div class="imaps-buttons">
          <button type="button" data-act="start-pick" class="${this.view._pickingStart ? "active" : ""}"><i class="fa-regular fa-square"></i> ${esc(t("PickStartArea"))}</button>
          <button type="button" data-act="save-view"><i class="fa-solid fa-expand"></i> ${esc(t("StartAreaFromView"))}</button>
          ${d.startBounds ? `<button type="button" data-act="start-go"><i class="fa-solid fa-house"></i> ${esc(t("GoHome"))}</button>
          <button type="button" data-act="start-clear"><i class="fa-solid fa-xmark"></i> ${esc(t("ClearStartArea"))}</button>` : ""}
        </div>
        ${host.features.scenes ? `<h4>${esc(t("Scenes"))}</h4>
        ${this._scenesHTML()}
        <button type="button" data-act="scene-live"><i class="fa-solid fa-map"></i> ${esc(t("CreateLiveScene"))}</button>
        <p class="hint">${esc(t("CreateLiveSceneHint"))}</p>
        <button type="button" data-act="scene-snapshot"><i class="fa-solid fa-camera"></i> ${esc(t("SnapshotTitle"))}</button>
        <p class="hint">${esc(t("SnapshotShortHint"))}</p>` : ""}
        ${!STANDALONE ? `<h4>${esc(t("WebEditor"))}</h4>
        <button type="button" data-act="web-editor"><i class="fa-solid fa-up-right-from-square"></i> ${esc(t("OpenWebEditor"))}</button>
        <p class="hint">${esc(t("WebEditorHint"))}</p>` : ""}
        <h4>${esc(t("Data"))}</h4>
        <div class="imaps-buttons">
          <button type="button" data-act="import"><i class="fa-solid fa-file-import"></i> ${esc(t("Import"))}</button>
          <button type="button" data-act="export"><i class="fa-solid fa-file-export"></i> ${esc(t("Export"))} GeoJSON</button>
          <button type="button" data-act="export-gpx"><i class="fa-solid fa-file-export"></i> GPX</button>
          <button type="button" data-act="export-kml"><i class="fa-solid fa-file-export"></i> KML</button>
        </div>
        <p class="hint">${esc(t("ImportHint"))}</p>
        <h4>${esc(t("Danger"))}</h4>
        <button type="button" data-act="map-delete" class="danger"><i class="fa-solid fa-trash"></i> ${esc(t("DeleteMap"))}</button>`;
    }

    /* ---------- panel events ---------- */

    async _onClick(ev) {
      const v = this.view;
      if (!v) return;
      const summary = ev.target.closest(".imaps-tools > summary");
      if (summary) this._toolsOpen = !summary.parentElement.open;
      const featEl = ev.target.closest(".imaps-feat[data-feature]");
      if (featEl && !ev.target.closest("[data-act]")) {
        const fid = featEl.dataset.feature;
        if (isGM()) {
          v.select(fid);
          v.focus(fid);
        } else v.focus(fid, { popup: true });
        return;
      }
      const a = ev.target.closest("[data-act]");
      if (!a || a.tagName === "SELECT" || a.classList.contains("disabled")) return;
      if (await this._onAttrClick(a)) return;
      const layerId = a.closest("[data-layer]")?.dataset.layer;
      const layer = layerId ? v.layerData(layerId) : null;
      const d = this.data;
      switch (a.dataset.act) {
        case "activate":
          if (ev.target.closest("input, select, textarea")) return;
          if (v.activeLayerId === layer.id) return;
          v.activeLayerId = layer.id;
          v.updateDrawStyle();
          this.renderPanel();
          break;
        case "draw":
          v.startDraw(a.dataset.shape);
          setTimeout(() => this.renderPanel(), 0);
          break;
        case "feature-edit": {
          const l = v.layerById.get(v.selected);
          if (!l?.pm) return;
          if (l.pm.enabled()) l.pm.disable();
          else l.pm.enable();
          break;
        }
        case "feature-duplicate":
          v.duplicateFeature(v.selected);
          break;
        case "layer-fold":
          if (this._folded.has(layer.id)) this._folded.delete(layer.id);
          else this._folded.add(layer.id);
          setFoldedLayers(v.mapId, this._folded);
          this.renderPanel();
          break;
        case "toggle-local": {
          const shown = v.isLayerShown(layer);
          v.hiddenLocal.delete(layer.id);
          v.hiddenLocal.delete(`show:${layer.id}`);
          if (layer.visible && shown) v.hiddenLocal.add(layer.id);
          if (!layer.visible && !shown) v.hiddenLocal.add(`show:${layer.id}`);
          v.renderFeatures();
          this.renderPanel();
          break;
        }
        case "toggle-visible":
          layer.visible = !layer.visible;
          v.renderFeatures();
          v.save();
          break;
        case "toggle-hidden":
          layer.hidden = !layer.hidden;
          v.save();
          break;
        case "layer-up": {
          const i = d.layers.indexOf(layer);
          if (i > 0) [d.layers[i - 1], d.layers[i]] = [d.layers[i], d.layers[i - 1]];
          v.renderFeatures();
          v.save();
          break;
        }
        case "layer-delete": {
          const ok = await host.confirm(t("DeleteLayer"), `<p>${esc(t("DeleteLayerConfirm", { name: layer.name, n: layer.features.length }))}</p>`);
          if (!ok) return;
          d.layers.splice(d.layers.indexOf(layer), 1);
          if (v.activeLayerId === layer.id) v.activeLayerId = d.layers[0]?.id ?? null;
          if (v.selected && !v.find(v.selected)) v.selected = null;
          v.renderFeatures();
          v.updateDrawStyle();
          v.save();
          break;
        }
        case "layer-add": {
          const input = this.element.querySelector('input[data-field="new-layer"]');
          const name = input?.value.trim() || `${t("Layer")} ${d.layers.length + 1}`;
          if (input) {
            input.value = "";
            input.blur();
          }
          const l = newLayer(name, DEFAULT_COLORS[d.layers.length % DEFAULT_COLORS.length]);
          d.layers.push(l);
          v.activeLayerId = l.id;
          v.renderFeatures();
          v.updateDrawStyle();
          v.save();
          break;
        }
        case "icon":
          v.updateFeature(v.selected, { icon: a.dataset.icon });
          break;
        case "color-reset":
          v.updateFeature(v.selected, { color: null });
          break;
        case "link-open": {
          const uuid = a.closest("[data-uuid]")?.dataset.uuid;
          if (uuid) host.openLink(uuid);
          break;
        }
        case "link-clear": {
          const uuid = a.closest("[data-uuid]")?.dataset.uuid;
          const hit = v.find(v.selected);
          if (!hit || !uuid) break;
          v.updateFeature(v.selected, linkChanges(featureLinks(hit.feature.properties).filter(u => u !== uuid)));
          this.renderPanel();
          break;
        }
        case "feature-zoom":
          v.focus(v.selected);
          break;
        case "elevation":
          v.loadElevation(v.selected);
          break;
        case "route-snap":
          await v.recomputeRoute(v.selected, { snap: true });
          break;
        case "route-edit":
          if (v.modeName() === "route") v.stopMode();
          else v.startRoute({ fid: v.selected });
          break;
        case "route-detach":
          v.detachRoute(v.selected);
          break;
        case "line-extend":
        case "line-extend-start": {
          const start = a.dataset.act === "line-extend-start";
          if (v.modeName() === "extend" && this._extendStart === start) {
            v.stopMode();
            break;
          }
          this._extendStart = start;
          v.startExtend(v.selected, start);
          break;
        }
        case "line-split":
          if (v.modeName() === "split") v.stopMode();
          else v.startSplit(v.selected);
          break;
        case "line-join":
          if (v.modeName() === "join") v.stopMode();
          else v.startJoin(v.selected);
          break;
        case "line-reverse":
          v.reverseLine(v.selected);
          break;
        case "simplify":
          v.simplifyFeature(v.selected);
          break;
        case "to-polygon":
          v.lineToPolygon(v.selected);
          break;
        case "to-line":
          v.polygonToLine(v.selected);
          break;
        case "explode":
          v.explodeFeature(v.selected);
          break;
        case "hole":
          v.startHole(v.selected);
          break;
        case "export-gpx":
          host.download(toGPX(d), "application/gpx+xml", `${fileSlug(d.name)}.gpx`);
          break;
        case "export-kml":
          host.download(toKML(d), "application/vnd.google-earth.kml+xml", `${fileSlug(d.name)}.kml`);
          break;
        case "feature-delete":
          v.layerById.get(v.selected)?.remove();
          v.removeFeature(v.selected);
          break;
        case "pick-image": {
          const path = await (host.uploadImage ? host.uploadImage() : host.pickImage(d.image));
          if (path) await this._setImage(path);
          break;
        }
        case "web-editor":
          window.open(host.editorUrl(this.mapId), "_blank");
          break;
        case "save-view":
          await saveStartView(v);
          break;
        case "start-pick":
          v.pickStartArea();
          break;
        case "start-go":
          v.fitStart();
          break;
        case "start-clear":
          v.setStartArea(null);
          break;
        case "scene-live": {
          if (v._save.pending()) await v._flush();
          await host.createScene(this.mapId);
          this.renderPanel();
          break;
        }
        case "scene-view":
          await game.scenes.get(a.closest("[data-scene]")?.dataset.scene)?.view();
          break;
        case "scene-update":
          await updateMapScene(v, a.closest("[data-scene]")?.dataset.scene);
          this.renderPanel();
          break;
        case "scene-snapshot":
          await host.snapshot(v);
          this.renderPanel();
          break;
        case "export":
          exportMap(d);
          break;
        case "import":
          await this._import();
          break;
        case "map-delete": {
          const ok = await host.confirm(t("DeleteMap"), `<p>${esc(t("DeleteMapConfirm", { name: d.name }))}</p>`);
          if (!ok) return;
          v._save = Object.assign(() => {}, { pending: () => false });
          await removeMap(this.mapId);
          this.close();
          break;
        }
      }
    }

    _onInput(ev) {
      const el = ev.target;
      const v = this.view;
      if (!v?.selected) return;
      if (el.dataset.prop === "weight" || el.dataset.prop === "fillOpacity" || el.dataset.prop === "opacity") {
        v.updateFeature(v.selected, { [el.dataset.prop]: Number(el.value) });
      }
    }

    async _onChange(ev) {
      const el = ev.target;
      const v = this.view;
      if (!v) return;
      const d = this.data;
      const layerId = el.closest("[data-layer]")?.dataset.layer;
      const layer = layerId ? v.layerData(layerId) : null;

      if (el.name === "imaps-active" && layer) {
        v.activeLayerId = layer.id;
        v.updateDrawStyle();
        return this.renderPanel();
      }
      if (el.dataset.field === "layer-name" && layer) {
        layer.name = el.value.trim() || layer.name;
        el.blur();
        v._refreshLayerToggle();
        return v.save();
      }
      if (el.dataset.field === "layer-color" && layer) {
        layer.color = el.value;
        v.renderFeatures();
        v.updateDrawStyle();
        return v.save();
      }
      if (el.dataset.act === "move-layer") return v.moveFeature(v.selected, el.value);
      if (this._onAttrChange(el)) return;
      if (el.dataset.act === "link-add") {
        const hit = v.selected && v.find(v.selected);
        if (!hit || !el.value) return;
        const changes = linkChanges([...featureLinks(hit.feature.properties), el.value]);
        if (!hit.feature.properties.name) changes.name = host.linkName(el.value);
        v.updateFeature(v.selected, changes);
        return this.renderPanel();
      }
      if (el.dataset.act === "route-profile") {
        v.routeProfile = el.value;
        if (v.modeName() === "route") {
          const sel = v._mode.bar?.querySelector('[data-mode="profile"]');
          if (sel) sel.value = el.value;
          return v._mode.barChange(sel ?? el);
        }
        return v.recomputeRoute(v.selected, { profile: el.value });
      }
      if (el.dataset.scale) {
        const per = Number(this.root.querySelector('[data-scale="per"]')?.value) || 0;
        const unit = this.root.querySelector('[data-scale="unit"]')?.value.trim() ?? "";
        if (per > 0) d.scale = { per, unit };
        else delete d.scale;
        return v.save();
      }
      if (el.dataset.field === "new-layer") return;
      if (el.dataset.field === "continuous") {
        v.continuous = el.checked;
        v.updateDrawStyle();
        const shape = v.activeShape();
        if (shape) {
          v.map.pm.disableDraw();
          v.startDraw(shape);
        }
        return;
      }
      if (el.dataset.overlay) {
        const set = new Set(d.overlays ?? []);
        if (el.checked) set.add(el.dataset.overlay);
        else set.delete(el.dataset.overlay);
        d.overlays = [...set];
        v._setBase();
        return v.save();
      }

      const prop = el.dataset.prop;
      if (prop && v.selected) {
        let value = el.type === "checkbox" ? el.checked : el.value;
        if (el.type === "checkbox" && !value) value = null;
        if (prop === "radius") value = Math.max(1, Number(value) || 1);
        if (prop === "weight" || prop === "fillOpacity" || prop === "opacity") value = Number(value);
        if (prop === "dash" && !value) value = null;
        if (el.matches("input[type=text], textarea")) el.blur();
        return v.updateFeature(v.selected, { [prop]: value });
      }

      const key = el.dataset.map;
      if (!key) return;
      if (key === "shared") d.shared = el.checked;
      else if (key === "image") return this._setImage(el.value.trim());
      else d[key] = el.value;
      if (el.matches("input[type=text]")) el.blur();
      if (key === "kind") {
        d.viewSet = false;
        delete d.startBounds;
        if (d.kind === "geo") d.view = { lat: 52.07, lng: 19.48, zoom: 6 };
        v.rebuild();
      } else if (key === "base" || key === "customUrl") v._setBase();
      v.save();
    }

    async _setImage(path) {
      const v = this.view;
      const d = this.data;
      d.image = path;
      if (path) {
        try {
          const img = await loadImage(host.url(path));
          d.imageW = img.naturalWidth;
          d.imageH = img.naturalHeight;
        } catch {
          notify("error", t("ImageFailed"));
        }
      }
      d.viewSet = false;
      delete d.startBounds;
      v.rebuild();
      v.save();
    }

    async _onPanelDrop(ev) {
      if (await this._onAttrDrop(ev)) return;
      const v = this.view;
      if (!v?.selected || !ev.target.closest(".imaps-link-drop")) return;
      ev.preventDefault();
      const doc = await host.dropDoc(ev);
      if (!doc) return;
      const hit = v.find(v.selected);
      if (!hit) return;
      const changes = linkChanges([...featureLinks(hit.feature.properties), doc.uuid]);
      if (!hit.feature.properties.name) changes.name = doc.name;
      v.updateFeature(v.selected, changes);
      this.renderPanel();
    }

    async _import() {
      const file = await pickFile(IMPORT_ACCEPT);
      if (!file) return;
      try {
        const { layers, extra } = parseImportFile(file);
        this.data.layers.push(...layers);
        // keep the attribute definitions the imported objects refer to
        this.data.attributes ??= [];
        for (const a of extra?.attributes ?? []) if (!this.data.attributes.some(x => x.id === a.id)) this.data.attributes.push(a);
        const n = layers.reduce((s, l) => s + l.features.length, 0);
        this.view.renderFeatures();
        this.view.save();
        const all = L.featureGroup(layers.flatMap(l => l.features.map(f => this.view.layerById.get(f.id)).filter(Boolean)));
        if (all.getBounds().isValid()) this.view.map.fitBounds(all.getBounds().pad(0.1));
        notify("info", t("Imported", { n, layers: layers.length }));
      } catch (err) {
        console.error(err);
        notify("error", t("ImportFailed", { error: err.message }));
      }
    }
}

let MapWindowClass = null;

function defineMapWindow() {
  const { ApplicationV2 } = foundry.applications.api;
  return class MapWindow extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
      classes: ["imaps-window"],
      window: { icon: ICON, resizable: true },
      position: { width: 1180, height: 760 }
    };

    constructor(mapId, options = {}) {
      super(Object.assign({}, options, { id: `imaps-window-${mapId}` }));
      this.mapId = mapId;
      this.editor = null;
    }

    get title() {
      return getMap(this.mapId)?.name ?? t("Title");
    }

    async _renderHTML() {
      return "";
    }

    _replaceHTML() {}

    async _onRender(context, options) {
      await super._onRender?.(context, options);
      if (this.editor) return;
      const content = this.element.querySelector(".window-content");
      this.editor = new MapEditor(content, this.mapId, {
        onTitle: name => {
          const el = this.element?.querySelector(".window-title");
          if (el && el.textContent !== name) el.textContent = name;
        }
      });
      this.editor.onClose = () => this.close();
      this.editor.onGone = () => this.close();
    }

    _onClose(options) {
      super._onClose?.(options);
      this.editor?.destroy();
      this.editor = null;
    }
  };
}

function openMapWindow(mapId) {
  // players see maps only on scenes
  if (!isGM()) return null;
  const m = getMap(mapId);
  if (!m || !(isGM() || m.shared)) return ui.notifications.warn(t("MapNotAvailable"));
  const existing = foundry.applications.instances.get(`imaps-window-${mapId}`);
  if (existing) return existing.bringToFront?.() ?? existing.render({ force: true });
  MapWindowClass ??= defineMapWindow();
  return new MapWindowClass(mapId).render({ force: true });
}

installAttributes(MapView, MapEditor, {
  t: (k, d) => t(k, d), esc, randomID, L, isGM: () => isGM(), colors: DEFAULT_COLORS,
  confirm: (title, html) => host.confirm(title, html),
  ownsAny: uuids => host.ownsAny?.(uuids) ?? false,
  actorChoices: () => host.actorChoices?.() ?? [],
  docName: uuid => host.linkName(uuid),
  dropDoc: ev => host.dropDoc(ev),
  notify: (type, msg) => host.notify(type, msg)
});

/* -------------------------------------------- */
/*  Sidebar tab (list of maps)                  */
/* -------------------------------------------- */

function sidebarHTML() {
  const maps = listMaps();
  const gm = isGM();
  const rows = maps.map(m => {
    const count = (m.layers ?? []).reduce((s, l) => s + (l.features?.length ?? 0), 0);
    return `<li class="imaps-map-row" data-map="${m.id}">
      <a class="imaps-open" data-act="open">
        <i class="${m.kind === "image" ? "fa-solid fa-image" : "fa-solid fa-earth-europe"}"></i>
        <span class="imaps-map-name">${esc(m.name)}</span>
      </a>
      <span class="imaps-meta">${count} <i class="fa-solid fa-location-dot"></i>
        ${gm ? `<i class="fa-solid ${m.shared ? "fa-users" : "fa-user-secret"}" title="${esc(m.shared ? t("SharedWithPlayers") : t("GMOnly"))}"></i>` : ""}</span>
      ${gm ? `<span class="imaps-row-actions">
        <a data-act="scene" title="${esc(t("CreateLiveScene"))}"><i class="fa-solid fa-map"></i></a>
        <a data-act="duplicate" title="${esc(t("Duplicate"))}"><i class="fa-solid fa-copy"></i></a>
        <a data-act="delete" title="${esc(t("DeleteMap"))}"><i class="fa-solid fa-trash"></i></a>
      </span>` : ""}
    </li>`;
  }).join("");
  return `<div class="imaps-maps-panel">
    <header class="imaps-sidebar-head">
      <h2><i class="${ICON}"></i> ${esc(t("Title"))}</h2>
      ${gm ? `<div class="imaps-buttons">
        <button type="button" data-act="new"><i class="fa-solid fa-plus"></i> ${esc(t("NewMap"))}</button>
        <button type="button" data-act="import"><i class="fa-solid fa-file-import"></i> ${esc(t("Import"))}</button>
      </div>
      <button type="button" data-act="web" class="imaps-web-btn" title="${esc(t("WebEditorHint"))}"><i class="fa-solid fa-up-right-from-square"></i> ${esc(t("OpenWebEditor"))}</button>` : ""}
    </header>
    <ol class="imaps-map-list">${rows || `<li class="muted imaps-empty">${esc(gm ? t("NoMapsGM") : t("NoMaps"))}</li>`}</ol>
  </div>`;
}

/* ---------- map list actions (shared by the Foundry sidebar and editor.html) ---------- */

export async function promptNewMap() {
  const name = await host.prompt(
    t("NewMap"),
    `<div class="form-group"><label>${esc(t("MapName"))}</label><input type="text" name="name" value="${esc(t("NewMapName"))}" autofocus></div>`,
    t("Create"),
    form => form.elements.name.value.trim(),
    ICON
  );
  if (!name) return null;
  const m = newMap(name);
  await saveMap(m);
  return m.id;
}

export async function importMapFile() {
  const file = await pickFile(IMPORT_ACCEPT);
  if (!file) return null;
  try {
    const parsed = parseImportFile(file);
    const m = newMap(parsed.name ?? file.name.replace(/.[^.]+$/, ""));
    if (parsed.layers.length) m.layers = parsed.layers;
    for (const [k, v] of Object.entries(parsed.extra ?? {})) if (v !== undefined && v !== null) m[k] = v;
    if (parsed.view) {
      m.view = parsed.view;
      m.viewSet = true;
    }
    await saveMap(m);
    return m.id;
  } catch (err) {
    console.error(err);
    notify("error", t("ImportFailed", { error: err.message }));
    return null;
  }
}

export async function duplicateMap(id) {
  const m = getMap(id);
  if (!m) return null;
  const copy = normalizeMap(Object.assign(clone(m), { id: randomID(), name: `${m.name} (${t("Copy")})` }));
  for (const l of copy.layers) {
    l.id = randomID();
    for (const f of l.features) f.id = randomID();
  }
  await saveMap(copy);
  return copy.id;
}

export async function confirmDeleteMap(id) {
  const m = getMap(id);
  const ok = await host.confirm(t("DeleteMap"), `<p>${esc(t("DeleteMapConfirm", { name: m?.name ?? "" }))}</p>`);
  if (!ok) return false;
  await removeMap(id);
  return true;
}

async function onSidebarClick(ev) {
  const a = ev.target.closest("[data-act]");
  if (!a) return;
  const id = a.closest("[data-map]")?.dataset.map;
  switch (a.dataset.act) {
    case "open":
      return openMapWindow(id);
    case "new": {
      const newId = await promptNewMap();
      return newId && openMapWindow(newId);
    }
    case "import": {
      const newId = await importMapFile();
      return newId && openMapWindow(newId);
    }
    case "web":
      return window.open(host.editorUrl(null), "_blank");
    case "scene":
      return host.createScene(id);
    case "duplicate":
      return duplicateMap(id);
    case "delete":
      if (await confirmDeleteMap(id)) foundry.applications.instances.get(`imaps-window-${id}`)?.close();
  }
}

function defineSidebarTab() {
  const { AbstractSidebarTab } = foundry.applications.sidebar;
  return class MapsSidebarTab extends AbstractSidebarTab {
    static tabName = TAB;

    static DEFAULT_OPTIONS = {
      classes: ["imaps-tab"],
      window: { title: "IMAPS.Title", icon: ICON }
    };

    async _renderHTML() {
      return sidebarHTML();
    }

    _replaceHTML(result, content) {
      content.innerHTML = result;
    }

    async _onRender(context, options) {
      await super._onRender(context, options);
      if (!this._bound) {
        this.element.addEventListener("click", onSidebarClick);
        this._bound = true;
      }
    }
  };
}

function registerSidebarTab() {
  const Sidebar = foundry.applications.sidebar.Sidebar;
  const tabs = {};
  for (const [key, value] of Object.entries(Sidebar.TABS)) {
    if (key === "settings" && !(TAB in tabs)) tabs[TAB] = { tooltip: "IMAPS.Title", icon: ICON };
    tabs[key] = value;
  }
  tabs[TAB] ??= { tooltip: "IMAPS.Title", icon: ICON };
  Sidebar.TABS = tabs;
  CONFIG.ui[TAB] = defineSidebarTab();
}

function refreshAll() {
  for (const v of VIEWS) v.externalUpdate();
  if (ui[TAB]?.rendered) ui[TAB].render();
  SceneOverlay.update();
}

/* -------------------------------------------- */
/*  Hooks                                       */
/* -------------------------------------------- */

export function refreshViews() {
  for (const v of VIEWS) v.externalUpdate();
}

export { MOD, ICON, esc, getMap, listMaps };

if (!STANDALONE) {
Hooks.once("init", () => {
  game.settings.register(MOD, "maps", {
    scope: "world",
    config: false,
    type: Object,
    default: {},
    onChange: () => refreshAll()
  });
  registerSidebarTab();
});

/* The Maps tab is for the GM only; players see maps on scenes. */
Hooks.once("setup", () => {
  if (game.user?.isGM) return;
  const Sidebar = foundry.applications.sidebar.Sidebar;
  const tabs = { ...Sidebar.TABS };
  delete tabs[TAB];
  Sidebar.TABS = tabs;
});

Hooks.once("ready", () => {
  if (!game.user.isGM) document.querySelector(`#sidebar-tabs [data-tab="${TAB}"]`)?.closest("li")?.remove();
  game.socket.on(SOCKET, onSocket);
  game.modules.get(MOD).api = { openMapWindow, getMap, listMaps, createInteractiveScene };
});

Hooks.on("canvasReady", () => SceneOverlay.update());

Hooks.on("updateScene", (scene, changes) => {
  if (scene.id === canvas.scene?.id && foundry.utils.hasProperty(changes, `flags.${MOD}`)) SceneOverlay.update();
});

Hooks.on("canvasTearDown", () => SceneOverlay.destroy());

/* Scene config: choose an interactive map for any scene */
Hooks.on("renderSceneConfig", (app, html) => {
  if (!isGM()) return;
  const root = html instanceof HTMLElement ? html : html[0];
  if (!root || root.querySelector(".imaps-scene-config")) return;
  const scene = app.document;
  const current = scene.getFlag(MOD, "mapId") ?? "";
  const opts = listMaps().map(m => `<option value="${m.id}" ${m.id === current ? "selected" : ""}>${esc(m.name)}</option>`).join("");
  const group = document.createElement("div");
  group.className = "form-group imaps-scene-config";
  group.innerHTML = `<label>${esc(t("SceneMap"))}</label>
    <div class="form-fields"><select name="flags.${MOD}.mapId"><option value="">—</option>${opts}</select></div>
    <p class="hint">${esc(t("SceneMapHint"))}</p>`;
  const target = root.querySelector('[data-tab="basics"] .form-group') ?? root.querySelector(".form-group");
  if (target) target.parentElement.insertBefore(group, target.nextSibling);
});

/* Attributes shown to the owners of chosen characters: redraw when ownership or folders change. */
for (const hook of ["createActor", "updateActor", "deleteActor", "updateFolder"]) {
  Hooks.on(hook, (_doc, changes) => {
    if (hook === "updateActor" && !("ownership" in (changes ?? {})) && !("folder" in (changes ?? {}))) return;
    for (const view of [...liveViews]) {
      if (!view.map?.getContainer()?.isConnected) liveViews.delete(view);
      else view.renderFeatures();
    }
  });
}
}
