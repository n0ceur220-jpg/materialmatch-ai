// City climate check.
// - A real map of Kazakhstan (Natural Earth outline + GeoNames towns, static/kz-map.json).
//   Tap a town: the map zooms in on it and a floating bubble shows the weather right now
//   (Open-Meteo, via weather.js) and the official climate numbers from the building codes
//   (static/climate.json: SP RK 2.04-01-2017 and SP RK 2.03-30-2017*).
// - Then the AI checks your materials against that town's numbers (it never makes them up).

let climateCities = [];
let kzMap = null;
let climateLoaded = null;
let climatePicked = new Set();   // material names ticked in the list
let mapFull = null;              // the whole country: [x, y, width, height]
let mapView = null;              // what the map shows now
let mapAnim = 0;

function loadClimate() {
  climateLoaded ??= Promise.all([
    fetch("/static/climate.json").then((r) => r.json()),
    fetch("/static/kz-map.json").then((r) => r.json()),
  ]).then(([data, map]) => { climateCities = data.cities || []; kzMap = map; })
    .catch(() => { climateLoaded = null; });
  return climateLoaded;
}

const cityName = (c) => inLang(c.name);
const cityById = (id) => climateCities.find((c) => c.id === id);
const degrees = (n) => `${num(n, 1)} °C`;

function quakeText(c) {
  if (!c.quake) return t("climate.quakeNone");
  const base = t("climate.quakeText").replace("{a}", c.quake.p475).replace("{b}", c.quake.p2475);
  return c.quake.major ? `${base}. ${t("climate.quakeMajor")}` : base;
}

