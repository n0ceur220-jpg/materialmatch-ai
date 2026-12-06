// MaterialMatch AI - browser side (core).
// Other features live in calc.js, photo.js, projects.js and cat.js.
// All text from the AI is inserted with textContent (never innerHTML),
// so nothing the AI writes can break or inject into the page.

// ==================================================
// SMALL HELPERS
// ==================================================
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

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
  const locale = { ru: "ru-RU", kk: "kk-KZ", en: "en-US" }[lang] || "ru-RU";
  return Number(n).toLocaleString(locale, { maximumFractionDigits: digits });
}
function formatMoney(value) {
  return `${fmt(value, 2)} ₸`;
}

// ==================================================
// LANGUAGE
// ==================================================
let lang = store("mm_lang");
const t = (path) => path.split(".").reduce((o, k) => (o ? o[k] : undefined), I18N[lang]) ?? path;
const errText = (err) => I18N[lang].errors[err?.message] || t("errors.generic");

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
  lang = I18N[code] ? code : "ru";
  store("mm_lang", lang);
  $("#lang-screen").hidden = true;
  $("#app").hidden = false;
  $("#cat-widget").hidden = false;
  applyLanguage();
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
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return resolve(false);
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

// Small line icons for buttons made in code (same style as the tab icons).
const ICONS = {
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
};
function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "ico");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = ICONS[name];   // fixed shapes from this file, never text from users or the AI
  return svg;
}

function toast(text) {
  const box = $("#toast");
  box.textContent = text;
  box.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (box.hidden = true), 2800);
}

// ==================================================
// PROJECT STORE
// Everything the user does is saved into the "current project" in this
// browser. projects.js shows them, shares them and switches between them.
// ==================================================
const projectHooks = [];
const onProjectChange = (fn) => projectHooks.push(fn);

function listProjects() {
  const list = loadJSON("mm_projects", []);
  return Array.isArray(list) ? list : [];
}
function saveProjects(list) { saveJSON("mm_projects", list); }

function blankProject(name) {
  return {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
    name: name || `${t("projects.newName")} ${nowText().slice(0, 10)}`,
    created: nowText(), updated: nowText(),
    selection: null, chosen: [], calcs: [], estimates: [], photos: [], climate: [],
  };
}

function createProject(base) {
  const p = { ...blankProject(), ...(base || {}) };
  if (base) { p.id = blankProject().id; p.updated = nowText(); }
  // Drop untouched empty projects so the list doesn't fill up with blanks.
  const isEmpty = (x) => !x.selection && !x.chosen?.length && !x.calcs?.length && !x.estimates?.length && !x.photos?.length && !x.climate?.length;
  saveProjects([p, ...listProjects().filter((x) => !isEmpty(x))]);
  store("mm_current", p.id);
  projectHooks.forEach((fn) => fn());
  return p;
}

function getCurrent() {
  const list = listProjects();
  const p = list.find((x) => x.id === store("mm_current"));
  if (p) return p;
  if (list.length) { store("mm_current", list[0].id); return list[0]; }
  // First run: create a project (and bring over the old history, if any).
  const fresh = blankProject();
  const old = loadJSON("mm_history", []);
  if (Array.isArray(old)) fresh.chosen = old.map((h) => ({ material: h.material, date: h.date }));
  saveProjects([fresh]);
  store("mm_current", fresh.id);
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
  store("mm_current", id);
  projectHooks.forEach((fn) => fn());
}

// ==================================================
// TABS
// ==================================================
const tabHooks = {};
const onTab = (name, fn) => (tabHooks[name] = fn);
let currentTab = "select";

function showTab(name) {
  currentTab = name;
  $$("#tabs button").forEach((b) => {
    const on = b.dataset.tab === name;
    b.classList.toggle("active", on);
    if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  });
  $$("main .panel").forEach((p) => (p.hidden = p.id !== `tab-${name}`));
  loadPanelPhoto($(`#tab-${name} .panel-head`));
  tabHooks[name]?.();
  moveTabIndicator(true);
  // If the page is scrolled past the top of the section, bring the section back into view.
  const top = sectionsTop();
  if (window.scrollY > top) window.scrollTo({ top, behavior: "smooth" });
}

// Page position where the sections start, just under the floating dock.
function sectionsTop() {
  return $("main").getBoundingClientRect().top + window.scrollY - $(".dock-bar").offsetHeight - 24;
}
function scrollToSections() {
  window.scrollTo({ top: sectionsTop(), behavior: "smooth" });
}

// The yellow block behind the active tab. It slides to the new tab (CSS transition,
// switched on after the first placement so it doesn't fly in when the page opens).
function moveTabIndicator(scroll = false) {
  const active = $("#tabs button.active");
  if (!active) return;
  const bar = $("#tab-indicator");
  bar.style.transform = `translateX(${active.offsetLeft}px)`;
  bar.style.width = `${active.offsetWidth}px`;
  if (active.offsetWidth && !bar.classList.contains("ready")) requestAnimationFrame(() => bar.classList.add("ready"));
  if (!scroll) return;   // only a real tab change scrolls the tab bar
  // keep the newly opened tab visible inside the (sideways scrolling) tab bar
  const tabs = $("#tabs");
  if (active.offsetLeft < tabs.scrollLeft || active.offsetLeft + active.offsetWidth > tabs.scrollLeft + tabs.clientWidth) {
    tabs.scrollTo({ left: active.offsetLeft - 24, behavior: "smooth" });
  }
}
// Tab labels change width when the window resizes or a font finishes loading
// (e.g. Cyrillic letters after switching to Russian/Kazakh) - re-measure the pill.
window.addEventListener("resize", () => moveTabIndicator());
document.fonts?.ready.then(() => moveTabIndicator());
document.fonts?.addEventListener?.("loadingdone", () => moveTabIndicator());

