/**
 * Attributes: GM-defined properties of map objects.
 *  - "text":   free text typed per object (e.g. "Under control: Prince Lasombra"), shown in the hover tooltip
 *              (older maps may have type "flag" with the value true: shown as a plain ✓);
 *  - "choice": one of a list of options with colors (e.g. Faction: Camarilla / Anarchs / Sabbat).
 * Any view can colour the map by an attribute ("view by"): objects take the colour of their value,
 * objects without one keep their colours (or turn grey when "grey out the rest" is ticked), and each
 * value can be filtered out in the legend. Only choice attributes can colour the map.
 *
 * Map data:     map.attributes = [{ id, name, type, access: "all"|"gm"|"actors", viewers: [actor or folder uuids], showLayers, options: [{ id, name, color }] }]
 *               map.viewBy = attribute id the map opens coloured by (optional)
 * Object data:  feature.properties.attrs = { [attributeId]: "text" | optionId }
 */

let ctx;
const t = (k, d) => ctx.t(k, d);
const esc = s => ctx.esc(s);

export const NONE = "__none";
const DIM = "#8a8a8a";

/** Colours for the "Factions (Vampire)" preset. */
export function factionPreset() {
  return {
    id: ctx.randomID(),
    name: t("Attr.PresetFactionName"),
    type: "choice",
    color: "#e6194b",
    gmOnly: false,
    options: [
      ["Attr.Faction.camarilla", "#1f4fbf"],
      ["Attr.Faction.anarchs", "#d62828"],
      ["Attr.Faction.sabbat", "#7b2cbf"],
      ["Attr.Faction.independent", "#2a9d3c"],
      ["Attr.Faction.contested", "#f4a300"]
    ].map(([k, color]) => ({ id: ctx.randomID(), name: t(k), color }))
  };
}

export const isChoice = a => a?.type === "choice";

import { getPref, setPref, liveViews } from "./prefs.js";

/** Who sees an attribute: "all", "gm" or "actors" (owners of the chosen characters / folders). */
export const accessOf = a => a?.access ?? (a?.gmOnly ? "gm" : "all");

/** May this user see the attribute? The GM sees everything. */
export function canSeeAttr(a) {
  if (ctx.isGM()) return true;
  const access = accessOf(a);
  if (access === "gm") return false;
  if (access === "actors") return !!ctx.ownsAny?.(a.viewers ?? []);
  return true;
}

/** Attributes this user may see. */
export function visibleAttrs(map) {
  return (map?.attributes ?? []).filter(canSeeAttr);
}

/** { key, label, color } of an object's value for one attribute, or null when it has none. */
export function attrValue(attr, props) {
  const v = props?.attrs?.[attr.id];
  if (!isChoice(attr)) {
    if (v === true) return { key: "yes", label: "", color: null };
    const text = typeof v === "string" ? v.trim() : "";
    return text ? { key: text, label: text, color: null } : null;
  }
  const o = (attr.options ?? []).find(x => x.id === v);
  return o ? { key: o.id, label: o.name, color: o.color } : null;
}

/** Lines for the hover tooltip and the popup. */
export function attrsHTML(map, props) {
  const rows = [];
  for (const a of visibleAttrs(map)) {
    const val = attrValue(a, props);
    if (!val) continue;
    if (!isChoice(a)) rows.push(`<div class="imaps-tip-attr"><i class="fa-solid fa-check"></i> ${esc(a.name)}${val.label ? `: <b>${esc(val.label)}</b>` : ""}</div>`);
    else rows.push(`<div class="imaps-tip-attr"><span class="imaps-swatch" style="background:${esc(val.color)}"></span> ${esc(a.name)}: <b>${esc(val.label)}</b></div>`);
  }
  return rows.join("");
}

/* ---------- MapView methods ---------- */

