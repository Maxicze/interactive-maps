/* ============================================================
 *  Maxicze's Interactive Maps – standalone web editor
 *  Served by the Foundry server at /modules/interactive-maps/editor.html.
 *  It logs in with a Foundry user and reads/writes the same world setting
 *  through Foundry's own socket, so changes appear live in the game.
 * ============================================================ */

globalThis.IMAPS_STANDALONE = true;

const MOD = "interactive-maps";
const KEY = `${MOD}.maps`;
/** For now only the Gamemaster role (4) may use the web editor at all. */
const GM_ROLE = 4;
const ROOT = location.pathname.split(`/modules/${MOD}/`)[0] + "/";
const $ = sel => document.querySelector(sel);

let core;
let strings = {};
let lang = "en";
let socket = null;
let session = null;
let user = null;
let world = null;
let maps = {};
let recordId = null;
let editor = null;
let currentId = null;

/* ---------- small utilities ---------- */

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

function t(key, data) {
  let s = key.split(".").reduce((o, k) => o?.[k], strings.IMAPS) ?? key;
  if (data) for (const [k, v] of Object.entries(data)) s = s.replaceAll(`{${k}}`, v);
  return s;
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const el = document.createElement("script");
    el.src = src;
    el.onload = resolve;
    el.onerror = () => reject(new Error(`Cannot load ${src}`));
    document.head.append(el);
  });
}

function loadCss(href) {
  const el = document.createElement("link");
  el.rel = "stylesheet";
  el.href = href;
  document.head.append(el);
}

function cookie(name) {
  return document.cookie.split("; ").find(c => c.startsWith(`${name}=`))?.split("=")[1] ?? null;
}

function toast(type, msg) {
  const box = $("#imaps-toasts");
  const el = document.createElement("div");
  el.className = `imaps-toast ${type}`;
  el.textContent = msg;
  box.append(el);
  setTimeout(() => el.classList.add("hide"), 3500);
  setTimeout(() => el.remove(), 4200);
}

/** A small modal dialog (the page does not use window.confirm/prompt). */
function modal(title, html, buttons) {
  return new Promise(resolve => {
    const wrap = document.createElement("div");
    wrap.className = "imaps-modal-wrap";
    wrap.innerHTML = `<form class="imaps-modal">
      <h3>${esc(title)}</h3>
      <div class="imaps-modal-body">${html}</div>
      <footer>${buttons.map((b, i) => `<button type="${i === 0 ? "submit" : "button"}" data-i="${i}" class="${b.cls ?? ""}">${esc(b.label)}</button>`).join("")}</footer>
    </form>`;
    const form = wrap.querySelector("form");
    const done = value => {
      wrap.remove();
      resolve(value);
    };
    form.addEventListener("submit", ev => {
      ev.preventDefault();
      done(buttons[0].value(form));
    });
    form.addEventListener("click", ev => {
      const b = ev.target.closest("button[data-i]");
      if (b && b.type === "button") done(buttons[Number(b.dataset.i)].value(form));
    });
    wrap.addEventListener("keydown", ev => ev.key === "Escape" && done(null));
    document.body.append(wrap);
    (form.querySelector("[autofocus]") ?? form.querySelector("input, button"))?.focus();
    form.querySelector("[autofocus]")?.select?.();
  });
}

/* ---------- Foundry socket ---------- */

function connect() {
  return new Promise((resolve, reject) => {
    socket?.disconnect();
    socket = io.connect({
      path: `${ROOT}socket.io`,
      transports: ["websocket"],
      upgrade: false,
      reconnection: true,
      reconnectionDelay: 1000,
      query: { session: cookie("session") },
      cookie: false
    });
    const timer = setTimeout(() => reject(new Error("timeout")), 8000);
    socket.once("session", resp => {
      clearTimeout(timer);
      session = resp;
      resolve(resp);
    });
    socket.on("connect_error", () => setStatus(false));
    socket.on("disconnect", () => setStatus(false));
    socket.on("connect", () => setStatus(true));
    socket.on("modifyDocument", onModifyDocument);
  });
}

