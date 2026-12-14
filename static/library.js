// LIBRARY: materials by category (data: materials.js, photos: material-photos.js).
// - Top: search inside the library, grid / list view, filters and sorting.
// - Tiles: one per category with a photo; the heart keeps a category first in the row.
// - Panel: the types of the open category (or the search results) and a card for the
//   picked type: photo (some have colours), what it is, two measured values as bars,
//   where it's used, price level (live price for steel products) and tool buttons.
// On phones the card opens as a sheet from the bottom.

let openCat = null;    // key of the open category, or null
let openType = null;   // id of the picked type

const libLoad = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const libSave = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage off */ } };

const lib = {
  q: "",                                          // text typed in the library search
  filter: "all",
  sort: "popular",
  view: libLoad("mm_lib_view", "grid") === "list" ? "list" : "grid",
  favs: new Set(libLoad("mm_fav_cats", [])),      // favourite categories (shown first)
  variant: {},                                    // type id -> picked colour
};
let shownTypes = new Map();   // type id -> {c, x} currently in the panel

const isPhone = () => matchMedia("(max-width: 760px)").matches;
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const isNewType = (x) => x.isNew && Date.now() < Date.parse(LIBRARY_NEW_UNTIL);

// "11 types" / "11 видов" / "11 түр" (Russian has several plural forms).
function typesCount(n) {
  const forms = t("cats.typeForms");
  const rule = new Intl.PluralRules({ ru: "ru-RU", kk: "kk-KZ", en: "en-US" }[lang] || "en-US").select(n);
  return `${n} ${forms[rule] || forms.other}`;
}

// ---------- filters, search, sorting ----------
const LIB_FILTERS = {
  all: () => true,
  natural: (x) => MATERIAL_KINDS[x.kind].natural,
  engineered: (x) => !MATERIAL_KINDS[x.kind].natural,
  exterior: (x) => x.tags.some((tag) => EXTERIOR_TAGS.includes(tag)),
  interior: (x) => x.tags.some((tag) => INTERIOR_TAGS.includes(tag)),
  eco: (x) => x.eco,
};

