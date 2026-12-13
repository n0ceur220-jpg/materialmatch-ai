// MaterialMatch AI - browser side (core).
// Screens: Home, Library, Projects, Profile, and the tools (one at a time).
// Other features live in calc.js, weather.js, climate.js, prices.js, photo.js,
// projects.js, cat.js, account.js and pwa.js.
// All text from the AI is inserted with textContent (never innerHTML),
// so nothing the AI writes can break or inject into the page.

// ==================================================
// SMALL HELPERS
// ==================================================
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

// The original site only. A copy put up on another address shows a note pointing to the
// original instead of the app (the server checks the address too, see main.py).
const HOME_HOSTS = ["materialmatch-ai.onrender.com", "localhost", "127.0.0.1"];
const isOriginalSite = HOME_HOSTS.includes(location.hostname);
function showCopyNote() {
  const link = el("a", { href: "https://materialmatch-ai.onrender.com", text: "materialmatch-ai.onrender.com" });
  document.body.append(el("div", { class: "copy-note" },
    el("img", { class: "logo big", src: "/static/icons/favicon.svg", alt: "" }),
    el("h1", { text: "MaterialMatch AI" }),
    el("p", { text: "Бұл сайттың көшірмесі. Түпнұсқасы:" }),
    el("p", { text: "Это копия сайта. Оригинал:" }),
    el("p", { text: "This is a copy. The original:" }),
    el("p", {}, link)));
}

function store(key, value) {
  try {
    if (value === undefined) return localStorage.getItem(key);
    if (value === null) return localStorage.removeItem(key);
    localStorage.setItem(key, value);
  } catch { return null; }
}
function loadJSON(key, fallback) {
  try { return JSON.parse(store(key)) ?? fallback; } catch { return fallback; }
}
function saveJSON(key, value) { store(key, JSON.stringify(value)); }

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat(Infinity)) if (c != null && c !== false) node.append(c);
  return node;
}

function nowText() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

// Format numbers the local way (1 234,5 / 1,234.5).
function fmt(n, digits = 2) {
  const locale = { ru: "ru-RU", kk: "kk-KZ", en: "en-US" }[lang] || "kk-KZ";
  return Number(n).toLocaleString(locale, { maximumFractionDigits: digits });
}
// Same, with a real minus sign for temperatures: -31.2 -> "−31,2"
function num(n, digits = 1) { return fmt(n, digits).replace(/^-/, "−"); }
function formatMoney(value) {
  return `${fmt(value, 2)} ₸`;
}

// Jump to the top of the page without the smooth scroll (used when the screen changes).
function jumpTop() {
  const root = document.documentElement;
  root.style.scrollBehavior = "auto";
  window.scrollTo(0, 0);
  root.style.scrollBehavior = "";
}

// ==================================================
// LANGUAGE
// ==================================================
let lang = store("mm_lang");
const t = (path) => path.split(".").reduce((o, k) => (o ? o[k] : undefined), I18N[lang]) ?? path;
const errText = (err) => I18N[lang].errors[err?.message] || t("errors.generic");
const inLang = (text) => (text ? text[lang] || text.en : "");   // {en, ru, kk} -> current language

const langHooks = [];
const onLang = (fn) => langHooks.push(fn);

function applyLanguage() {
  document.documentElement.lang = lang;
  $("#lang-switch").value = lang;
  $$("[data-i18n]").forEach((n) => (n.textContent = t(n.dataset.i18n)));
  $$("[data-i18n-ph]").forEach((n) => (n.placeholder = t(n.dataset.i18nPh)));
  $$("[data-i18n-label]").forEach((n) => n.setAttribute("aria-label", t(n.dataset.i18nLabel)));
  $$("select[data-options]").forEach((sel) => {
    const keep = sel.selectedIndex;
    sel.replaceChildren(...t(sel.dataset.options).map((txt) => el("option", { value: txt, text: txt })));
    if (keep >= 0) sel.selectedIndex = keep;
    toggleOther(sel);
  });
  langHooks.forEach((fn) => fn());
}

function setLanguage(code) {
  lang = I18N[code] ? code : "kk";   // Kazakh is the default
  store("mm_lang", lang);
  $("#app").hidden = false;
  $("#cat-widget").hidden = false;
  applyLanguage();
  route();
}

// "Other" in a dropdown -> show a text box for a custom value.
function toggleOther(sel) {
  const other = $(`input[name="${sel.name}_other"]`);
  if (!other) return;
  const isOther = sel.selectedIndex === sel.options.length - 1;
  other.hidden = !isOther;
  other.required = isOther;
}