const viewMethods = {
  /** The attribute this view is coloured by, or null. */
  viewByAttr() {
    const id = this.viewBy !== undefined ? this.viewBy : this.data.viewBy;
    if (!id) return null;
    return visibleAttrs(this.data).find(a => a.id === id && isChoice(a)) ?? null;
  },

  /** How the current "view by" changes one object: null (unchanged), or { color, dim, hidden }. */
  attrStyle(f) {
    const a = this.viewByAttr();
    if (!a) return null;
    const val = attrValue(a, f.properties);
    const key = val?.key ?? NONE;
    if (this.attrFilter?.has(key)) return { hidden: true };
    if (val) return { color: val.color, dim: false };
    // objects without a value keep their own look unless "grey out the rest" is ticked
    return getPref("greyOut") ? { color: DIM, dim: true } : null;
  },

  /** While a filter with "show its layers" is on, layers holding objects with a value are shown. */
  forcedLayer(layer) {
    const a = this.viewByAttr();
    if (!a?.showLayers) return false;
    return layer.features.some(f => attrValue(a, f.properties));
  },

  setViewBy(id) {
    this.viewBy = id || null;
    this.attrFilter = new Set();
    this.renderFeatures();
  },

  /** Map control (for everyone): pick an attribute to colour the map by, with a legend that filters. */
  _addAttrControl() {
    const view = this;
    const Ctl = ctx.L.Control.extend({
      onAdd() {
        const div = ctx.L.DomUtil.create("div", "imaps-attr-view leaflet-bar");
        ctx.L.DomEvent.disableClickPropagation(div);
        ctx.L.DomEvent.disableScrollPropagation(div);
        div.addEventListener("change", ev => {
          const el = ev.target;
          if (el.matches("select[data-view-by]")) return view.setViewBy(el.value);
          if (el.matches("input[data-pref]")) return setPref(el.dataset.pref, el.checked);
          if (el.matches("input[data-attr-key]")) {
            view.attrFilter ??= new Set();
            if (el.checked) view.attrFilter.delete(el.dataset.attrKey);
            else view.attrFilter.add(el.dataset.attrKey);
            view.renderFeatures();
          }
        });
        div.addEventListener("click", ev => {
          const a = ev.target.closest("[data-act='attr-collapse'], [data-act='prefs-toggle']");
          if (!a) return;
          ev.preventDefault();
          if (a.dataset.act === "prefs-toggle") view._prefsOpen = !view._prefsOpen;
          else view._attrCollapsed = !view._attrCollapsed;
          view._refreshAttrControl();
        });
        return div;
      }
    });
    this._attrControl = new Ctl({ position: "topright" }).addTo(this.map);
    liveViews.add(this);
    this._refreshAttrControl();
  },

  _refreshAttrControl() {
    const div = this._attrControl?.getContainer();
    if (!div) return;
    const attrs = visibleAttrs(this.data).filter(isChoice);
    const cur = attrs.length ? this.viewByAttr() : null;
    let html = "";
    if (attrs.length) html += `<div class="imaps-attr-view-head"><span class="imaps-attr-view-title"><i class="fa-solid fa-filter"></i> ${esc(t("Attr.Filters"))}</span>
      <select data-view-by title="${esc(t("Attr.ViewBy"))}">
        <option value="">${esc(t("Attr.ViewLayers"))}</option>
        ${attrs.map(a => `<option value="${a.id}" ${cur?.id === a.id ? "selected" : ""}>${esc(a.name)}</option>`).join("")}
      </select>
      ${cur ? `<a href="#" data-act="attr-collapse" title="${esc(t("Attr.Legend"))}"><i class="fa-solid ${this._attrCollapsed ? "fa-chevron-down" : "fa-chevron-up"}"></i></a>` : ""}
    </div>`;
    if (cur && !this._attrCollapsed) {
      const counts = new Map();
      for (const layer of this.data.layers) {
        if (!this.isLayerShown(layer)) continue;
        for (const f of layer.features) {
          const key = attrValue(cur, f.properties)?.key ?? NONE;
          counts.set(key, (counts.get(key) ?? 0) + 1);
        }
      }
      const rows = (cur.options ?? []).map(o => ({ key: o.id, name: o.name, color: o.color }));
      rows.push({ key: NONE, name: t("Attr.NoValue"), color: DIM });
      html += `<ul class="imaps-attr-legend">${rows.map(r => `<li><label>
          <input type="checkbox" data-attr-key="${esc(r.key)}" ${this.attrFilter?.has(r.key) ? "" : "checked"}>
          <span class="imaps-swatch" style="background:${esc(r.color)}"></span>
          <span class="imaps-attr-name">${esc(r.name)}</span>
          <span class="imaps-count">${counts.get(r.key) ?? 0}</span></label></li>`).join("")}</ul>`;
    }
    const pref = (key, label, hint = "") => `<label class="imaps-pref" ${hint ? `title="${esc(hint)}"` : ""}>
      <input type="checkbox" data-pref="${key}" ${getPref(key) ? "checked" : ""}> ${esc(label)}</label>`;
    html += `<div class="imaps-prefs ${attrs.length ? "" : "alone"}">
      <a href="#" class="imaps-prefs-head" data-act="prefs-toggle">
        <i class="fa-solid fa-sliders"></i> ${esc(t("Prefs.Title"))}
        <i class="fa-solid ${this._prefsOpen ? "fa-chevron-up" : "fa-chevron-down"}"></i></a>
      ${this._prefsOpen ? `<div class="imaps-prefs-body">
        ${pref("tipsView", t("Prefs.TipsView"))}
        ${ctx.isGM() ? pref("tipsEdit", t("Prefs.TipsEdit")) : ""}
        ${attrs.length ? pref("greyOut", t("Attr.Dim"), t("Attr.DimHint")) : ""}
        <div class="imaps-prefs-note">${esc(t("Prefs.Note"))}</div>
      </div>` : ""}
    </div>`;
    div.innerHTML = html;
  }
};