function libMatches(x) {
  if (!LIB_FILTERS[lib.filter](x)) return false;
  const words = lib.q.toLowerCase().split(/\s+/).filter(Boolean);
  const hay = `${x.name.en} ${x.name.ru} ${x.name.kk} ${inLang(MATERIAL_KINDS[x.kind])}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}

// "Popular" keeps the order of materials.js (most common first).
function libSort(pairs) {
  const by = {
    priceUp: (a, b) => a.x.price - b.x.price,
    priceDown: (a, b) => b.x.price - a.x.price,
    az: (a, b) => inLang(a.x.name).localeCompare(inLang(b.x.name), lang),
  }[lib.sort];
  return by ? pairs.slice().sort(by) : pairs;
}

// ---------- photos (Wikimedia Commons) ----------
const COMMONS_THUMB = "https://thumb.wikimedia.org/wikipedia/commons/thumb/";
const COMMONS_FILE = "https://upload.wikimedia.org/wikipedia/commons/";
const photosOf = (id) => MATERIAL_PHOTOS[id] || [];
// A width that is wider than the original file is served as the original.
const photoUrl = (p, w) => (w >= p.w ? COMMONS_FILE + p.path : `${COMMONS_THUMB}${p.path}/${w}px-${p.path.split("/").pop()}`);
const photoPage = (p) => `https://commons.wikimedia.org/wiki/File:${p.path.split("/").pop()}`;

// Wikimedia slows down pages that ask for many photos at once:
// load four at a time and try a failed one again (twice).
const photoJobs = [];
let photoBusy = 0;
function loadPhoto(img, src) {
  photoJobs.push({ img, src, tries: 0 });
  queueMicrotask(nextPhotos);
}
function nextPhotos() {
  while (photoBusy < 4 && photoJobs.length) {
    const job = photoJobs.shift();
    if (!job.img.isConnected) continue;   // that part of the page is gone
    photoBusy++;
    job.img.onload = () => { photoBusy--; job.img.classList.add("loaded"); nextPhotos(); };
    job.img.onerror = () => {
      photoBusy--;
      if (++job.tries < 3) setTimeout(() => { photoJobs.push(job); nextPhotos(); }, 700 * job.tries);
      else job.img.parentElement?.classList.add("no-photo");
      nextPhotos();
    };
    job.img.src = job.tries ? `${job.src}#retry${job.tries}` : job.src;
  }
}

function photoCredit(p) {
  return [`${t("photoBy")}: `, el("a", { href: photoPage(p), target: "_blank", rel: "noopener", text: p.by }), ` · ${p.lic}`];
}

function openPhoto(p, name) {
  const dlg = $("#photo-view");
  const img = el("img", { alt: name, referrerpolicy: "no-referrer" });
  dlg.querySelector(".pv-body").replaceChildren(img, el("figcaption", {}, el("strong", { text: name }), " · ", photoCredit(p)));
  dlg.showModal();
  loadPhoto(img, photoUrl(p, 1280));
}
$("#photo-view").addEventListener("click", (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });
$("#photo-view .pv-close").addEventListener("click", () => $("#photo-view").close());

// ---------- top: filters, view, sort, search ----------
function renderLibTools() {
  const total = MATERIAL_CATEGORIES.reduce((n, c) => n + c.items.length, 0);
  $("#lib-filters").replaceChildren(...Object.keys(LIB_FILTERS).map((f) => el("button", {
    type: "button", "aria-pressed": String(lib.filter === f),
    onclick: () => { lib.filter = f; openType = null; renderLibTools(); renderTiles(); renderCategory(); },
  }, f === "all" ? `${t("library.filters.all")} (${total})` : t(`library.filters.${f}`))));
  $$("#lib-view button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === lib.view)));
  $("#lib-sort").value = lib.sort;
  if ($("#lib-q").value !== lib.q) $("#lib-q").value = lib.q;
}

let libTyping = 0;
$("#lib-q").addEventListener("input", (e) => {
  lib.q = e.target.value;
  clearTimeout(libTyping);
  libTyping = setTimeout(() => { openType = null; renderTiles(); renderCategory(); }, 120);
});
$("#lib-sort").addEventListener("change", (e) => { lib.sort = e.target.value; renderCategory(); });
$$("#lib-view button").forEach((b) => b.addEventListener("click", () => {
  lib.view = b.dataset.view;
  libSave("mm_lib_view", lib.view);
  renderLibTools();
  renderCategory();
}));

// ---------- category tiles ----------
function renderTiles(intro = false) {
  const box = $("#hero-tiles");
  const cats = MATERIAL_CATEGORIES.slice().sort((a, b) => lib.favs.has(b.key) - lib.favs.has(a.key));
  box.classList.toggle("intro", intro);
  box.replaceChildren(...cats.map((c, i) => {
    const count = c.items.filter(libMatches).length;
    const active = openCat === c.key && !lib.q.trim();
    const fresh = c.items.filter(isNewType).length;
    const badge = fresh ? el("span", { class: "tile-badge new", text: t("library.newCount").replace("{n}", fresh) })
      : c.badge ? el("span", { class: `tile-badge ${c.badge}`, text: t(`library.badge.${c.badge}`) }) : null;
    const photo = photosOf(`cat:${c.key}`)[0];
    const img = el("img", { alt: "", referrerpolicy: "no-referrer" });
    if (photo) loadPhoto(img, photoUrl(photo, 500));
    const tile = el("button", {
      class: "tile", type: "button", "data-cat": c.key, "aria-expanded": String(active), "aria-controls": "cat-panel",
      title: photo ? `${t("photoBy")}: ${photo.by} · ${photo.lic}` : null,
      onclick: () => toggleCategory(c.key),
    },
      el("span", { class: "tile-img" }, img,
        active ? el("span", { class: "tile-active" }, el("i", { "aria-hidden": "true" }), t("library.active")) : null),
      el("span", { class: "tile-body" },
        el("span", { class: "tile-name", text: t(`tiles.${c.key}`) }),
        el("span", { class: "tile-count" }, typesCount(count), badge ? [el("span", { class: "sep", "aria-hidden": "true", text: " • " }), badge] : null)));
    const fav = lib.favs.has(c.key);
    const corner = active
      ? el("span", { class: "tile-check", "aria-hidden": "true" }, icon("check"))
      : el("button", {
        class: "tile-fav", type: "button", "aria-pressed": String(fav),
        "aria-label": `${t(fav ? "library.unfav" : "library.fav")}: ${t(`tiles.${c.key}`)}`,
        title: t(fav ? "library.unfav" : "library.fav"), onclick: () => toggleFav(c.key),
      }, icon("heart"));
    return el("div", { class: `tile-wrap${active ? " active" : ""}${count ? "" : " empty"}`, "data-cat": c.key, style: `--i:${i}` }, tile, corner);
  }));
}

// Favourite categories move to the front; the others slide along (FLIP animation).
function toggleFav(key) {
  if (lib.favs.has(key)) lib.favs.delete(key);
  else { lib.favs.add(key); toast(t("library.favToast").replace("{name}", t(`tiles.${key}`))); }
  libSave("mm_fav_cats", [...lib.favs]);
  const before = new Map($$("#hero-tiles .tile-wrap").map((w) => [w.dataset.cat, w.getBoundingClientRect()]));
  renderTiles();
  $(`#hero-tiles .tile-wrap[data-cat="${key}"] .tile-fav`)?.focus({ preventScroll: true });
  if (reduceMotion) return;
  $$("#hero-tiles .tile-wrap").forEach((w) => {
    const b = before.get(w.dataset.cat);
    const a = w.getBoundingClientRect();
    if (b && (b.left !== a.left || b.top !== a.top)) {
      w.animate([{ transform: `translate(${b.left - a.left}px, ${b.top - a.top}px)` }, { transform: "none" }],
        { duration: 420, easing: "cubic-bezier(.2, .8, .2, 1)" });
    }
  });
}

function toggleCategory(key) {
  const searching = !!lib.q.trim();
  if (searching) { lib.q = ""; $("#lib-q").value = ""; }
  openCat = searching || openCat !== key ? key : null;
  openType = null;
  renderTiles();
  renderCategory();
  if (!openCat) return;
  $("#cat-panel").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "nearest" });
  // Bricky offers to compare the types of this category
  const c = MATERIAL_CATEGORIES.find((x) => x.key === key);
  if (typeof say === "function") {
    say(capital(t("library.bubble").replace("{what}", inLang(c.compare))), 8000,
      () => askCat(capital(t("library.compareText").replace("{what}", inLang(c.compare)))));
  }
}