// ==================================================
// DARK / LIGHT THEME ("auto" follows the phone's or computer's setting)
// ==================================================
const lightQuery = matchMedia("(prefers-color-scheme: light)");
function themePick() {
  const v = store("mm_theme");
  return v === "dark" || v === "light" ? v : "auto";
}
function applyTheme() {
  const pick = themePick();
  const theme = pick === "auto" ? (lightQuery.matches ? "light" : "dark") : pick;
  document.documentElement.dataset.theme = theme;
  $$('meta[name="theme-color"]').forEach((m) => (m.content = theme === "dark" ? "#0a0a0b" : "#f2f2f5"));
  $("#theme-switch").checked = theme === "dark";   // the switch: moon = dark, sun = light
  $$("#theme-seg button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.themeSet === pick)));
}
function setTheme(pick) {
  store("mm_theme", pick === "dark" || pick === "light" ? pick : null);
  applyTheme();
}
$("#theme-switch").addEventListener("change", (e) => setTheme(e.target.checked ? "dark" : "light"));
lightQuery.addEventListener?.("change", () => { if (themePick() === "auto") applyTheme(); });

// ==================================================
// API + UI FEEDBACK
// ==================================================
async function api(path, body) {
  let res;
  try {
    res = await fetch(path, body
      ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
      : undefined);
  } catch {
    throw new Error("offline");   // no connection (e.g. the installed app opened without internet)
  }
  let data = null;
  try { data = await res.json(); } catch { /* no body */ }
  if (!res.ok) {
    const code = typeof data?.detail === "string" ? data.detail : res.status === 422 ? "required" : "generic";
    throw new Error(code);
  }
  return data;
}

// ==================================================
// LOTTIE ANIMATIONS (Bricky's dance + nap, the loading cat)
// The small lottie_light player (static/vendor) loads a moment after the page;
// the animations are static/anim/cat-*.json (made by tools/prepare_cat_animations.py).
// Until they're ready - or if they can't load - the drawn cat and a spinner are used.
// ==================================================
const lottieReady = new Promise((resolve) => {
  if (reduceMotion) return resolve(false);
  const start = () => {
    const script = el("script", { src: "/static/vendor/lottie_light.min.js" });
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.head.append(script);
  };
  if (document.readyState === "complete") setTimeout(start, 400);
  else addEventListener("load", () => setTimeout(start, 400), { once: true });
});

const animFiles = {};
function animData(name) {
  animFiles[name] ??= fetch(`/static/anim/cat-${name}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return animFiles[name];
}
lottieReady.then((ok) => ok && animData("loader"));   // have the loading cat ready before it's needed

// Play animation `name` inside `box`. Resolves to the animation, or null if it isn't available.
// view = which part of the animation to show ("x y width height"), fit = how it fits the box.
async function playLottie(box, name, { view, fit = "xMidYMid meet", autoplay = true } = {}) {
  if (!(await lottieReady)) return null;
  const data = await animData(name);
  if (!data || !box.isConnected) return null;
  const anim = lottie.loadAnimation({
    container: box, renderer: "svg", loop: true, autoplay,
    animationData: structuredClone(data),
    rendererSettings: { viewBoxSize: view, preserveAspectRatio: fit },
  });
  if (!anim.isLoaded) await new Promise((done) => anim.addEventListener("DOMLoaded", done));
  return anim;
}

// A small spot that shows the curled-up loading cat (a spinner until it's loaded).
// Returns the spot; call spot.stop() when it's no longer needed.
function catLoader(size = "") {
  const spot = el("span", { class: `loader-cat ${size}`.trim() }, el("span", { class: "spinner" }));
  let anim = null, stopped = false;
  playLottie(spot, "loader").then((a) => {
    if (!a) return;
    if (stopped || !spot.isConnected) return a.destroy();
    anim = a;
    spot.querySelector(".spinner")?.remove();
  });
  spot.stop = () => { stopped = true; anim?.destroy(); };
  return spot;
}

function showLoading(box) {
  const msgs = I18N[lang].loadingMsgs || [t("loading")];
  let i = Math.floor(Math.random() * msgs.length);
  const msg = el("span", { class: "loading-msg", text: msgs[i] });
  const spot = catLoader();
  box.classList.remove("flash");
  box.replaceChildren(el("div", { class: "loading-card", role: "status" },
    spot,
    el("div", { class: "loading-text" }, el("strong", { text: t("loadingTitle") }), msg, el("span", { class: "loading-bar" }))));
  // swap the message every 1.6 s while it's on screen; stop the cat once the answer replaces it
  const timer = setInterval(() => {
    if (!msg.isConnected) { clearInterval(timer); spot.stop(); return; }
    i = (i + 1) % msgs.length;
    msg.textContent = msgs[i];
  }, 1600);
}
function showError(box, err) {
  box.replaceChildren(el("p", { class: "error", text: errText(err) }));
  revealResult(box);
}

// Bring a finished answer into view (the professor's "scroll to it when the task is done"),
// then give it a short red glow so the eye finds it.
function revealResult(box) {
  if (!box || !box.isConnected) return;
  requestAnimationFrame(() => {
    if (!box.offsetParent) return;   // its tool isn't open any more
    const bars = ($(".appbar")?.offsetHeight || 0) + ($("#view-tool:not([hidden]) .tool-bar")?.offsetHeight || 0) + 14;
    const top = box.getBoundingClientRect().top;
    if (top < bars || top > window.innerHeight * 0.5) {
      window.scrollTo({ top: Math.max(0, scrollY + top - bars), behavior: reduceMotion ? "auto" : "smooth" });
    }
    box.classList.remove("flash");
    void box.offsetWidth;   // restart the glow animation
    box.classList.add("flash");
  });
}

// Disable a button while waiting (and let the cat show it's thinking).
async function busy(button, fn) {
  button.disabled = true;
  button.setAttribute("aria-busy", "true");
  document.dispatchEvent(new CustomEvent("ai-busy", { detail: true }));
  try { await fn(); } finally {
    button.disabled = false;
    button.removeAttribute("aria-busy");
    document.dispatchEvent(new CustomEvent("ai-busy", { detail: false }));
  }
}

// Line icons for things made in code (24 x 24, strokes; fixed shapes from this file only).
const ICONS = {
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  // the tools (as in the design)
  select: '<path d="M5 3.5 19 11l-6.2 1.6L10 19Z"/><path d="m12.8 12.6 4.7 4.9"/>',
  analogs: '<path d="M12 4.5 20.5 19.5h-17Z"/>',
  compare: '<circle cx="9" cy="12" r="5.8"/><circle cx="15" cy="12" r="5.8"/>',
  climate: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5V5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/>',
  calc: '<rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M8.5 7.5h7"/><path d="M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 16h.01M12 16h.01M15.5 16h.01"/>',
  estimate: '<path d="M7 3h7.5L19 7.5V21H7Z"/><path d="M14.5 3v4.5H19"/><path d="M9.8 12h6.4M9.8 16h6.4"/>',
  photo: '<path d="M4 8h3.2l1.8-3h6l1.8 3H20v11H4V8Z"/><circle cx="12" cy="13.5" r="3.5"/>',
  prices: '<path d="M3 12V4h8l10 10-8 8L3 12Z"/><circle cx="7.5" cy="8.5" r="1.5"/>',
  // the four main screens
  home: '<path d="M4 10.5 12 4l8 6.5V20h-5.5v-5.5h-5V20H4Z"/>',
  projects: '<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2.5h8.5A1.5 1.5 0 0 1 21 9v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5Z"/>',
  library: '<rect x="4" y="3.5" width="16" height="17" rx="2"/><path d="M12 3.5v17M7.5 8h1.5M7.5 12h1.5M15 8h1.5M15 12h1.5"/>',
  profile: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20c1.4-3.6 4.2-5.5 7.5-5.5s6.1 1.9 7.5 5.5"/>',
  // small things
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  scan: '<path d="M4 8.5V6a2 2 0 0 1 2-2h2.5M15.5 4H18a2 2 0 0 1 2 2v2.5M20 15.5V18a2 2 0 0 1-2 2h-2.5M8.5 20H6a2 2 0 0 1-2-2v-2.5"/><circle cx="12" cy="12" r="3"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5V5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z"/>',
  dots: '<circle cx="6" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="18" cy="12" r="1.4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  pin: '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  chat: '<path d="M4 5.5h16v10H9l-5 4Z"/>',
};
function icon(name, cls = "ico") {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", cls);
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = ICONS[name] || "";   // fixed shapes from this file, never text from users or the AI
  return svg;
}

// "Island" notification: drops in from the top, then slides away.
function toast(text) {
  const box = $("#toast");
  box.textContent = text;
  box.classList.remove("out");
  box.style.animation = "none";
  void box.offsetWidth;   // restart the drop-in for a new message
  box.style.animation = "";
  box.hidden = false;
  clearTimeout(toast.timer);
  clearTimeout(toast.hide);
  toast.timer = setTimeout(() => {
    box.classList.add("out");
    toast.hide = setTimeout(() => (box.hidden = true), 320);
  }, 3000);
}

// ==================================================
// PROJECT STORE
// Everything the user does is saved into the "current project".
// Not signed in: kept in this browser. Signed in (account.js): kept in this
// browser per account AND copied to the account in the cloud automatically.
// ==================================================
const projectHooks = [];
const onProjectChange = (fn) => projectHooks.push(fn);

let projectSpace = "";   // "" = this browser; otherwise the signed-in account's id (account.js)
const projectsKey = () => (projectSpace ? `mm_projects_${projectSpace}` : "mm_projects");
const currentKey = () => (projectSpace ? `mm_current_${projectSpace}` : "mm_current");

function setProjectSpace(id) {
  projectSpace = id || "";
  projectHooks.forEach((fn) => fn());
}

function listProjects() {
  const list = loadJSON(projectsKey(), []);
  return Array.isArray(list) ? list : [];
}
// quiet = don't tell account.js (used when it saves what came from the cloud)
function saveProjects(list, quiet = false) {
  saveJSON(projectsKey(), list);
  if (!quiet) document.dispatchEvent(new CustomEvent("projects-saved"));
}

function blankProject(name) {
  return {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
    name: name || `${t("projects.newName")} ${nowText().slice(0, 10)}`,
    created: nowText(), updated: nowText(),
    selection: null, chosen: [], calcs: [], estimates: [], photos: [], climate: [],
  };
}

const isEmptyProject = (x) => !x.selection && !x.chosen?.length && !x.calcs?.length && !x.estimates?.length && !x.photos?.length && !x.climate?.length;

function createProject(base) {
  const p = { ...blankProject(), ...(base || {}) };
  if (base) { p.id = blankProject().id; p.updated = nowText(); }
  // Drop untouched empty projects so the list doesn't fill up with blanks.
  saveProjects([p, ...listProjects().filter((x) => !isEmptyProject(x))]);
  store(currentKey(), p.id);
  projectHooks.forEach((fn) => fn());
  return p;
}

function getCurrent() {
  const list = listProjects();
  const p = list.find((x) => x.id === store(currentKey()));
  if (p) return p;
  if (list.length) { store(currentKey(), list[0].id); return list[0]; }
  // First run: create a project (and bring over the old history, if any).
  const fresh = blankProject();
  if (!projectSpace) {
    const old = loadJSON("mm_history", []);
    if (Array.isArray(old)) fresh.chosen = old.map((h) => ({ material: h.material, date: h.date }));
  }
  saveProjects([fresh]);
  store(currentKey(), fresh.id);
  return fresh;
}

function updateCurrent(change) {
  const current = getCurrent();
  const list = listProjects();
  const i = list.findIndex((x) => x.id === current.id);
  change(list[i]);
  list[i].updated = nowText();
  list.unshift(list.splice(i, 1)[0]);   // most recently changed first
  saveProjects(list);
  projectHooks.forEach((fn) => fn());
}

function setCurrent(id) {
  store(currentKey(), id);
  projectHooks.forEach((fn) => fn());
}

function deleteProject(id) {
  if (!confirm(t("projects.confirmDelete"))) return false;
  const list = listProjects().filter((x) => x.id !== id);
  saveProjects(list);
  if (store(currentKey()) === id) store(currentKey(), list[0]?.id ?? null);
  projectHooks.forEach((fn) => fn());
  return true;
}

// ==================================================
// SCREENS + ADDRESS (#home, #library, #projects, #profile, #tool/<name>)
// Every screen has its own address, so the phone's back button works.
// ==================================================
const NAV = ["home", "projects", "library", "profile"];
const TOOLS = ["select", "analogs", "compare", "climate", "calc", "estimate", "photo", "prices"];
let currentView = "home";
let currentTab = "select";   // the tool that is open (or was last open)
let routedHash = null;

const viewHooks = {};
const onView = (name, fn) => (viewHooks[name] = fn);
const tabHooks = {};
const onTab = (name, fn) => (tabHooks[name] = fn);

function parseHash() {
  const h = decodeURIComponent(location.hash.slice(1));
  if (/^p=[zj]/.test(h)) return { view: "projects" };   // a shared project link (projects.js)
  if (h.startsWith("tool/")) {
    const tool = h.slice(5);
    return TOOLS.includes(tool) ? { view: "tool", tool } : { view: "home" };
  }
  return NAV.includes(h) ? { view: h } : { view: "home" };
}

function route() {
  routedHash = location.hash;
  const r = parseHash();
  showViewNow(r.view, r.tool);
}
window.addEventListener("hashchange", () => { if (location.hash !== routedHash && !$("#app").hidden) route(); });

function go(hash) {
  if (location.hash !== hash) location.hash = hash;
  route();
}
function showView(name) { go(`#${name}`); }
function showTab(name) { go(`#tool/${name}`); }

function showViewNow(view, tool) {
  const changed = view !== currentView || (view === "tool" && tool && tool !== currentTab);
  currentView = view;
  $$("#main > .view").forEach((v) => (v.hidden = v.id !== `view-${view}`));
  if (view === "tool") openTool(tool || currentTab);
  markNav();
  viewHooks[view]?.();
  if (changed) jumpTop();
}

function openTool(name) {
  currentTab = TOOLS.includes(name) ? name : "select";
  $$("#tabs button").forEach((b) => {
    const on = b.dataset.tab === currentTab;
    b.classList.toggle("active", on);
    if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  });
  $$("#view-tool .panel").forEach((p) => (p.hidden = p.id !== `tab-${currentTab}`));
  loadPanelPhoto($(`#tab-${currentTab} .panel-head`));
  tabHooks[currentTab]?.();
  requestAnimationFrame(() => moveTabIndicator(true));
}

// The four main screens: in the top bar on computers, the bottom bar on phones.
function renderNav() {
  $$("[data-nav]").forEach((nav) => nav.replaceChildren(...NAV.map((id) =>
    el("a", { href: `#${id}`, "data-view": id }, icon(id), el("span", { text: t(`nav.${id}`) })))));
  markNav();
}
function markNav() {
  const active = currentView === "tool" ? "home" : currentView;   // the tools are opened from Home
  $$("[data-nav] a").forEach((a) => {
    if (a.dataset.view === active) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
}

// The bar of tools at the top of every tool.
function renderTabs() {
  const tabs = $("#tabs");
  $$("button", tabs).forEach((b) => b.remove());
  tabs.append(...TOOLS.map((id) => el("button", { type: "button", "data-tab": id, class: id === currentTab ? "active" : null },
    icon(id), el("span", { text: t(`nav.${id}`) }))));
  requestAnimationFrame(() => moveTabIndicator());
}
$("#tabs").addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-tab]");
  if (btn) showTab(btn.dataset.tab);
});

// The red block behind the active tool. It slides to the new tool (CSS transition,
// switched on after the first placement so it doesn't fly in when the page opens).
function moveTabIndicator(scroll = false) {
  const active = $("#tabs button.active");
  if (!active || !active.offsetWidth) return;
  const bar = $("#tab-indicator");
  bar.style.transform = `translateX(${active.offsetLeft}px)`;
  bar.style.width = `${active.offsetWidth}px`;
  if (!bar.classList.contains("ready")) requestAnimationFrame(() => bar.classList.add("ready"));
  if (!scroll) return;
  // keep the newly opened tool visible inside the (sideways scrolling) bar
  const tabs = $("#tabs");
  if (active.offsetLeft < tabs.scrollLeft || active.offsetLeft + active.offsetWidth > tabs.scrollLeft + tabs.clientWidth) {
    tabs.scrollTo({ left: active.offsetLeft - 24, behavior: reduceMotion ? "auto" : "smooth" });
  }
}
// Labels change width when the window resizes or a font finishes loading - re-measure.
window.addEventListener("resize", () => moveTabIndicator());
document.fonts?.ready.then(() => moveTabIndicator());
document.fonts?.addEventListener?.("loadingdone", () => moveTabIndicator());

// ==================================================
// TOOL PHOTO BANNERS + "HOW IT WORKS" CARDS
// ==================================================
// Each tool's banner shows a real material photo (data-photo = what to show), tinted red.
// Loaded the first time the tool is opened.
function loadPanelPhoto(head) {
  if (!head || !head.dataset.photo || head.dataset.loaded) return;
  head.dataset.loaded = "1";
  fetchImage(head.dataset.photo).then((img) => {
    if (!img) return;
    const pic = el("img", { class: "ph-img", src: img.url, alt: "", referrerpolicy: "no-referrer" });
    pic.onload = () => pic.classList.add("loaded");
    head.prepend(pic);
    head.append(el("a", { class: "ph-credit", href: img.page, target: "_blank", rel: "noopener" },
      el("span", { "data-i18n": "photoBy", text: t("photoBy") }),
      `: ${img.credit}${img.license ? " · " + img.license : ""}`));
  });
}

// Steps for each tool come from i18n.js (how.select, how.analogs, ...).
function renderAsides() {
  $$(".panel-aside[data-how]").forEach((box) => {
    const steps = t(`how.${box.dataset.how}`);
    if (!Array.isArray(steps)) return;
    box.replaceChildren(
      el("p", { class: "aside-title", text: t("how.title") }),
      el("ol", { class: "steps" }, steps.map((s, i) =>
        el("li", {}, el("span", { class: "step-n", text: String(i + 1) }), el("span", { text: s })))),
      el("button", { class: "btn ghost aside-ask ask-cat", type: "button" },
        el("img", { src: "/static/icons/bricky.svg", alt: "" }), el("span", { text: t("how.ask") })),
    );
  });
}

// ==================================================
// HOME: projects to continue, the tools, quick tools
// ==================================================
// A photo for a project card: the first suggested material, else the building type.
const BUILDING_PHOTOS = ["school building", "apartment building", "office building", "public building", "modern building"];
const SPARE_PHOTOS = ["modern office building", "residential complex", "brick house", "concrete building", "glass building facade"];
function projectPhotoQuery(p) {
  const b = p.selection?.project?.building;
  if (b) {
    for (const code of Object.keys(I18N)) {
      const i = I18N[code].select.buildings.indexOf(b);
      if (i >= 0) return BUILDING_PHOTOS[i];
    }
  }
  const q = p.selection?.options?.find((o) => o.image_query)?.image_query;
  if (q) return q;
  const n = [...p.id].reduce((s, c) => s + c.charCodeAt(0), 0);
  return SPARE_PHOTOS[n % SPARE_PHOTOS.length];
}

function projectTile(p, isCurrent, i) {
  const img = el("img", { alt: "", referrerpolicy: "no-referrer", loading: "lazy" });
  fetchImage(projectPhotoQuery(p)).then((pic) => {
    if (!pic) return;
    img.onload = () => img.classList.add("loaded");
    img.src = pic.url;
  });
  const menu = el("button", { type: "button", class: "pt-menu", "aria-label": `${t("home.menu")}: ${p.name}`, "aria-haspopup": "true", "aria-expanded": "false" }, icon("dots"));
  const tile = el("article", { class: "proj-tile" + (isCurrent ? " current" : ""), style: `--i:${i}` },
    img,
    el("button", { type: "button", class: "pt-open", "aria-label": `${t("home.open")}: ${p.name}`, onclick: () => openProject(p.id) }),
    el("div", { class: "pt-text" }, el("strong", { text: p.name }), el("span", { text: `${t("projects.updated")}: ${(p.updated || "").slice(0, 10)}` })),
    menu);
  menu.addEventListener("click", (e) => { e.stopPropagation(); toggleTileMenu(tile, p, menu); });
  return tile;
}

function toggleTileMenu(tile, p, btn) {
  const wasOpen = !!tile.querySelector(".pt-pop");
  closeTileMenus();
  if (wasOpen) return;
  btn.setAttribute("aria-expanded", "true");
  tile.append(el("div", { class: "pt-pop", role: "menu" },
    el("button", { type: "button", role: "menuitem", text: t("home.open"), onclick: () => openProject(p.id) }),
    el("button", { type: "button", role: "menuitem", text: t("projects.shareShort"), onclick: () => { closeTileMenus(); shareProject(p); } }),
    el("button", { type: "button", role: "menuitem", class: "danger", text: t("projects.delete"), onclick: () => { closeTileMenus(); deleteProject(p.id); } })));
}
function closeTileMenus() {
  $$(".pt-pop").forEach((m) => m.remove());
  $$('.pt-menu[aria-expanded="true"]').forEach((b) => b.setAttribute("aria-expanded", "false"));
}
document.addEventListener("click", (e) => { if (!e.target.closest(".pt-pop, .pt-menu")) closeTileMenus(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeTileMenus(); });

function openProject(id) {
  setCurrent(id);
  showView("projects");
}

function newProjectTile(first) {
  return el("button", { type: "button", class: "proj-tile new", onclick: () => { createProject(); showTab("select"); } },
    el("span", { class: "plus" }, icon("plus")),
    el("strong", { text: t(first ? "home.start" : "projects.newProject") }),
    first ? el("span", { text: t("home.startText") }) : null);
}

function renderContinue() {
  const current = getCurrent();
  const list = listProjects().filter((p) => !isEmptyProject(p));
  list.sort((a, b) => (a.id === current.id ? -1 : b.id === current.id ? 1 : 0));   // the current one first
  const tiles = list.slice(0, 8).map((p, i) => projectTile(p, p.id === current.id, i));
  tiles.push(newProjectTile(!list.length));
  $("#continue-track").replaceChildren(...tiles);
  requestAnimationFrame(updateCarButtons);
}
function updateCarButtons() {
  const tr = $("#continue-track");
  $(".car-btn.prev").disabled = tr.scrollLeft < 8;
  $(".car-btn.next").disabled = tr.scrollLeft + tr.clientWidth >= tr.scrollWidth - 8;
}
$$(".car-btn").forEach((b) => b.addEventListener("click", () => {
  const tr = $("#continue-track");
  tr.scrollBy({ left: Number(b.dataset.car) * tr.clientWidth * 0.8, behavior: reduceMotion ? "auto" : "smooth" });
}));
$("#continue-track").addEventListener("scroll", updateCarButtons, { passive: true });
window.addEventListener("resize", updateCarButtons);

function renderToolGrid() {
  $("#tool-grid").replaceChildren(...TOOLS.map((id, i) => el("a", { class: "tool-tile", href: `#tool/${id}`, style: `--i:${i}` },
    icon(id), el("strong", { text: t(`nav.${id}`) }), el("small", { text: t(`tools.${id}`) }))));
}

function renderHome() {
  renderContinue();
  renderToolGrid();
  if (typeof renderHomeWeather === "function") renderHomeWeather();
}
onView("home", renderHome);
onProjectChange(() => { if (currentView === "home") renderContinue(); });

// ==================================================
// SEARCH: tools, materials, projects and towns. Enter with no match asks Bricky.
// ==================================================
function searchItems() {
  const items = [];
  TOOLS.forEach((id) => items.push({ group: "tools", icon: id, label: t(`nav.${id}`), hint: t(`tools.${id}`),
    words: `${t(`nav.${id}`)} ${t(`tools.${id}`)}`, go: () => showTab(id) }));
  MATERIAL_CATEGORIES.forEach((c) => c.items.forEach((x) => items.push({ group: "materials", icon: "library",
    label: inLang(x.name), hint: inLang(c.title), words: `${x.name.en} ${x.name.ru} ${x.name.kk}`, go: () => openMaterial(c.key, x.id) })));
  listProjects().filter((p) => !isEmptyProject(p)).forEach((p) => items.push({ group: "projects", icon: "projects",
    label: p.name, hint: (p.updated || "").slice(0, 10), words: p.name, go: () => openProject(p.id) }));
  if (typeof climateCities !== "undefined") climateCities.forEach((c) => items.push({ group: "cities", icon: "pin",
    label: inLang(c.name), hint: inLang(c.region), words: `${c.name.en} ${c.name.ru} ${c.name.kk}`, go: () => openCity(c.id) }));
  return items;
}

function searchMatches(q) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const scored = [];
  for (const item of searchItems()) {
    const hay = `${item.label} ${item.words}`.toLowerCase();
    if (!words.every((w) => hay.includes(w))) continue;
    const label = item.label.toLowerCase();
    scored.push({ item, score: label.startsWith(words[0]) ? 0 : label.includes(words[0]) ? 1 : 2 });
  }
  scored.sort((a, b) => a.score - b.score);
  const perGroup = {};
  return scored.filter(({ item }) => (perGroup[item.group] = (perGroup[item.group] || 0) + 1) <= 5).map((s) => s.item).slice(0, 14);
}

function setupSearch(form) {
  const input = el("input", { type: "search", name: "q", maxlength: 120, enterkeyhint: "search", autocomplete: "off",
    role: "combobox", "aria-expanded": "false", "aria-autocomplete": "list", "data-i18n-ph": "search.placeholder", "data-i18n-label": "search.label" });
  const scan = el("button", { type: "button", class: "scan-btn", "data-i18n-label": "search.scan" }, icon("scan"));
  const results = el("div", { class: "search-results", role: "listbox", hidden: true });
  form.replaceChildren(el("div", { class: "search-box" }, icon("search"), input, scan), results);
  let found = [], active = -1;

  const close = () => { results.hidden = true; input.setAttribute("aria-expanded", "false"); active = -1; };
  const pick = (item) => { close(); input.value = ""; input.blur(); item.go(); };
  const draw = () => {
    const q = input.value.trim();
    if (!q) return close();
    found = searchMatches(q);
    active = -1;
    const rows = [];
    let group = null;
    found.forEach((item, i) => {
      if (item.group !== group) { group = item.group; rows.push(el("div", { class: "sr-group", text: t(`search.${group}`) })); }
      rows.push(el("button", { type: "button", class: "sr-item", role: "option", "data-i": i, onclick: () => pick(item) },
        icon(item.icon), el("span", { text: item.label }), item.hint ? el("small", { text: item.hint }) : null));
    });
    rows.push(el("button", { type: "button", class: "sr-item", role: "option", onclick: () => { close(); input.value = ""; askCat(q); } },
      icon("chat"), el("span", { text: t("search.ask").replace("{q}", q) })));
    results.replaceChildren(...rows);
    results.hidden = false;
    input.setAttribute("aria-expanded", "true");
  };
  const mark = () => $$(".sr-item", results).forEach((b, i) => b.classList.toggle("active", i === active));

  input.addEventListener("input", draw);
  input.addEventListener("focus", () => { if (input.value.trim()) draw(); });
  input.addEventListener("keydown", (e) => {
    const n = $$(".sr-item", results).length;
    if (e.key === "ArrowDown" && n) { e.preventDefault(); active = (active + 1) % n; mark(); }
    else if (e.key === "ArrowUp" && n) { e.preventDefault(); active = (active - 1 + n) % n; mark(); }
    else if (e.key === "Escape") close();
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const q = input.value.trim();
    if (!q) return;
    const rows = $$(".sr-item", results);
    if (active >= 0 && rows[active]) rows[active].click();
    else if (found.length) pick(found[0]);
    else { close(); input.value = ""; askCat(q); }
  });
  // the scan button opens the photo tool and the camera / file picker straight away
  scan.addEventListener("click", () => { close(); showTab("photo"); $("#photo-form input[type=file]").click(); });
  document.addEventListener("click", (e) => { if (!form.contains(e.target)) close(); });
}

// ==================================================
// LIBRARY: material categories (static/materials.js)
// Six tiles with a photo. A tile opens the list of its types (names only);
// picking a type shows what it is, where it's used, its price level and
// buttons to find analogs, check it against a city's climate or ask Bricky.
// ==================================================
let openCat = null;    // key of the open category, or null
let openType = null;   // id of the picked type in it

// "11 types" / "11 видов" / "11 түр" (Russian has several plural forms).
function typesCount(n) {
  const forms = t("cats.typeForms");
  const rule = new Intl.PluralRules({ ru: "ru-RU", kk: "kk-KZ", en: "en-US" }[lang] || "en-US").select(n);
  return `${n} ${forms[rule] || forms.other}`;
}

function renderLibrary() {
  $("#hero-tiles").replaceChildren(...MATERIAL_CATEGORIES.map((c, i) => {
    const photo = el("span", { class: "tile-img" });
    const tile = el("button", { class: "tile", type: "button", "data-cat": c.key, style: `--i:${i}`,
      "aria-expanded": String(openCat === c.key), "aria-controls": "cat-panel" },
      photo,
      el("span", { class: "tile-body" },
        el("span", { class: "tile-name", text: t(`tiles.${c.key}`) }),
        el("span", { class: "tile-count", text: typesCount(c.items.length) })));
    fetchImage(c.q).then((img) => {
      if (!img) return;
      const pic = el("img", { src: img.url, alt: "", referrerpolicy: "no-referrer" });
      pic.onload = () => pic.classList.add("loaded");
      photo.append(pic);
      tile.title = `${t("photoBy")}: ${img.credit}${img.license ? " · " + img.license : ""}`;
    });
    tile.addEventListener("click", () => toggleCategory(c.key));
    return tile;
  }));
  renderCategory();
}

function toggleCategory(key) {
  openCat = openCat === key ? null : key;
  openType = null;
  $$("#hero-tiles .tile").forEach((b) => b.setAttribute("aria-expanded", String(b.dataset.cat === openCat)));
  renderCategory();
  if (openCat) $("#cat-panel").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "nearest" });
}

