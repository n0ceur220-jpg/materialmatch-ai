// MaterialMatch AI - browser side.
// All text from the AI is inserted with textContent (never innerHTML),
// so nothing the AI writes can break or inject into the page.

// ---------- Small helpers ----------
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

function store(key, value) {
  try {
    if (value === undefined) return localStorage.getItem(key);
    localStorage.setItem(key, value);
  } catch { return null; }
}

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  for (const c of children.flat()) if (c != null) node.append(c);
  return node;
}

// History and the last selection are kept in this browser (localStorage),
// so they survive server restarts and each person sees only their own.
function loadJSON(key, fallback) {
  try { return JSON.parse(store(key)) ?? fallback; } catch { return fallback; }
}
function saveJSON(key, value) { store(key, JSON.stringify(value)); }

function addToHistory(material, project) {
  const items = loadJSON("mm_history", []);
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
  items.unshift({ material, project, date });
  saveJSON("mm_history", items.slice(0, 100));
}

// ---------- Language ----------
let lang = store("mm_lang");
const t = (path) => path.split(".").reduce((o, k) => (o ? o[k] : undefined), I18N[lang]) ?? path;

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
}

function setLanguage(code) {
  lang = I18N[code] ? code : "ru";
  store("mm_lang", lang);
  applyLanguage();
  $("#lang-screen").hidden = true;
  $("#app").hidden = false;
}

// "Other" in a dropdown -> show a text box for a custom value.
function toggleOther(sel) {
  const other = $(`input[name="${sel.name}_other"]`);
  if (!other) return;
  const isOther = sel.selectedIndex === sel.options.length - 1;
  other.hidden = !isOther;
  other.required = isOther;
}

// ---------- API calls ----------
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
  const msg = I18N[lang].errors[err.message] || t("errors.generic");
  box.replaceChildren(el("p", { class: "error", text: msg }));
}

// Disable a form's button while waiting for the AI.
async function busy(button, fn) {
  button.disabled = true;
  try { await fn(); } finally { button.disabled = false; }
}

function toast(text) {
  const box = $("#toast");
  box.textContent = text;
  box.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (box.hidden = true), 2500);
}

// ---------- Rendering AI results ----------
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

// ---------- Tab: material selection ----------
let lastProject = null;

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
      lastProject = project;
      saveJSON("mm_last_select", { project, materials: data.options.map((o) => o.name) });
      const cards = data.options.map((opt) => {
        const btn = el("button", { class: "primary choose", text: t("result.choose") });
        btn.addEventListener("click", () => {
          addToHistory(opt.name, lastProject);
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

// ---------- Tab: analogs ----------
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

// ---------- Tab: compare ----------
$("#compare-btn").addEventListener("click", (e) => {
  const box = $("#compare-result");
  const last = loadJSON("mm_last_select", null);
  if (!last?.materials) { showError(box, new Error("no_selection")); return; }
  if (last.materials.length < 2) { showError(box, new Error("not_enough_options")); return; }
  busy(e.currentTarget, async () => {
    showLoading(box);
    try {
      const data = await api("/api/compare", { lang, project: last.project, materials: last.materials });
      box.replaceChildren(
        el("p", { class: "muted", text: data.materials.join(" · ") }),
        el("div", { class: "plain", text: data.answer }));
    } catch (err) { showError(box, err); }
  });
});

// ---------- Tab: estimate ----------
function formatMoney(value) {
  const n = Number(value);
  const locale = { ru: "ru-RU", kk: "kk-KZ", en: "en-US" }[lang];
  const txt = n.toLocaleString(locale, { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });
  return `${txt} ₸`;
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

// ---------- Tab: AI chat ----------
let chat = [];

function renderChat() {
  $("#chat-log").replaceChildren(...chat.map((m) => el("div", { class: `msg ${m.role}`, text: m.content })));
  $("#chat-log").scrollTop = $("#chat-log").scrollHeight;
}

$("#chat-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target;
  const q = f.q.value.trim();
  if (!q) return;
  chat.push({ role: "user", content: q });
  f.q.value = "";
  renderChat();
  const thinking = el("div", { class: "msg assistant loading" }, el("div", { class: "spinner" }), t("loading"));
  $("#chat-log").append(thinking);

  busy(f.querySelector("button[type=submit]"), async () => {
    try {
      const data = await api("/api/chat", { lang, messages: chat.slice(-30) });
      chat.push({ role: "assistant", content: data.answer });
      renderChat();
    } catch (err) {
      thinking.replaceWith(el("div", { class: "msg assistant error", text: I18N[lang].errors[err.message] || t("errors.generic") }));
      chat.pop(); // let the user resend the same question
      f.q.value = q;
    }
  });
});

// Enter sends, Shift+Enter makes a new line.
$("#chat-form textarea").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("#chat-form").requestSubmit(); }
});
$("#chat-clear").addEventListener("click", () => { chat = []; renderChat(); });

// ---------- Tab: history ----------
function loadHistory() {
  const box = $("#history-list");
  const items = loadJSON("mm_history", []);
  if (!Array.isArray(items) || !items.length) {
    box.replaceChildren(el("p", { class: "muted", text: t("history.empty") }));
    return;
  }
  box.replaceChildren(...items.map((it, i) => el("div", { class: "history-item" },
    el("strong", { text: `${i + 1}. ${it.material}` }),
    el("div", { class: "muted small", text: `${it.date} · ${it.project?.building ?? ""} · ${it.project?.purpose ?? ""}` }))));
}

// ---------- Tabs ----------
$("#tabs").addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-tab]");
  if (!btn) return;
  $$("#tabs button").forEach((b) => b.classList.toggle("active", b === btn));
  $$("main .panel").forEach((p) => (p.hidden = p.id !== `tab-${btn.dataset.tab}`));
  if (btn.dataset.tab === "history") loadHistory();
});

// ---------- Start ----------
$$("[data-pick-lang]").forEach((b) => b.addEventListener("click", () => setLanguage(b.dataset.pickLang)));
$("#lang-switch").addEventListener("change", (e) => setLanguage(e.target.value));

if (lang && I18N[lang]) setLanguage(lang);
else $("#lang-screen").hidden = false;   // first visit: ask for the language