function emit(event, ...args) {
  return new Promise(resolve => socket.emit(event, ...args, resolve));
}

async function request(type, action, operation) {
  const resp = await emit("modifyDocument", { type, action, operation });
  if (resp?.error) throw new Error(resp.error.message ?? String(resp.error));
  return resp.result;
}

function setStatus(ok) {
  $("#imaps-status")?.classList.toggle("off", !ok);
  const el = $("#imaps-status");
  if (el) el.title = ok ? t("Web.Connected") : t("Web.Disconnected");
}

/* ---------- settings storage ---------- */

async function loadMaps() {
  const result = await request("Setting", "get", { query: { key: KEY } });
  const rec = result?.[0];
  recordId = rec?._id ?? null;
  maps = rec ? JSON.parse(rec.value) ?? {} : {};
}

/** Characters and character folders for the "who sees it" pickers. */
let actorChoices = [];
const docNames = new Map();

async function loadActors() {
  try {
    const [actors, folders] = await Promise.all([
      request("Actor", "get", { query: {}, index: true, indexFields: ["name", "folder"] }),
      request("Folder", "get", { query: { type: "Actor" } })
    ]);
    const byId = new Map((folders ?? []).map(fd => [fd._id, fd]));
    const path = fd => (fd.folder && byId.has(fd.folder) ? `${path(byId.get(fd.folder))} / ${fd.name}` : fd.name);
    const fl = (folders ?? []).map(fd => ({ uuid: `Folder.${fd._id}`, name: path(fd), folder: true }))
      .sort((a, b) => a.name.localeCompare(b.name));
    const al = (actors ?? []).map(a => {
      const fd = a.folder && byId.get(a.folder);
      return { uuid: `Actor.${a._id}`, name: fd ? `${a.name} (${fd.name})` : a.name, folder: false };
    }).sort((a, b) => a.name.localeCompare(b.name));
    actorChoices = [...fl, ...al];
    docNames.clear();
    for (const fd of fl) docNames.set(fd.uuid, fd.name);
    for (const a of actors ?? []) docNames.set(`Actor.${a._id}`, a.name);
  } catch (err) {
    console.warn("Interactive Maps | could not load characters", err);
    actorChoices = [];
  }
}

async function saveMaps(all) {
  maps = all;
  const value = JSON.stringify(all);
  if (recordId) {
    await request("Setting", "update", { updates: [{ _id: recordId, value }], diff: true, modifiedTime: Date.now(), render: true });
  } else {
    const res = await request("Setting", "create", { data: [{ key: KEY, value }], modifiedTime: Date.now(), render: true });
    recordId = res?.[0]?._id ?? null;
  }
  renderList();
}

function onModifyDocument(resp) {
  const type = resp?.type ?? resp?.request?.type;
  const action = resp?.action ?? resp?.request?.action;
  if (type !== "Setting") return;
  let changed = false;
  for (const r of resp.result ?? []) {
    const id = typeof r === "string" ? r : r._id;
    if (r.key === KEY || (recordId && id === recordId)) {
      if (action === "delete") {
        maps = {};
        recordId = null;
      } else if (r.value !== undefined) {
        maps = JSON.parse(r.value) ?? {};
        recordId = r._id ?? recordId;
      }
      changed = true;
    }
  }
  if (!changed) return;
  core.refreshViews();
  renderList();
}

/* ---------- uploads ---------- */