// From search: open the library at one material type.
function openMaterial(catKey, typeId) {
  showView("library");
  openCat = catKey;
  openType = typeId;
  $$("#hero-tiles .tile").forEach((b) => b.setAttribute("aria-expanded", String(b.dataset.cat === openCat)));
  renderCategory();
  requestAnimationFrame(() => $("#cat-panel").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" }));
}

function renderCategory() {
  const box = $("#cat-panel");
  const c = MATERIAL_CATEGORIES.find((x) => x.key === openCat);
  box.hidden = !c;
  if (!c) { box.replaceChildren(); return; }
  const item = c.items.find((x) => x.id === openType) || c.items[0];
  openType = item.id;
  box.replaceChildren(
    el("div", { class: "cat-panel-head" },
      el("div", {},
        el("h3", { id: "cat-panel-title", text: inLang(c.title) }),
        el("p", { class: "muted small", text: `${typesCount(c.items.length)}. ${inLang(c.desc)}` })),
      el("button", { class: "ghost small icon-btn", type: "button", "aria-label": t("cats.close"), title: t("cats.close"),
        onclick: () => { toggleCategory(c.key); $(`#hero-tiles .tile[data-cat="${c.key}"]`).focus(); } }, icon("close"))),
    el("div", { class: "cat-panel-body" },
      el("ul", { class: "type-list" }, c.items.map((x) => el("li", {},
        el("button", { class: "type-btn", type: "button", "data-type": x.id, "aria-pressed": String(x.id === item.id),
          "aria-controls": "type-detail", text: inLang(x.name), onclick: () => pickType(c, x) })))),
      el("div", { class: "type-detail", id: "type-detail", "aria-live": "polite" })));
  renderTypeDetail(item);
}

function pickType(c, item) {
  openType = item.id;
  $$("#cat-panel .type-btn").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.type === item.id)));
  renderTypeDetail(item);
  // on narrow screens the details sit under the list: bring them into view
  if (matchMedia("(max-width: 900px)").matches) $("#type-detail").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "nearest" });
}