// From the search at the top of the app: open the library at one material type.
function openMaterial(catKey, typeId) {
  lib.q = "";
  lib.filter = "all";
  openCat = catKey;
  openType = typeId;
  showView("library");
  renderLibrary();
  const hit = shownTypes.get(typeId);
  requestAnimationFrame(() => $("#cat-panel").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" }));
  if (hit && isPhone()) openTypeSheet(hit.c, hit.x);
}

function closePanel() {
  if (lib.q.trim()) {
    lib.q = "";
    $("#lib-q").value = "";
    renderTiles();
    renderCategory();
    $("#lib-q").focus();
    return;
  }
  const key = openCat;
  toggleCategory(key);
  $(`#hero-tiles .tile[data-cat="${key}"]`)?.focus();
}

// ---------- the panel: list of types + card ----------
function categoryMix(c) {
  const natural = c.items.filter((x) => MATERIAL_KINDS[x.kind].natural).length;
  return t(natural === 0 ? "library.mix.engineered" : natural === c.items.length ? "library.mix.natural" : "library.mix.both");
}

function renderCategory() {
  const box = $("#cat-panel");
  const searching = !!lib.q.trim();
  const c = MATERIAL_CATEGORIES.find((x) => x.key === openCat);
  if (!searching && !c) { box.hidden = true; box.replaceChildren(); shownTypes = new Map(); return; }
  const pairs = libSort((searching ? MATERIAL_CATEGORIES : [c]).flatMap((cat) => cat.items.filter(libMatches).map((x) => ({ c: cat, x }))));
  shownTypes = new Map(pairs.map((p) => [p.x.id, p]));
  const picked = shownTypes.get(openType) || pairs[0];
  openType = picked?.x.id ?? null;
  box.hidden = false;
  const title = searching
    ? [el("h3", { id: "cat-panel-title" }, t("library.results"), el("span", { class: "pill", text: typesCount(pairs.length) })),
      el("p", { class: "muted", text: t("library.resultsFor").replace("{q}", lib.q.trim()) })]
    : [el("h3", { id: "cat-panel-title" }, inLang(c.title),
      el("span", { class: "pill", text: t("library.categoryPill").replace("{mix}", categoryMix(c)).replace("{count}", typesCount(c.items.length)) })),
      el("p", { class: "muted", text: inLang(c.desc) })];
  box.replaceChildren(
    el("div", { class: "cat-panel-head" },
      el("div", {}, title),
      el("button", { class: "icon-btn panel-close", type: "button", "aria-label": t("cats.close"), title: t("cats.close"), onclick: closePanel }, icon("close"))),
    pairs.length
      ? el("div", { class: `cat-panel-body ${lib.view}` },
        el("ul", { class: `type-list ${lib.view}` }, pairs.map((p) => typeButton(p, p === picked, searching))),
        el("div", { class: "type-detail", id: "type-detail", "aria-live": "polite" }))
      : el("p", { class: "lib-empty muted", text: t(searching ? "library.noResults" : "library.noMatch") }));
  if (picked) renderTypeDetail(picked.c, picked.x, $("#type-detail"));
}

function typeStatus(c, x, selected, searching) {
  const parts = [];
  if (searching) parts.push(el("span", { class: "st-cat", text: t(`tiles.${c.key}`) }));
  if (selected) parts.push(el("span", { class: "st st-sel", text: t("library.selected") }));
  else {
    if (isNewType(x)) parts.push(el("span", { class: "st st-new", text: t("library.isNew") }));
    if (x.kz) parts.push(el("span", { class: "st st-kz", text: t("library.commonKz") }));
  }
  return parts.length ? el("span", { class: "type-status" }, parts) : null;
}

function swatch(x) {
  const box = el("span", { class: "swatch", "aria-hidden": "true" });
  const p = photosOf(x.id)[0];
  if (p) {
    const img = el("img", { alt: "", referrerpolicy: "no-referrer" });
    box.append(img);
    loadPhoto(img, photoUrl(p, 120));
  } else box.classList.add("no-photo");
  return box;
}

function typeButton({ c, x }, selected, searching) {
  return el("li", {}, el("button", {
    class: "type-btn", type: "button", "data-type": x.id, "aria-pressed": String(selected), "aria-controls": "type-detail",
    onclick: () => pickType(c, x),
  },
    swatch(x),
    el("span", { class: "type-text" }, el("span", { class: "type-name", text: inLang(x.name) }), typeStatus(c, x, selected, searching)),
    lib.view === "list" ? [
      ...c.metrics.map((m, i) => el("span", { class: "type-cell" }, el("small", { text: inLang(m.label) }), metricText(m, x.values[i], true))),
      el("span", { class: "type-cell price-cell" }, priceSigns(x.price)),
    ] : null));
}

function pickType(c, x) {
  openType = x.id;
  const searching = !!lib.q.trim();
  $$("#cat-panel .type-btn").forEach((b) => {
    const on = b.dataset.type === x.id;
    const p = shownTypes.get(b.dataset.type);
    b.setAttribute("aria-pressed", String(on));
    b.querySelector(".type-status")?.remove();
    const status = p && typeStatus(p.c, p.x, on, searching);
    if (status) b.querySelector(".type-text").append(status);
  });
  if (isPhone()) { openTypeSheet(c, x); return; }
  renderTypeDetail(c, x, $("#type-detail"));
  // between phone and desktop the card sits under the list: bring it into view
  if (matchMedia("(max-width: 1000px)").matches) $("#type-detail").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "nearest" });
}

