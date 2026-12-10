/**
 * Personal preferences for all maps, kept in this browser (localStorage), so they work both in
 * Foundry and in the standalone web editor.
 *  - tipsView: show names and short descriptions on hover while viewing a map
 *  - tipsEdit: the same while editing a map (off by default: tooltips get in the way of drawing)
 *  - greyOut:  when the map is coloured by an attribute, objects without a value turn grey
 */
const KEY = "interactive-maps.prefs";
const DEFAULTS = { tipsView: true, tipsEdit: false, greyOut: true };
let cache = null;

/** Map views that are on screen, redrawn when a preference changes. */
export const liveViews = new Set();

function load() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? {};
  } catch {
    return {};
  }
}

export function getPref(key) {
  cache ??= load();
  return cache[key] ?? DEFAULTS[key];
}

export function setPref(key, value) {
  cache ??= load();
  cache[key] = value;
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    /* private mode etc. – keep it for this session */
  }
  for (const view of [...liveViews]) {
    if (!view.map?.getContainer()?.isConnected) liveViews.delete(view);
    else view.renderFeatures();
  }
}

/** Layers folded in the Layers tab, remembered per map in this browser. */
export function foldedLayers(mapId) {
  try {
    return new Set(JSON.parse(localStorage.getItem(`interactive-maps.folded.${mapId}`)) ?? []);
  } catch {
    return new Set();
  }
}

export function setFoldedLayers(mapId, set) {
  try {
    localStorage.setItem(`interactive-maps.folded.${mapId}`, JSON.stringify([...set]));
  } catch {
    /* ignore */
  }
}