function renderTypeDetail(item) {
  const name = inLang(item.name);
  $("#type-detail").replaceChildren(
    el("h4", { text: name }),
    el("p", { text: inLang(item.desc) }),
    el("dl", { class: "type-meta" },
      el("dt", { text: t("cats.usedFor") }),
      el("dd", {}, item.tags.map((tag) => el("span", { class: "tag", text: inLang(MATERIAL_TAGS[tag]) }))),
      el("dt", { text: t("cats.price") }),
      el("dd", {},
        el("span", { class: "price", "aria-hidden": "true" }, "₸".repeat(item.price), el("span", { class: "off", text: "₸".repeat(3 - item.price) })),
        el("span", { text: t(`cats.price${item.price}`) }))),
    el("div", { class: "type-actions" },
      el("button", { class: "primary small", type: "button", text: t("cats.analogs"), onclick: () => typeToAnalogs(name) }),
      el("button", { class: "ghost small", type: "button", text: t("cats.climate"), onclick: () => typeToClimate(name) }),
      el("button", { class: "ghost small", type: "button", text: t("cats.ask"),
        onclick: () => askCat(t("cats.askText").replace("{name}", name)) })));
}

// "Find analogs": fill in the Analogs form with this type and open it.
function typeToAnalogs(name) {
  const f = $("#analogs-form");
  f.material.value = name;
  showTab("analogs");
  f.preferences.focus({ preventScroll: true });
}
onView("library", renderLibrary);