async function uploadImage() {
  const file = await new Promise(resolve => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.addEventListener("change", () => resolve(input.files?.[0] ?? null));
    input.click();
  });
  if (!file) return null;
  const dir = `worlds/${world.id}/interactive-maps`;
  await emit("manageFiles", { action: "createDirectory", storage: "data", target: dir }, {});
  const fd = new FormData();
  fd.set("source", "data");
  fd.set("target", dir);
  fd.set("upload", file);
  try {
    const res = await fetch(`${ROOT}upload`, { method: "POST", body: fd });
    const json = await res.json();
    if (json.error || !json.path) throw new Error(json.error ?? json.message ?? "upload");
    toast("info", t("Web.Uploaded"));
    return json.path;
  } catch (err) {
    console.error(err);
    toast("error", t("UploadFailed"));
    return null;
  }
}

/* ---------- host for the shared map code ---------- */

function installHost() {
  core.setHost({
    lang: () => lang,
    t,
    isGM: () => (user?.role ?? 0) >= GM_ROLE,
    allMaps: () => maps,
    setAllMaps: all => saveMaps(all),
    notify: (type, msg) => toast(type, msg),
    confirm: (title, html) => modal(title, html, [
      { label: t("Delete"), cls: "danger", value: () => true },
      { label: t("Web.Cancel"), value: () => false }
    ]),
    prompt: (title, html, label, read) => modal(title, html, [
      { label, value: form => read(form) },
      { label: t("Web.Cancel"), value: () => null }
    ]),
    enrich: html => html.replace(/@UUID\[[^\]]+\]\{([^}]*)\}/g, "<b>$1</b>").replace(/@UUID\[[^\]]+\]/g, ""),
    dropDoc: async () => null,
    linkName: uuid => docNames.get(uuid) ?? t("Web.LinkedInFoundry"),
    actorChoices: () => actorChoices,
    ownsAny: () => true,
    journalList: () => [],
    openLink: () => toast("info", t("Web.LinksOnlyInFoundry")),
    pickImage: async () => null,
    uploadImage,
    download: (text, mime, name) => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([text], { type: mime }));
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    },
    url: path => (!path || /^(https?:|data:|blob:|\/)/.test(path) ? path : ROOT + path),
    features: { scenes: false, links: false },
    createScene: async () => null,
    snapshot: async () => null,
    openEditor: () => null,
    broadcastView: () => null,
    editorUrl: id => `${location.pathname}${id ? `#${id}` : ""}`
  });
}

/* ---------- UI: login ---------- */