// ==================================================
// SECTION PHOTO BANNERS + "HOW IT WORKS" CARDS
// ==================================================
// Each section's banner shows a real material photo (data-photo = what to show).
// Loaded the first time the section is opened.
function loadPanelPhoto(head) {
  if (!head || head.dataset.loaded) return;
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

// Steps for each section come from i18n.js (how.select, how.analogs, ...).
function renderAsides() {
  $$(".panel-aside[data-how]").forEach((box) => {
    const steps = t(`how.${box.dataset.how}`);
    if (!Array.isArray(steps)) return;
    box.replaceChildren(
      el("p", { class: "aside-title", text: t("how.title") }),
      el("ol", { class: "steps" }, steps.map((s, i) =>
        el("li", { style: `--i:${i}` }, el("span", { class: "step-n", text: String(i + 1) }), el("span", { text: s })))),
      el("button", { class: "btn ghost aside-ask ask-cat", type: "button" },
        el("img", { src: "/static/icons/favicon.svg", alt: "" }), el("span", { text: t("how.ask") })),
    );
  });
}
onLang(() => {
  renderAsides();
  loadPanelPhoto($(`#tab-${currentTab} .panel-head`));
});

$("#tabs").addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-tab]");
  if (btn) showTab(btn.dataset.tab);
});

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
// HERO: material categories (static/materials.js)
// Six tiles with a photo. A tile opens the list of its types (names only);
// picking a type shows what it is, where it's used, its price level and
// buttons to find analogs or ask Bricky about it.
// ==================================================
const inLang = (text) => (text ? text[lang] || text.en : "");   // L(en, ru, kk) -> current language
let openCat = null;    // key of the open category, or null
let openType = null;   // id of the picked type in it

// "11 types" / "11 видов" / "11 түр" (Russian has several plural forms).
function typesCount(n) {
  const forms = t("cats.typeForms");
  const rule = new Intl.PluralRules({ ru: "ru-RU", kk: "kk-KZ", en: "en-US" }[lang] || "en-US").select(n);
  return `${n} ${forms[rule] || forms.other}`;
}

function renderHero() {
  $("#hero-tiles").replaceChildren(...MATERIAL_CATEGORIES.map((c) => {
    const photo = el("span", { class: "tile-img" });
    const tile = el("button", { class: "tile", type: "button", "data-cat": c.key,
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
  $("#year").textContent = new Date().getFullYear();
  moveTabIndicator();
}

function toggleCategory(key) {
  openCat = openCat === key ? null : key;
  openType = null;
  $$("#hero-tiles .tile").forEach((b) => b.setAttribute("aria-expanded", String(b.dataset.cat === openCat)));
  renderCategory();
  if (openCat) $("#cat-panel").scrollIntoView({ behavior: "smooth", block: "nearest" });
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
  if (matchMedia("(max-width: 900px)").matches) $("#type-detail").scrollIntoView({ behavior: "smooth", block: "nearest" });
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
  scrollToSections();
  f.preferences.focus({ preventScroll: true });
}

$("#hero-start").addEventListener("click", () => { showTab("select"); scrollToSections(); });
onLang(renderHero);

// ==================================================
// TAB: MATERIAL SELECTION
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
    } catch (err) { showError(box, err); }
  });
});

// ==================================================
// TAB: ANALOGS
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
    } catch (err) { showError(box, err); }
  });
});

// ==================================================
// TAB: COMPARE (uses the current project's selection)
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
    } catch (err) { showError(box, err); }
  });
});

// ==================================================
// TAB: ESTIMATE
// ==================================================
function prefillEstimate(material, quantity) {
  const f = $("#estimate-form");
  f.material.value = material;
  f.quantity.value = quantity;
  f.price.value = "";
  $("#estimate-result").replaceChildren(el("p", { class: "summary", text: t("estimate.prefilled") }));
  showTab("estimate");
  f.price.focus();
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
    } catch (err) { showError(box, err); }
  });
});

// ==================================================
// START
// ==================================================
$$("[data-pick-lang]").forEach((b) => b.addEventListener("click", () => setLanguage(b.dataset.pickLang)));
$("#lang-switch").addEventListener("change", (e) => setLanguage(e.target.value));

// Always open at the top of the page.
if ("scrollRestoration" in history) history.scrollRestoration = "manual";

// Runs after all feature scripts have loaded (they register hooks first).
window.addEventListener("DOMContentLoaded", () => {
  if (lang && I18N[lang]) setLanguage(lang);
  else $("#lang-screen").hidden = false;   // first visit: ask for the language
});