// ==================================================
// PROFILE: settings (the account card is drawn by account.js)
// ==================================================
function renderSettings() {
  $$("#lang-seg button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lang === lang)));
  $$("#theme-seg button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.themeSet === themePick())));
  $("#sources-list").replaceChildren(...t("profile.sourcesList").map((s) => el("li", { text: s })));
}
$("#lang-seg").addEventListener("click", (e) => { const b = e.target.closest("[data-lang]"); if (b) setLanguage(b.dataset.lang); });
$("#theme-seg").addEventListener("click", (e) => { const b = e.target.closest("[data-theme-set]"); if (b) setTheme(b.dataset.themeSet); });

// ==================================================
// RENDERING AI RESULTS
// ==================================================
function list(cls, items) {
  return items?.length ? el("ul", { class: cls }, items.map((i) => el("li", { text: i }))) : null;
}
function field(titleKey, value) {
  return value ? [el("div", { class: "field-title", text: t(titleKey) }), el("div", { text: value })] : null;
}

function optionCard(item, bestName, extra) {
  const isBest = bestName && item.name.toLowerCase() === bestName.toLowerCase();
  return el("article", { class: "option" + (isBest ? " best" : "") },
    item.image_query ? materialPhoto(item.image_query, item.name) : null,
    el("h3", {}, item.name, isBest ? el("span", { class: "badge", text: t("result.best") }) : null),
    item.description ? el("p", { text: item.description }) : null,
    field("result.differences", item.differences),
    item.pros?.length ? el("div", { class: "field-title", text: t("result.pros") }) : null,
    list("pros", item.pros),
    item.cons?.length ? el("div", { class: "field-title", text: t("result.cons") }) : null,
    list("cons", item.cons),
    field("result.why", item.why),
    field("result.when", item.when),
    extra || null,
  );
}

function bestSummary(best) {
  if (!best?.name) return null;
  return el("div", { class: "summary" },
    el("strong", { text: `${t("result.best")}: ${best.name}` }),
    best.reason ? el("div", { text: best.reason }) : null);
}

// ==================================================
// REAL MATERIAL PHOTOS (Wikimedia Commons via /api/image)
// ==================================================
const imageCache = new Map();

function fetchImage(query) {
  if (!imageCache.has(query)) {
    imageCache.set(query, fetch(`/api/image?q=${encodeURIComponent(query)}`)
      .then((r) => (r.ok ? r.json() : { image: null }))
      .then((d) => d.image)
      .catch(() => null));
  }
  return imageCache.get(query);
}

// A <figure> with the material photo (it fades in once loaded) and its author + licence.
function materialPhoto(query, alt) {
  const fig = el("figure", { class: "card-img" });
  fetchImage(query).then((img) => {
    if (!img) { fig.classList.add("none"); return; }
    const pic = el("img", { src: img.url, alt: alt || query, loading: "lazy", referrerpolicy: "no-referrer" });
    pic.onload = () => fig.classList.add("loaded");
    pic.onerror = () => fig.classList.add("none");
    fig.append(pic, el("figcaption", {},
      `${t("photoBy")}: `,
      el("a", { href: img.page, target: "_blank", rel: "noopener", text: img.credit }),
      img.license ? ` · ${img.license}` : ""));
  });
  return fig;
}

// ==================================================
// TOOL: MATERIAL SELECTION
// ==================================================
$("#select-form").addEventListener("change", (e) => {
  if (e.target.matches("select[data-options]")) toggleOther(e.target);
});

$("#select-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target;
  const box = $("#select-result");
  const pick = (name) => {
    const sel = f[name];
    const isOther = sel.selectedIndex === sel.options.length - 1;
    return isOther && f[name + "_other"].value.trim() ? f[name + "_other"].value.trim() : sel.value;
  };
  const project = {
    building: pick("building"),
    purpose: pick("purpose"),
    area: f.area.value.trim() || t("select.unknownArea"),
    budget: f.budget.value.trim() || t("select.unknownBudget"),
    appearance: f.appearance.value.trim() || t("select.noPreference"),
  };

  busy(f.querySelector("button[type=submit]"), async () => {
    showLoading(box);
    try {
      const data = await api("/api/select", { lang, project });
      updateCurrent((p) => { p.selection = { project, options: data.options, best: data.best, date: nowText() }; });
      const cards = data.options.map((opt) => {
        const btn = el("button", { class: "primary choose", text: t("result.choose") });
        btn.addEventListener("click", () => {
          updateCurrent((p) => p.chosen.unshift({ material: opt.name, date: nowText() }));
          btn.textContent = t("result.chosen");
          btn.disabled = true;
          toast(t("result.savedToast"));
        });
        return optionCard(opt, data.best.name, btn);
      });
      box.replaceChildren(el("div", { class: "results" }, cards, bestSummary(data.best)));
      revealResult(box);
    } catch (err) { showError(box, err); }
  });
});

// ==================================================
// TOOL: ANALOGS
// ==================================================
$("#analogs-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target;
  const box = $("#analogs-result");
  busy(f.querySelector("button[type=submit]"), async () => {
    showLoading(box);
    try {
      const data = await api("/api/analogs", {
        lang,
        material: f.material.value.trim(),
        preferences: f.preferences.value.trim() || t("select.noPreference"),
      });
      box.replaceChildren(el("div", { class: "results" },
        data.analogs.map((a) => optionCard(a, data.best.name)), bestSummary(data.best)));
      revealResult(box);
    } catch (err) { showError(box, err); }
  });
});

