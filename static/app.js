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
  const res = await fetch(path, body
    ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
    : undefined);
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
  document.dispatchEvent(new CustomEvent("ai-busy", { detail: true }));
  try { await fn(); } finally {
    button.disabled = false;
    document.dispatchEvent(new CustomEvent("ai-busy", { detail: false }));
  }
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
    selection: null, chosen: [], calcs: [], estimates: [], photos: [],
  };
}

function createProject(base) {
  const p = { ...blankProject(), ...(base || {}) };
  if (base) { p.id = blankProject().id; p.updated = nowText(); }
  // Drop untouched empty projects so the list doesn't fill up with blanks.
  const isEmpty = (x) => !x.selection && !x.chosen?.length && !x.calcs?.length && !x.estimates?.length && !x.photos?.length;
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

const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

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

// The yellow pill behind the active tab. When the tab changes it first
// stretches over both tabs, then shrinks onto the new one (a "stretchy" slide).
let pillAt = null;
function moveTabIndicator(animate = false) {
  const active = $("#tabs button.active");
  if (!active) return;
  const bar = $("#tab-indicator");
  const to = { x: active.offsetLeft, w: active.offsetWidth };
  bar.style.transform = `translateX(${to.x}px)`;
  bar.style.width = `${to.w}px`;
  if (animate && pillAt && pillAt.x !== to.x && !reduceMotion && bar.animate) {
    const x = Math.min(pillAt.x, to.x);
    const w = Math.max(pillAt.x + pillAt.w, to.x + to.w) - x;
    bar.animate([
      { transform: `translateX(${pillAt.x}px)`, width: `${pillAt.w}px` },
      { transform: `translateX(${x}px)`, width: `${w}px`, offset: 0.45 },
      { transform: `translateX(${to.x}px)`, width: `${to.w}px` },
    ], { duration: 560, easing: "cubic-bezier(.2, .8, .2, 1)" });
  }
  pillAt = to;
  if (!animate) return;   // only a real tab change scrolls the dock
  // keep the newly opened tab visible inside the (sideways scrolling) dock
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
      el("button", { class: "aside-ask ask-cat", type: "button" },
        el("span", { class: "paw", text: "🐾" }), el("span", { text: t("how.ask") }), el("span", { class: "arrow", text: "→" })),
    );
  });
}
onLang(() => {
  renderAsides();
  loadPanelPhoto($(`#tab-${currentTab} .panel-head`));
});

// A soft yellow light follows the pointer over cards (.spot) and the hero.
document.addEventListener("pointermove", (e) => {
  const box = e.target.closest?.(".spot, .glow-zone");
  if (!box) return;
  const r = box.getBoundingClientRect();
  box.style.setProperty("--x", `${e.clientX - r.left}px`);
  box.style.setProperty("--y", `${e.clientY - r.top}px`);
}, { passive: true });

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

function optionCard(item, bestName, extra, index = 0) {
  const isBest = bestName && item.name.toLowerCase() === bestName.toLowerCase();
  return el("article", { class: "option spot" + (isBest ? " best" : ""), style: `--i:${index}` },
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

// A <figure> that shimmers while loading, then fades + un-blurs the photo in.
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

// Little yellow confetti burst from an element.
function confetti(from) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const r = from.getBoundingClientRect();
  const colors = ["#f5c518", "#ffe27a", "#ffffff", "#c99e00"];
  for (let i = 0; i < 26; i++) {
    const c = el("span", { class: "confetti" });
    c.style.left = `${r.left + r.width / 2}px`;
    c.style.top = `${r.top + r.height / 2}px`;
    c.style.background = colors[i % colors.length];
    c.style.setProperty("--dx", `${(Math.random() - 0.5) * 260}px`);
    c.style.setProperty("--dy", `${-60 - Math.random() * 160}px`);
    c.style.setProperty("--r", `${Math.random() * 720}deg`);
    document.body.append(c);
    setTimeout(() => c.remove(), 1200);
  }
}

// ==================================================
// HERO: animated headline, material photo tiles, scrolling ribbon
// ==================================================
const HERO_TILES = [
  ["brick", "red brick wall"], ["concrete", "concrete wall texture"], ["wood", "timber cladding facade"],
  ["glass", "glass curtain wall facade"], ["stone", "natural stone wall"], ["metal", "corten steel facade"],
];

function renderHero() {
  // headline: every word slides up from behind a mask, one after another
  const words = t("hero.title").split(" ");
  $("#hero-title").replaceChildren(...words.flatMap((w, i) => [
    el("span", { class: "w" }, el("span", { style: `--i:${i}`, text: w })), " "]));

  $("#hero-tiles").replaceChildren(...HERO_TILES.map(([key, query], i) => {
    const tile = el("button", { class: "tile", style: `--i:${i}`, type: "button" },
      el("span", { text: t(`tiles.${key}`) }), el("i", { class: "tile-go", "aria-hidden": "true", text: "↗" }));
    fetchImage(query).then((img) => {
      if (!img) return;
      const pic = el("img", { src: img.url, alt: "", referrerpolicy: "no-referrer" });
      pic.onload = () => pic.classList.add("loaded");
      tile.prepend(pic);
      tile.title = `${t("photoBy")}: ${img.credit}${img.license ? " · " + img.license : ""}`;
    });
    tile.addEventListener("click", () => {
      const f = $("#analogs-form");
      f.material.value = t(`tiles.${key}`);
      showTab("analogs");
      scrollToSections();
      f.preferences.focus({ preventScroll: true });
    });
    return tile;
  }));

  // the ribbon is the list twice, so it can loop seamlessly
  const items = I18N[lang].ribbon.flatMap((r) => [el("span", { text: r }), el("span", { class: "star", text: "✦" })]);
  $("#ribbon").replaceChildren(...items, ...items.map((n) => n.cloneNode(true)));
  moveTabIndicator();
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
      let cards_i = 0;
      const cards = data.options.map((opt) => {
        const btn = el("button", { class: "primary choose", text: t("result.choose") });
        btn.addEventListener("click", () => {
          updateCurrent((p) => p.chosen.unshift({ material: opt.name, date: nowText() }));
          btn.textContent = t("result.chosen");
          btn.disabled = true;
          confetti(btn);
          toast(t("result.savedToast"));
        });
        return optionCard(opt, data.best.name, btn, cards_i++);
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
        data.analogs.map((a, i) => optionCard(a, data.best.name, null, i)), bestSummary(data.best)));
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

// Always start at the top, so the hero animation is seen.
if ("scrollRestoration" in history) history.scrollRestoration = "manual";

// Runs after all feature scripts have loaded (they register hooks first).
window.addEventListener("DOMContentLoaded", () => {
  if (lang && I18N[lang]) setLanguage(lang);
  else $("#lang-screen").hidden = false;   // first visit: ask for the language
});