async function showLogin(message) {
  const data = await emit("getJoinData");
  world = data?.world ?? world;
  const active = new Set(data?.activeUsers ?? []);
  const users = (data?.users ?? []).filter(u => u.role >= GM_ROLE).map(u => Object.assign({}, u, { active: active.has(u._id) }));
  $("#imaps-app").innerHTML = `
    <div class="imaps-login">
      <form>
        <h1><i class="fa-solid fa-map-location-dot"></i> ${esc(t("Title"))}</h1>
        <p class="imaps-world">${esc(world?.title ?? "")}</p>
        ${message ? `<p class="imaps-error">${esc(message)}</p>` : ""}
        <label>${esc(t("Web.User"))}
          <select name="userid" required>
            <option value=""></option>
            ${users.map(u => `<option value="${u._id}">${esc(u.name)}${u.active ? ` (${esc(t("Web.InGame"))})` : ""}</option>`).join("")}
          </select></label>
        <label>${esc(t("Web.Password"))}<input type="password" name="password" autocomplete="current-password"></label>
        <button type="submit"><i class="fa-solid fa-right-to-bracket"></i> ${esc(t("Web.Login"))}</button>
        <p class="hint">${esc(t("Web.LoginHint"))}</p>
      </form>
    </div>`;
  $(".imaps-login form").addEventListener("submit", async ev => {
    ev.preventDefault();
    const form = ev.currentTarget;
    const body = { action: "join", userid: form.elements.userid.value, password: form.elements.password.value };
    if (!body.userid) return;
    try {
      const res = await fetch(`${ROOT}join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      const text = await res.text();
      let json = {};
      try {
        json = JSON.parse(text);
      } catch {
        json = { message: text };
      }
      if (!res.ok || json.status === "failed" || json.error) {
        const code = String(json.message ?? json.error ?? res.statusText);
        const known = { "JOIN.ErrorInvalidPassword": "Web.BadPassword", "JOIN.ErrorUserDoesNotExist": "Web.NoSuchUser", "JOIN.ErrorBanned": "Web.Banned" };
        throw new Error(known[code] ? t(known[code]) : code);
      }
      await start();
    } catch (err) {
      showLogin(t("Web.LoginFailed", { error: err.message }));
    }
  });
}

/* ---------- UI: main page ---------- */

function renderShell() {
  $("#imaps-app").innerHTML = `
    <header class="imaps-top">
      <button type="button" class="imaps-icon-btn" data-act="toggle-list" title="${esc(t("Web.Maps"))}"><i class="fa-solid fa-bars"></i></button>
      <h1><i class="fa-solid fa-map-location-dot"></i> ${esc(t("Title"))}</h1>
      <span class="imaps-map-title"></span>
      <span class="imaps-spacer"></span>
      <span class="imaps-world">${esc(world?.title ?? "")}</span>
      <span class="imaps-user"><i class="fa-solid fa-user"></i> ${esc(user?.name ?? "")}</span>
      <span id="imaps-status" title="${esc(t("Web.Connected"))}"><i class="fa-solid fa-circle"></i></span>
      <a class="imaps-icon-btn" href="${ROOT}game" target="_blank" title="${esc(t("Web.OpenFoundry"))}"><i class="fa-solid fa-dice-d20"></i></a>
    </header>
    <div class="imaps-body">
      <aside class="imaps-maplist"></aside>
      <main id="imaps-editor-root"><div class="imaps-placeholder">${esc(t("Web.ChooseMap"))}</div></main>
    </div>`;
  $(".imaps-top").addEventListener("click", ev => {
    if (ev.target.closest('[data-act="toggle-list"]')) document.body.classList.toggle("imaps-list-hidden");
  });
  $(".imaps-maplist").addEventListener("click", onListClick);
  renderList();
}

function renderList() {
  const box = $(".imaps-maplist");
  if (!box) return;
  const gm = (user?.role ?? 0) >= GM_ROLE;
  const list = core.listMaps();
  box.innerHTML = `
    ${gm ? `<div class="imaps-list-actions">
      <button type="button" data-act="new"><i class="fa-solid fa-plus"></i> ${esc(t("NewMap"))}</button>
      <button type="button" data-act="import"><i class="fa-solid fa-file-import"></i> ${esc(t("Import"))}</button>
    </div>` : ""}
    <ol>${list.map(m => {
      const count = (m.layers ?? []).reduce((s, l) => s + (l.features?.length ?? 0), 0);
      return `<li data-map="${m.id}" class="${m.id === currentId ? "active" : ""}">
        <a data-act="open"><i class="${m.kind === "image" ? "fa-solid fa-image" : "fa-solid fa-earth-europe"}"></i>
          <span>${esc(m.name)}</span></a>
        <small>${count} <i class="fa-solid fa-location-dot"></i>${gm ? ` <i class="fa-solid ${m.shared ? "fa-users" : "fa-user-secret"}" title="${esc(m.shared ? t("SharedWithPlayers") : t("GMOnly"))}"></i>` : ""}</small>
        ${gm ? `<span class="imaps-row-actions">
          <a data-act="duplicate" title="${esc(t("Duplicate"))}"><i class="fa-solid fa-copy"></i></a>
          <a data-act="delete" title="${esc(t("DeleteMap"))}"><i class="fa-solid fa-trash"></i></a></span>` : ""}
      </li>`;
    }).join("") || `<li class="muted">${esc(gm ? t("NoMapsGM") : t("NoMaps"))}</li>`}</ol>`;
  if (currentId && !maps[currentId]) openMap(null);
}

async function onListClick(ev) {
  const a = ev.target.closest("[data-act]");
  if (!a) return;
  const id = a.closest("[data-map]")?.dataset.map;
  switch (a.dataset.act) {
    case "open":
      return openMap(id);
    case "new": {
      const newId = await core.promptNewMap();
      return newId && openMap(newId);
    }
    case "import": {
      const newId = await core.importMapFile();
      return newId && openMap(newId);
    }
    case "duplicate": {
      const newId = await core.duplicateMap(id);
      return newId && openMap(newId);
    }
    case "delete":
      if (await core.confirmDeleteMap(id) && id === currentId) openMap(null);
  }
}

function openMap(id) {
  editor?.destroy();
  editor = null;
  currentId = id && maps[id] ? id : null;
  const root = $("#imaps-editor-root");
  if (!root) return;
  if (location.hash.slice(1) !== (currentId ?? "")) history.replaceState(null, "", currentId ? `#${currentId}` : location.pathname);
  if (!currentId) {
    root.innerHTML = `<div class="imaps-placeholder">${esc(t("Web.ChooseMap"))}</div>`;
    $(".imaps-map-title").textContent = "";
  } else {
    editor = new core.MapEditor(root, currentId, {
      onTitle: name => {
        $(".imaps-map-title").textContent = name;
        document.title = `${name} – ${t("Title")}`;
      }
    });
    editor.onGone = () => openMap(null);
  }
  renderList();
}

/* ---------- start ---------- */

async function start() {
  // Foundry hands out (and renews) the session cookie with its pages; a missing or stale cookie –
  // e.g. after the server restarted – gives the socket no session, so fetch a new one and retry once.
  // Only then: opening the join page logs a signed-in session out.
  let ok = false;
  for (let attempt = 0; attempt < 2 && !ok; attempt++) {
    try {
      if (attempt > 0 || !cookie("session")) await fetch(`${ROOT}join`, { credentials: "same-origin", cache: "no-store" });
      await connect();
      ok = !!session?.sessionId;
    } catch {
      ok = false;
    }
  }
  if (!ok) {
    $("#imaps-app").innerHTML = `<div class="imaps-login"><form><h1>${esc(t("Title"))}</h1><p class="imaps-error">${esc(t("Web.WorldOffline"))}</p></form></div>`;
    return;
  }
  if (!session?.userId) return showLogin();
  const joinData = await emit("getJoinData");
  world = joinData?.world ?? null;
  user = (await request("User", "get", { query: { _id: session.userId } }))?.[0] ?? null;
  if (!user) return showLogin();
  if ((user.role ?? 0) < GM_ROLE) return showLogin(t("Web.GMOnlyAccess"));
  await Promise.all([loadMaps(), loadActors()]);
  renderShell();
  setStatus(true);
  const wanted = location.hash.slice(1);
  if (wanted && maps[wanted]) openMap(wanted);
  else if (core.listMaps().length === 1) openMap(core.listMaps()[0].id);
}

async function init() {
  try {
    lang = JSON.parse(localStorage.getItem("core.language") ?? "null") || navigator.language?.slice(0, 2) || "en";
  } catch {
    lang = "en";
  }
  const base = location.pathname.replace(/[^/]*$/, "");
  strings = await fetch(`${base}lang/${lang}.json`).then(r => (r.ok ? r.json() : null)).catch(() => null);
  if (!strings) {
    lang = "en";
    strings = await fetch(`${base}lang/en.json`).then(r => r.json());
  }
  document.documentElement.lang = lang;
  loadCss(`${ROOT}fonts/fontawesome/css/all.min.css`);
  await loadScript(`${ROOT}scripts/socket.io.min.js`);
  core = await import("./main.js");
  installHost();
  window.addEventListener("hashchange", () => {
    const id = location.hash.slice(1);
    if (id !== (currentId ?? "") && user) openMap(id || null);
  });
  await start();
}

init();