// ==================================================
// TOOL: COMPARE (uses the current project's selection)
// ==================================================
$("#compare-btn").addEventListener("click", (e) => {
  const box = $("#compare-result");
  const sel = getCurrent().selection;
  if (!sel?.options) { showError(box, new Error("no_selection")); return; }
  if (sel.options.length < 2) { showError(box, new Error("not_enough_options")); return; }
  busy(e.currentTarget, async () => {
    showLoading(box);
    try {
      const data = await api("/api/compare", { lang, project: sel.project, materials: sel.options.map((o) => o.name) });
      box.replaceChildren(
        el("p", { class: "muted", text: data.materials.join(" · ") }),
        el("div", { class: "plain", text: data.answer }));
      revealResult(box);
    } catch (err) { showError(box, err); }
  });
});

// ==================================================
// TOOL: ESTIMATE
// ==================================================
function prefillEstimate(material, quantity) {
  const f = $("#estimate-form");
  f.material.value = material;
  f.quantity.value = quantity;
  f.price.value = "";
  $("#estimate-result").replaceChildren(el("p", { class: "summary", text: t("estimate.prefilled") }));
  showTab("estimate");
  f.price.focus({ preventScroll: true });
}

// From the price list: the supplier's price is filled in, the quantity is up to you.
function prefillEstimatePrice(material, price, unit) {
  const f = $("#estimate-form");
  f.material.value = material;
  f.price.value = String(price);
  f.quantity.value = "";
  $("#estimate-result").replaceChildren(el("p", { class: "summary", text: t("estimate.prefilledPrice").replace("{unit}", unit || "") }));
  showTab("estimate");
  f.quantity.focus({ preventScroll: true });
}