// Materials the user already has in this project (selection + chosen), one tap away.
function projectMaterials() {
  const p = getCurrent();
  const names = [...(p.selection?.options || []).map((o) => o.name), ...(p.chosen || []).map((c) => c.material)];
  const seen = new Set();
  return names.filter((n) => {
    const key = (n || "").toLowerCase();
    if (!n || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 8);
}

// ---------------------------------------------------------------- the map
const SVG_NS = "http://www.w3.org/2000/svg";
function svgEl(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

function buildMap() {
  const box = $("#climate-map");
  if (!kzMap || box.dataset.built) return;
  box.dataset.built = "1";
  mapFull = kzMap.viewBox.split(" ").map(Number);
  mapView = [...mapFull];

  const svg = svgEl("svg", { class: "kz-svg", viewBox: kzMap.viewBox, role: "group" });
  svg.innerHTML = '<defs><radialGradient id="kz-glow" cx="50%" cy="42%" r="62%">'
    + '<stop offset="0" stop-color="#e5262d" stop-opacity=".18"/><stop offset="1" stop-color="#e5262d" stop-opacity="0"/>'
    + "</radialGradient></defs>";   // fixed shapes from this file only
  const world = svgEl("g");
  world.append(svgEl("path", { class: "kz-land", d: kzMap.outline }), svgEl("path", { class: "kz-shade", d: kzMap.outline }));
  kzMap.lakes.forEach((l) => world.append(svgEl("path", { class: "kz-lake", d: l.d })));
  const towns = svgEl("g");
  climateCities.forEach((c) => {
    const pos = kzMap.cities[c.id];
    if (!pos) return;
    const g = svgEl("g", { class: "city", "data-city": c.id, tabindex: "0", role: "button", transform: `translate(${pos[0]} ${pos[1]})` });
    const label = svgEl("text", { class: "label", "text-anchor": "middle" });
    g.append(svgEl("circle", { class: "hit" }), svgEl("circle", { class: "halo" }), svgEl("circle", { class: "dot" }), label);
    towns.append(g);
  });
  world.append(towns);
  svg.append(world);

  box.replaceChildren(svg,
    el("button", { type: "button", class: "btn ghost small map-reset", hidden: true, onclick: () => zoomOut() },
      icon("arrow"), el("span", { "data-map": "zoomOut" })),
    el("span", { class: "map-hint" }, icon("pin"), el("span", { "data-map": "hint" })),
    el("span", { class: "map-credit", text: "Natural Earth · GeoNames · Open-Meteo" }));
  $(".map-reset .ico", box).style.transform = "scaleX(-1)";   // the arrow points back

  svg.addEventListener("click", (e) => {
    const g = e.target.closest(".city");
    if (g) selectCity(g.dataset.city);
    else if ($("#map-bubble")) zoomOut();
  });
  svg.addEventListener("keydown", (e) => {
    const g = e.target.closest?.(".city");
    if (g && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); selectCity(g.dataset.city); }
  });
  new ResizeObserver(() => { sizeMarks(); const b = $("#map-bubble"); if (b) placeBubble(b, b.dataset.city); }).observe(svg);
  labelMap();
  sizeMarks();
}

// Names and texts on the map (again whenever the language changes).
function labelMap() {
  const svg = $(".kz-svg");
  if (!svg) return;
  svg.setAttribute("aria-label", t("climate.mapLabel"));
  $$(".city", svg).forEach((g) => {
    const c = cityById(g.dataset.city);
    g.querySelector(".label").textContent = cityName(c);
    g.setAttribute("aria-label", `${cityName(c)}, ${inLang(c.region)}`);
  });
  $$("[data-map]", $("#climate-map")).forEach((n) => (n.textContent = t(n.dataset.map === "hint" ? "climate.mapHint" : "climate.zoomOut")));
}

// Dots and names stay the same size on screen while the map zooms.
function sizeMarks() {
  const svg = $(".kz-svg");
  if (!svg || !mapView) return;
  const u = mapView[2] / (svg.getBoundingClientRect().width || 1);   // map units per screen pixel
  $$(".city", svg).forEach((g) => {
    g.querySelector(".hit").setAttribute("r", 18 * u);
    g.querySelector(".halo").setAttribute("r", 7 * u);
    g.querySelector(".dot").setAttribute("r", 5.5 * u);
    const label = g.querySelector(".label");
    label.setAttribute("y", -12 * u);
    label.style.fontSize = `${13 * u}px`;
    label.style.strokeWidth = `${4 * u}px`;
  });
}

function setView(v) {
  mapView = v;
  $(".kz-svg")?.setAttribute("viewBox", v.map((x) => x.toFixed(2)).join(" "));
  sizeMarks();
}

// Smoothly move the map to another view (zoom in on a town, or back out).
function animateView(to, ms = 700) {
  cancelAnimationFrame(mapAnim);
  const from = [...mapView];
  if (reduceMotion) { setView(to); return Promise.resolve(); }
  const start = performance.now();
  return new Promise((done) => {
    const step = (now) => {
      const k = Math.min(1, (now - start) / ms);
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;   // ease in and out
      setView(from.map((v, i) => v + (to[i] - v) * e));
      if (k < 1) mapAnim = requestAnimationFrame(step); else done();
    };
    mapAnim = requestAnimationFrame(step);
  });
}

// The view around one town (2.4x closer). On wide screens the town sits left of the
// middle, so the bubble has room on the right; near the east edge it flips.
function townView(id) {
  const [x, y] = kzMap.cities[id];
  const [, , W, H] = mapFull;
  const w = W / 2.4, h = H / 2.4;
  const wide = $("#climate-map").clientWidth > 760;
  let vx = x - w * (wide ? 0.32 : 0.5);
  let vy = y - h * 0.5;
  vx = Math.max(-W * 0.04, Math.min(vx, W * 1.04 - w));
  vy = Math.max(-H * 0.04, Math.min(vy, H * 1.04 - h));
  return [vx, vy, w, h];
}

// Towns that are inside the zoomed view show their names.
function markNear(view) {
  const [vx, vy, vw, vh] = view;
  $$(".city").forEach((g) => {
    const [x, y] = kzMap.cities[g.dataset.city];
    g.classList.toggle("near", x > vx && x < vx + vw && y > vy && y < vy + vh);
  });
}

async function selectCity(id, { zoom = true } = {}) {
  const c = cityById(id);
  if (!c) return;
  $("#climate-city").value = id;
  store("mm_city", id);
  $$(".city").forEach((g) => g.classList.toggle("on", g.dataset.city === id));
  renderClimateNow();
  if (!zoom || !kzMap || !$(".kz-svg")) return;
  $("#map-bubble")?.remove();
  const view = townView(id);
  $("#climate-map").classList.add("zoomed");
  $(".map-hint").hidden = true;
  markNear(view);
  await animateView(view);
  if ($("#climate-city").value !== id) return;   // another town was picked meanwhile
  openBubble(c);
  loadWeather().then(() => { const b = $("#map-bubble"); if (b?.dataset.city === id) { fillBubble(b, c); placeBubble(b, id); } renderClimateNow(); });
}

function zoomOut() {
  $("#map-bubble")?.remove();
  $(".map-reset").hidden = true;
  $(".map-hint").hidden = false;
  $("#climate-map").classList.remove("zoomed");
  animateView(mapFull);
}

// ---------------------------------------------------------------- the floating bubble
function openBubble(c) {
  const box = $("#climate-map");
  const b = el("div", { class: "map-bubble", id: "map-bubble", role: "dialog", "data-city": c.id, "aria-label": cityName(c) });
  box.append(b);
  fillBubble(b, c);
  placeBubble(b, c.id);
  $(".map-reset").hidden = false;
}

function factsGrid(c) {
  const fact = (label, value, wide) => el("div", { class: "fact" + (wide ? " wide" : "") },
    el("span", { class: "fact-v", text: value }), el("span", { class: "fact-l", text: label }));
  return el("div", { class: "facts" },
    fact(t("climate.winter"), degrees(c.winter)),
    fact(t("climate.low"), degrees(c.low)),
    fact(t("climate.high"), degrees(c.high)),
    fact(t("climate.julyHigh"), degrees(c.julyHigh)),
    fact(t("climate.heatDays"), `${c.heatDays} ${t("climate.days")}`),
    fact(t("climate.wind"), `${num(c.windJan, 1)} ${t("climate.ms")}`),
    fact(t("climate.quake"), quakeText(c), true));
}

function fillBubble(b, c) {
  const w = weatherData?.towns?.[c.id];
  b.replaceChildren(
    el("div", { class: "bubble-head" },
      el("div", {}, el("h3", { text: cityName(c) }), el("p", { class: "muted", text: inLang(c.region) })),
      el("button", { type: "button", class: "ghost small icon-btn", "aria-label": t("climate.close"), onclick: () => zoomOut() }, icon("close"))),
    el("div", { class: "bubble-sec" }, w ? weatherBlock(w) : el("p", { class: "muted small", text: t(weatherFailed ? "weather.unavailable" : "weather.loading") })),
    el("div", { class: "bubble-sec" }, el("span", { class: "field-title", text: t("climate.official") }), factsGrid(c)),
    el("div", { class: "btn-row" },
      el("button", { type: "button", class: "primary small", text: t("climate.checkHere").replace("{city}", cityName(c)), onclick: goToMaterials })),
    el("p", { class: "bubble-src", text: t("climate.bubbleSrc") }));
}

// Next to the town on wide screens (right of it, or left near the east edge); under the map on phones.
function placeBubble(b, id) {
  if (!b || !kzMap.cities[id]) return;
  if (matchMedia("(max-width: 760px)").matches) {
    b.style.left = b.style.top = "";
    b.style.setProperty("--ox", "50%");
    b.style.setProperty("--oy", "0%");
    return;
  }
  const svg = $(".kz-svg"), box = $("#climate-map");
  const pt = svg.createSVGPoint();
  [pt.x, pt.y] = kzMap.cities[id];
  const s = pt.matrixTransform(svg.getScreenCTM());
  const r = box.getBoundingClientRect();
  const sx = s.x - r.left, sy = s.y - r.top;
  const bw = b.offsetWidth, bh = b.offsetHeight;
  const gap = 90;   // clear of the town's name, which sits centred above the dot
  const toRight = sx + gap + bw <= r.width - 12 || sx < r.width / 2;
  const left = Math.max(12, Math.min(toRight ? sx + gap : sx - gap - bw, r.width - bw - 12));
  const top = Math.max(12, Math.min(sy - bh / 2, r.height - bh - 12));
  b.style.left = `${left}px`;
  b.style.top = `${top}px`;
  b.style.setProperty("--ox", toRight ? "0%" : "100%");
  b.style.setProperty("--oy", `${Math.round(Math.max(0, Math.min(1, (sy - top) / bh)) * 100)}%`);
}

function goToMaterials() {
  const target = $("#climate-picks").closest("div");
  target.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
  setTimeout(() => $("#climate-form").extra.focus({ preventScroll: true }), reduceMotion ? 0 : 450);
}

// ---------------------------------------------------------------- the form
// Under the town list: the weather now and the key numbers, plus "Show on map".
function renderClimateNow() {
  const c = cityById($("#climate-city").value);
  const box = $("#climate-now");
  if (!c) { box.replaceChildren(); return; }
  const w = weatherData?.towns?.[c.id];
  const fact = (label, value) => el("span", {}, `${label}: `, el("b", { text: value }));
  box.replaceChildren(
    w ? wxIcon(wxInfo(w.code, w.day).ico) : null,
    w ? el("span", { class: "wx-temp", text: deg(w.temp, 1) }) : null,
    el("div", { class: "cn-facts" },
      fact(t("climate.winter"), degrees(c.winter)),
      fact(t("climate.heatDays"), `${c.heatDays} ${t("climate.days")}`),
      fact(t("climate.quake"), c.quake
        ? `${c.quake.p475 === c.quake.p2475 ? c.quake.p475 : `${c.quake.p475}–${c.quake.p2475}`} ${t("climate.points")}`
        : t("climate.quakeShort"))),
    el("button", { type: "button", class: "link-btn", text: t("climate.showMap"), onclick: () => {
      $("#climate-map").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
      selectCity(c.id);
    } }));
}

function renderClimatePicks() {
  const names = projectMaterials();
  for (const n of climatePicked) if (!names.includes(n)) names.push(n);   // ones sent here from other screens
  const box = $("#climate-picks");
  if (!names.length) { box.replaceChildren(el("span", { class: "muted small", text: t("climate.noPicks") })); return; }
  box.replaceChildren(...names.map((n) => el("button", {
    type: "button", class: "chip", "aria-pressed": String(climatePicked.has(n)), text: n,
    onclick: (e) => {
      if (climatePicked.has(n)) climatePicked.delete(n); else climatePicked.add(n);
      e.currentTarget.setAttribute("aria-pressed", String(climatePicked.has(n)));
    } })));
}

function renderClimateForm() {
  const select = $("#climate-city");
  const keep = select.value || store("mm_city") || "astana";
  const sorted = [...climateCities].sort((a, b) => cityName(a).localeCompare(cityName(b), lang));
  select.replaceChildren(...sorted.map((c) => el("option", { value: c.id, text: cityName(c) })));
  select.value = sorted.some((c) => c.id === keep) ? keep : sorted[0]?.id;
  $$(".city").forEach((g) => g.classList.toggle("on", g.dataset.city === select.value));
  renderClimateNow();
  renderClimatePicks();
}

// From search or the Home weather card: open the climate tool at one town.
function openCity(id) {
  showTab("climate");
  loadClimate().then(() => {
    buildMap();
    renderClimateForm();
    requestAnimationFrame(() => selectCity(id));
  });
}

// From the material categories ("Check climate"): tick it and open the tool.
function typeToClimate(name) {
  climatePicked.add(name);
  showTab("climate");
}

$("#climate-city").addEventListener("change", (e) => selectCity(e.target.value));

$("#climate-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target;
  const box = $("#climate-result");
  const extra = f.extra.value.split(",").map((s) => s.trim()).filter(Boolean);
  const materials = [...new Set([...climatePicked, ...extra])].map((m) => m.slice(0, 200)).slice(0, 6);
  if (!materials.length) { showError(box, new Error("no_materials")); return; }
  const city = cityById(f.city.value);
  if (!city) { showError(box, new Error("bad_city")); return; }

  busy(f.querySelector("button[type=submit]"), async () => {
    showLoading(box);
    try {
      const data = await api("/api/climate", { lang, city: city.id, materials });
      updateCurrent((p) => {
        (p.climate ??= []).unshift({ city: cityName(city), verdicts: data.verdicts, summary: data.summary, date: nowText() });
        p.climate = p.climate.slice(0, 20);
      });
      box.replaceChildren(el("div", { class: "results" },
        data.verdicts.map((v) => el("article", { class: `option verdict-${v.verdict}` },
          el("h3", {}, v.name, el("span", { class: `badge v-${v.verdict}`, text: t(`climate.v.${v.verdict}`) })),
          el("p", { text: v.reason }),
          v.tip ? [el("div", { class: "field-title", text: t("climate.tip") }), el("div", { text: v.tip })] : null)),
        data.summary ? el("div", { class: "summary" },
          el("strong", { text: `${t("climate.summary")}: ${cityName(city)}` }), el("div", { text: data.summary })) : null,
        el("p", { class: "muted small note-line", text: t("climate.note") })));
      revealResult(box);
    } catch (err) { showError(box, err); }
  });
});

onTab("climate", () => {
  loadClimate().then(() => {
    buildMap();
    renderClimateForm();
    loadWeather().then(() => { renderClimateNow(); const b = $("#map-bubble"); if (b) fillBubble(b, cityById(b.dataset.city)); });
  });
});
onLang(() => {
  if (!climateCities.length) return;
  labelMap();
  renderClimateForm();
  const b = $("#map-bubble");
  if (b) { fillBubble(b, cityById(b.dataset.city)); placeBubble(b, b.dataset.city); }
});
onProjectChange(() => { if (climateCities.length) renderClimatePicks(); });
// the town list and the Home weather card need the towns early (small file)
loadClimate();