function openTypeSheet(c, x) {
  renderTypeDetail(c, x, $("#type-sheet-body"));
  const dlg = $("#type-sheet");
  if (!dlg.open) dlg.showModal();
}
$("#type-sheet .sheet-close").addEventListener("click", () => $("#type-sheet").close());
$("#type-sheet").addEventListener("click", (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });

// ---------- measured values ----------
function metricWord(m, v) {
  return inLang(m.words[m.steps.filter((s) => v >= s).length]);
}
function metricFrac(s, v) {
  const f = s.log ? Math.log(v / s.log[0]) / Math.log(s.log[1] / s.log[0])
    : s.invert ? (s.max + 1 - v) / s.max : v / s.max;
  return Math.min(1, Math.max(0.04, f));
}
// "6.5 Mohs (high durability)"; short = without the word (list view)
function metricText(m, v, short = false) {
  if (v == null) return el("span", { class: "mv muted", text: "—" });
  let tpl = inLang(m.fmt);
  if (short && tpl.includes("{v}")) tpl = tpl.replace(/:? ?\{w\}/, "");
  const word = metricWord(m, v);
  const text = tpl.replace("{v}", fmt(v, 2)).replace("{w}", word);
  return el("span", { class: "mv" }, el("b", { text }),
    short || inLang(m.fmt).includes("{w}") ? null : el("span", { class: "muted", text: ` (${word})` }));
}
function metricRow(m, v) {
  return [
    el("dt", { text: inLang(m.label) }),
    el("dd", { class: "metric" },
      v == null ? null : el("span", { class: "bar", "aria-hidden": "true" }, el("i", { style: `width:${Math.round(metricFrac(m.scale, v) * 100)}%` })),
      metricText(m, v)),
  ];
}