$("#estimate-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target;
  const box = $("#estimate-result");
  busy(f.querySelector("button[type=submit]"), async () => {
    try {
      const d = await api("/api/estimate", {
        material: f.material.value.trim(),
        quantity: f.quantity.value.trim(),
        price: f.price.value.trim(),
      });
      if (d.total !== null) {
        updateCurrent((p) => p.estimates.unshift({ material: d.material, quantity: d.quantity, price: d.price, total: d.total, date: nowText() }));
      }
      box.replaceChildren(el("div", { class: "results" }, el("div", { class: "option" },
        el("h3", { text: d.material }),
        el("div", { text: `${t("estimate.quantity")}: ${d.quantity}` }),
        el("div", { text: `${t("estimate.price")}: ${d.price}` }),
        el("div", { class: "field-title", text: t("estimate.total") }),
        d.total !== null
          ? el("div", { class: "total", text: formatMoney(d.total) })
          : el("p", { class: "error", text: t("estimate.notCalculated") }),
        el("p", { class: "muted small", text: t("estimate.note") }),
      )));
      revealResult(box);
    } catch (err) { showError(box, err); }
  });
});

// ==================================================
// START
// ==================================================
onLang(() => {
  renderNav();
  renderTabs();
  renderAsides();
  renderSettings();
  if (currentView === "home") renderHome();
  if (currentView === "library") renderLibrary();
  if (currentView === "tool") loadPanelPhoto($(`#tab-${currentTab} .panel-head`));
});

