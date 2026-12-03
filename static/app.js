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

function showLoading(box) {
  box.replaceChildren(el("div", { class: "loading" }, el("div", { class: "spinner" }), t("loading")));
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

function showTab(name) {
  currentTab = name;
  $$("#tabs button").forEach((b) => b.classList.toggle("active", b.dataset.tab === name));
  $$("main .panel").forEach((p) => (p.hidden = p.id !== `tab-${name}`));
  tabHooks[name]?.();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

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

// Runs after all feature scripts have loaded (they register hooks first).
window.addEventListener("DOMContentLoaded", () => {
  if (lang && I18N[lang]) setLanguage(lang);
  else $("#lang-screen").hidden = false;   // first visit: ask for the language
});