/* ---------- MapEditor methods ---------- */

const editorMethods = {
  /** The "Attributes" tab (GM). */
  _attrsHTML() {
    const d = this.data;
    const attrs = d.attributes ?? [];
    const rows = attrs.map(a => {
      const opts = a.type === "choice" ? `
        <ul class="imaps-attr-opts">${(a.options ?? []).map(o => `<li data-opt="${o.id}">
            <input type="color" data-opt-field="color" value="${esc(o.color)}" title="${esc(t("Color"))}">
            <input type="text" data-opt-field="name" value="${esc(o.name)}">
            <a data-act="attr-opt-delete" title="${esc(t("Remove"))}"><i class="fa-solid fa-xmark"></i></a></li>`).join("")}
          <li class="imaps-attr-addopt">
            <input type="color" data-attr-field="new-opt-color" value="${esc(ctx.colors[(a.options ?? []).length % ctx.colors.length])}">
            <input type="text" data-attr-field="new-opt" placeholder="${esc(t("Attr.NewOption"))}">
            <a data-act="attr-opt-add" title="${esc(t("Attr.AddOption"))}"><i class="fa-solid fa-plus"></i></a></li>
        </ul>` : "";
      return `<li class="imaps-attr" data-attr="${a.id}">
        <div class="imaps-attr-head">
          <input type="text" data-attr-field="name" value="${esc(a.name)}">
          <select data-attr-field="type" title="${esc(t("Attr.Type"))}">
            <option value="text" ${!isChoice(a) ? "selected" : ""}>${esc(t("Attr.TypeText"))}</option>
            <option value="choice" ${a.type === "choice" ? "selected" : ""}>${esc(t("Attr.TypeChoice"))}</option>
          </select>
          <a data-act="attr-delete" title="${esc(t("Attr.Delete"))}"><i class="fa-solid fa-trash"></i></a>
        </div>
        <div class="imaps-attr-access">
          <label>${esc(t("Attr.Access"))}</label>
          <select data-attr-field="access">
            ${["all", "gm", "actors"].map(k => `<option value="${k}" ${accessOf(a) === k ? "selected" : ""}>${esc(t(`Attr.Access_${k}`))}</option>`).join("")}
          </select>
        </div>
        ${accessOf(a) === "actors" ? this._viewersHTML(a) : ""}
        ${isChoice(a) ? `<label class="imaps-attr-showlayers" title="${esc(t("Attr.ShowLayersHint"))}">
          <input type="checkbox" data-attr-field="showLayers" ${a.showLayers ? "checked" : ""}> ${esc(t("Attr.ShowLayers"))}</label>` : ""}
        ${opts}</li>`;
    }).join("");
    return `
      <div class="imaps-help">${esc(t("Attr.Help"))}</div>
      ${attrs.some(isChoice) ? `<div class="form-group"><label>${esc(t("Attr.DefaultView"))}</label>
        <select data-attr-map="viewBy">
          <option value="">${esc(t("Attr.ViewLayers"))}</option>
          ${attrs.filter(isChoice).map(a => `<option value="${a.id}" ${d.viewBy === a.id ? "selected" : ""}>${esc(a.name)}</option>`).join("")}
        </select></div>
        <p class="hint">${esc(t("Attr.DefaultViewHint"))}</p>` : ""}
      <ol class="imaps-attrs">${rows || `<li class="muted">${esc(t("Attr.None"))}</li>`}</ol>
      <div class="imaps-add-layer imaps-add-attr">
        <input type="text" data-attr-new placeholder="${esc(t("Attr.NewPlaceholder"))}">
        <select data-attr-newtype>
          <option value="text">${esc(t("Attr.TypeText"))}</option>
          <option value="choice">${esc(t("Attr.TypeChoice"))}</option>
        </select>
        <button type="button" data-act="attr-add"><i class="fa-solid fa-plus"></i> ${esc(t("Attr.Add"))}</button>
      </div>
      <button type="button" data-act="attr-preset"><i class="fa-solid fa-chess-rook"></i> ${esc(t("Attr.PresetFactions"))}</button>`;
  },

  /** The characters / actor folders whose owners see an attribute. */
  _viewersHTML(a) {
    const viewers = a.viewers ?? [];
    const choices = ctx.actorChoices?.() ?? [];
    const icon = uuid => (uuid.startsWith("Folder.") ? "fa-solid fa-folder" : "fa-solid fa-user");
    const opt = c => `<option value="${esc(c.uuid)}">${esc(c.name)}</option>`;
    const free = choices.filter(c => !viewers.includes(c.uuid));
    return `<div class="imaps-attr-viewers" data-viewers-drop>
      <div class="imaps-chips">${viewers.map(uuid => `<span class="imaps-chip" data-uuid="${esc(uuid)}">
          <i class="${icon(uuid)}"></i> ${esc(ctx.docName?.(uuid) ?? uuid)}
          <a data-act="attr-viewer-del" title="${esc(t("Remove"))}"><i class="fa-solid fa-xmark"></i></a></span>`).join("")
        || `<span class="muted">${esc(t("Attr.NoViewers"))}</span>`}</div>
      ${choices.length ? `<select data-attr-field="viewer-add">
        <option value="">${esc(t("Attr.AddViewer"))}</option>
        ${free.some(c => c.folder) ? `<optgroup label="${esc(t("Attr.Folders"))}">${free.filter(c => c.folder).map(opt).join("")}</optgroup>` : ""}
        ${free.some(c => !c.folder) ? `<optgroup label="${esc(t("Attr.Characters"))}">${free.filter(c => !c.folder).map(opt).join("")}</optgroup>` : ""}
      </select>` : ""}
      <p class="hint">${esc(t("Attr.ViewersHint"))}</p>
    </div>`;
  },

  /** An actor or actor folder dropped on an attribute: its owners may see it. */
  async _onAttrDrop(ev) {
    const zone = ev.target.closest("[data-viewers-drop]");
    if (!zone) return false;
    ev.preventDefault();
    const attr = this._attrData(zone);
    const doc = await ctx.dropDoc?.(ev);
    if (!attr || !doc) return true;
    if (doc.documentName !== "Actor" && !(doc.documentName === "Folder" && doc.type === "Actor")) {
      ctx.notify?.("warn", t("Attr.ViewersOnlyActors"));
      return true;
    }
    attr.viewers ??= [];
    if (!attr.viewers.includes(doc.uuid)) attr.viewers.push(doc.uuid);
    this._attrsChanged();
    return true;
  },

  /** Attribute fields in the Object tab. */
  _featureAttrsHTML(hit) {
    const attrs = this.data.attributes ?? [];
    const p = hit.feature.properties;
    if (!attrs.length) return `<div class="form-group stacked"><label>${esc(t("Attr.Title"))}</label>
      <p class="hint">${esc(t("Attr.NoneHint"))}</p></div>`;
    return `<div class="form-group stacked imaps-feature-attrs"><label>${esc(t("Attr.Title"))}</label>
      ${attrs.map(a => {
        const v = p.attrs?.[a.id];
        if (!isChoice(a)) return `<div class="imaps-attr-choice"><span>${esc(a.name)}</span>
          <input type="text" data-feature-attr="${a.id}" value="${esc(v === true ? "✓" : (v ?? ""))}" placeholder="${esc(t("Attr.TextPlaceholder"))}"></div>`;
        const cur = (a.options ?? []).find(o => o.id === v);
        return `<div class="imaps-attr-choice"><span>${esc(a.name)}</span>
          <span class="imaps-swatch" style="background:${esc(cur?.color ?? "transparent")}"></span>
          <select data-feature-attr="${a.id}">
            <option value="">—</option>
            ${(a.options ?? []).map(o => `<option value="${o.id}" ${o.id === v ? "selected" : ""}>${esc(o.name)}</option>`).join("")}
          </select></div>`;
      }).join("")}</div>`;
  },

  _attrData(el) {
    const id = el.closest("[data-attr]")?.dataset.attr;
    return (this.data.attributes ?? []).find(a => a.id === id) ?? null;
  },

  /** Attribute definitions changed: redraw every view of this map and save. */
  _attrsChanged() {
    const v = this.view;
    v.renderFeatures();
    v.save();
    this.renderPanel();
  },

  /** Clicks in the Attributes tab. Returns true when handled. */
  async _onAttrClick(a) {
    const d = this.data;
    const act = a.dataset.act;
    if (!act?.startsWith("attr-")) return false;
    d.attributes ??= [];
    const attr = this._attrData(a);
    switch (act) {
      case "attr-add": {
        const input = this.root.querySelector("[data-attr-new]");
        const type = this.root.querySelector("[data-attr-newtype]")?.value ?? "text";
        const name = input?.value.trim();
        if (!name) return input?.focus(), true;
        d.attributes.push({ id: ctx.randomID(), name, type, gmOnly: false, options: [] });
        break;
      }
      case "attr-preset":
        d.attributes.push(factionPreset());
        break;
      case "attr-viewer-del":
        if (attr) attr.viewers = (attr.viewers ?? []).filter(u => u !== a.closest("[data-uuid]")?.dataset.uuid);
        break;
      case "attr-delete": {
        if (!attr) return true;
        const ok = await ctx.confirm(t("Attr.Delete"), `<p>${esc(t("Attr.DeleteConfirm", { name: attr.name }))}</p>`);
        if (!ok) return true;
        d.attributes = d.attributes.filter(x => x !== attr);
        if (d.viewBy === attr.id) delete d.viewBy;
        if (this.view.viewBy === attr.id) this.view.viewBy = undefined;
        for (const l of d.layers) for (const f of l.features) if (f.properties.attrs) {
          delete f.properties.attrs[attr.id];
          if (!Object.keys(f.properties.attrs).length) delete f.properties.attrs;
        }
        break;
      }
      case "attr-opt-add": {
        if (!attr) return true;
        const li = a.closest(".imaps-attr-addopt");
        const name = li.querySelector("[data-attr-field='new-opt']").value.trim();
        if (!name) return li.querySelector("[data-attr-field='new-opt']").focus(), true;
        attr.options ??= [];
        attr.options.push({ id: ctx.randomID(), name, color: li.querySelector("[data-attr-field='new-opt-color']").value });
        this._focusNewOpt = attr.id;
        break;
      }
      case "attr-opt-delete": {
        if (!attr) return true;
        const optId = a.closest("[data-opt]")?.dataset.opt;
        attr.options = (attr.options ?? []).filter(o => o.id !== optId);
        for (const l of d.layers) for (const f of l.features) if (f.properties.attrs?.[attr.id] === optId) delete f.properties.attrs[attr.id];
        break;
      }
      default:
        return false;
    }
    // the panel is not redrawn while one of its text fields has focus
    if (this.root.contains(document.activeElement)) document.activeElement.blur?.();
    this._attrsChanged();
    if (this._focusNewOpt) {
      this.root.querySelector(`[data-attr="${this._focusNewOpt}"] [data-attr-field='new-opt']`)?.focus();
      this._focusNewOpt = null;
    }
    return true;
  },

  /** Changes in the Attributes tab and in the Object tab's attribute fields. Returns true when handled. */
  _onAttrChange(el) {
    const d = this.data;
    const v = this.view;
    if (el.dataset.featureAttr) {
      const hit = v.selected && v.find(v.selected);
      if (!hit) return true;
      const p = hit.feature.properties;
      const attrs = { ...(p.attrs ?? {}) };
      const value = el.type === "checkbox" ? el.checked : el.value.trim();
      if (value === false || value === "") delete attrs[el.dataset.featureAttr];
      else attrs[el.dataset.featureAttr] = value;
      v.updateFeature(v.selected, { attrs: Object.keys(attrs).length ? attrs : null });
      v._refreshAttrControl();
      this.renderPanel();
      return true;
    }
    if (el.dataset.attrMap === "viewBy") {
      if (el.value) d.viewBy = el.value;
      else delete d.viewBy;
      v.viewBy = undefined;
      v.attrFilter = new Set();
      this._attrsChanged();
      return true;
    }
    const attr = this._attrData(el);
    if (!attr) return el.matches("[data-attr-new], [data-attr-newtype]");
    const field = el.dataset.attrField;
    if (field === "new-opt" || field === "new-opt-color") return true;
    if (field === "name") attr.name = el.value.trim() || attr.name;
    else if (field === "type") {
      attr.type = el.value;
      attr.options ??= [];
      // values of the other type no longer make sense
      for (const l of d.layers) for (const f of l.features) if (f.properties.attrs) delete f.properties.attrs[attr.id];
    } else if (field === "color") attr.color = el.value;
    else if (field === "access") {
      attr.access = el.value;
      delete attr.gmOnly;
      attr.viewers ??= [];
    } else if (field === "viewer-add") {
      if (!el.value) return true;
      attr.viewers ??= [];
      if (!attr.viewers.includes(el.value)) attr.viewers.push(el.value);
    } else if (field === "showLayers") attr.showLayers = el.checked;
    else if (el.dataset.optField) {
      const o = (attr.options ?? []).find(x => x.id === el.closest("[data-opt]")?.dataset.opt);
      if (!o) return true;
      if (el.dataset.optField === "name") o.name = el.value.trim() || o.name;
      else o.color = el.value;
    } else return false;
    if (el.matches("input[type=text]")) el.blur();
    this._attrsChanged();
    return true;
  }
};

export function installAttributes(MapView, MapEditor, c) {
  ctx = c;
  for (const [k, fn] of Object.entries(viewMethods)) MapView.prototype[k] = fn;
  for (const [k, fn] of Object.entries(editorMethods)) MapEditor.prototype[k] = fn;
}