// First visit: the site opens in Kazakh, and a small strip under the top bar offers
// Russian and English for a few seconds (or until a language is picked).
function showLangIsland() {
  const box = $("#lang-island");
  $$("[data-pick-lang]", box).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.pickLang === lang)));
  box.hidden = false;
  let hovered = false;
  box.addEventListener("pointerenter", () => (hovered = true));
  box.addEventListener("pointerleave", () => (hovered = false));
  const later = () => { if (hovered || box.contains(document.activeElement)) setTimeout(later, 3000); else hideLangIsland(); };
  setTimeout(later, 12000);
}
function hideLangIsland() {
  const box = $("#lang-island");
  if (box.hidden || box.classList.contains("out")) return;
  box.classList.add("out");
  setTimeout(() => { box.hidden = true; box.classList.remove("out"); }, 320);
}
$$("[data-pick-lang]").forEach((b) => b.addEventListener("click", () => { setLanguage(b.dataset.pickLang); hideLangIsland(); }));
$("#lang-switch").addEventListener("change", (e) => setLanguage(e.target.value));

// Always open at the top of the page.
if ("scrollRestoration" in history) history.scrollRestoration = "manual";

// Runs after all feature scripts have loaded (they register hooks first).
window.addEventListener("DOMContentLoaded", () => {
  applyTheme();
  if (!isOriginalSite) { showCopyNote(); return; }
  $$("form.search").forEach(setupSearch);
  $("#year").textContent = new Date().getFullYear();
  store("mm_user", null);   // the old demo sign-in (name only, this browser) is replaced by real accounts
  if (lang && I18N[lang]) setLanguage(lang);
  else { setLanguage("kk"); showLangIsland(); }   // first visit: Kazakh, plus a strip to pick another language
});