function priceSigns(p) {
  return el("span", { class: "price" },
    el("span", { "aria-hidden": "true" }, "₸".repeat(p), el("span", { class: "off", text: "₸".repeat(3 - p) })),
    el("span", { class: "sr-only", text: t(`cats.price${p}`) }));
}

function placeOf(x) {
  const ext = LIB_FILTERS.exterior(x);
  const int = LIB_FILTERS.interior(x);
  return ext && int ? t("library.place.both") : ext ? t("library.place.ext") : int ? t("library.place.int") : "";
}

// Steel products that suppliers publish live prices for (prices.js).
// [price group, words the product name must have]
const LIVE_PRICE = {
  rebar: ["rebar", /[АA]500/], "profiled-sheet": ["profnastil"], steel: ["channel"], "carbon-steel": ["angle"], "mild-steel": ["sheet"],
};
function livePrice(x) {
  const [group, words] = LIVE_PRICE[x.id] || [];
  if (!group || typeof loadPrices !== "function") return null;
  const box = el("span", { class: "live-price" });
  loadPrices().then((d) => {
    const items = d.items.filter((i) => i.group === group && (!words || words.test(i.name)));
    if (!items.length) return;
    const units = {};
    items.forEach((i) => { units[i.unit] = (units[i.unit] || 0) + 1; });
    const unit = Object.keys(units).sort((a, b) => units[b] - units[a])[0];
    const min = Math.min(...items.filter((i) => i.unit === unit).map((i) => i.price));
    box.replaceChildren(el("a", {
      href: "#tool/prices",
      onclick: (e) => { e.preventDefault(); $("#type-sheet").close(); priceGroup = group; priceShown = 40; showTab("prices"); },
    }, t("library.livePrice").replace("{p}", `${fmt(min, 0)} ₸ / ${unit}`)));
  }).catch(() => {});
  return box;
}

function renderTypeDetail(c, x, target) {
  if (!target) return;
  const name = inLang(x.name);
  const photos = photosOf(x.id);
  const vi = Math.min(lib.variant[x.id] || 0, Math.max(photos.length - 1, 0));
  const ph = photos[vi];
  const leave = (fn) => () => { $("#type-sheet").close(); fn(); };   // tool buttons close the phone sheet first
  const figure = el("figure", { class: `td-photo${ph ? "" : " no-photo"}` });
  if (ph) {
    const img = el("img", { alt: name, referrerpolicy: "no-referrer" });
    figure.append(img,
      photos.length > 1 ? el("div", { class: "td-variants", role: "radiogroup", "aria-label": t("library.colours") },
        photos.map((p, i) => el("button", {
          type: "button", role: "radio", "aria-checked": String(i === vi),
          onclick: () => { lib.variant[x.id] = i; renderTypeDetail(c, x, target); target.querySelector(`.td-variants [aria-checked="true"]`)?.focus(); },
        }, el("span", { class: "dot", style: `--c:${p.color}` }), inLang(p.label)))) : null,
      el("button", { class: "td-expand", type: "button", "aria-label": t("library.expand"), title: t("library.expand"), onclick: () => openPhoto(ph, name) }, icon("expand")));
    loadPhoto(img, photoUrl(ph, 500));
  }
  const place = placeOf(x);
  target.replaceChildren(
    el("div", { class: "td-top" },
      el("div", { class: "td-photo-col" }, figure, ph ? el("p", { class: "td-credit" }, photoCredit(ph)) : null),
      el("div", { class: "td-main" },
        el("div", { class: "td-head" },
          el("h4", { id: target.id === "type-sheet-body" ? "type-sheet-title" : null, text: name }),
          el("span", { class: "chip-s", text: inLang(MATERIAL_KINDS[x.kind]) }),
          place ? el("span", { class: "chip-s", text: place }) : null,
          x.eco ? el("span", { class: "chip-s eco", text: t("library.eco") }) : null),
        el("p", { class: "td-desc", text: inLang(x.desc) }),
        el("dl", { class: "td-meta" },
          c.metrics.map((m, i) => metricRow(m, x.values[i])),
          el("dt", { text: t("cats.usedFor") }),
          el("dd", { class: "tags" }, x.tags.map((tag) => el("span", { class: "tag" },
            inLang(MATERIAL_TAGS[tag]), el("span", { class: "tag-emoji", "aria-hidden": "true", text: ` ${MATERIAL_TAGS[tag].icon}` })))),
          el("dt", { text: t("cats.price") }),
          el("dd", { class: "price-dd" }, priceSigns(x.price), el("b", { "aria-hidden": "true", text: t(`cats.price${x.price}`) }), livePrice(x))))),
    el("div", { class: "td-actions" },
      el("button", { class: "primary small", type: "button", onclick: leave(() => typeToAnalogs(name)) }, icon("swap"), t("cats.analogs")),
      el("button", { class: "ghost small", type: "button", onclick: leave(() => typeToClimate(name)) }, icon("snow"), t("library.climateFull")),
      el("button", { class: "ghost small", type: "button", onclick: leave(() => askCat(t("cats.askText").replace("{name}", name))) },
        el("img", { class: "btn-cat", src: "/static/icons/bricky.svg", alt: "" }), t("cats.ask")),
      el("button", { class: "ghost small", type: "button", onclick: () => addToProject(name) }, icon("box"), t("library.addProject"))));
}

// "Add to project": the type goes to the current project's chosen materials.
function addToProject(name) {
  if ((getCurrent().chosen || []).some((m) => m.material === name)) { toast(t("library.already")); return; }
  updateCurrent((p) => { (p.chosen ||= []).unshift({ material: name, date: nowText() }); });
  toast(t("library.added").replace("{project}", getCurrent().name));
}

// "Find analogs": fill in the Analogs form with this type and open it.
function typeToAnalogs(name) {
  const f = $("#analogs-form");
  f.material.value = name;
  showTab("analogs");
  f.preferences.focus({ preventScroll: true });
}

function renderLibrary() {
  renderLibTools();
  renderTiles(true);
  renderCategory();
}
onView("library", renderLibrary);
