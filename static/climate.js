// City climate check: pick a Kazakh town and the materials, and the AI checks them
// against that town's official frost, heat, wind and earthquake numbers.
// The numbers themselves come from static/climate.json (SP RK 2.04-01-2017 and
// SP RK 2.03-30-2017*); the AI only judges them, it never makes them up.

let climateCities = [];
let climateLoaded = null;
let climatePicked = new Set();   // material names ticked in the list

function loadClimate() {
  climateLoaded ??= fetch("/static/climate.json")
    .then((r) => r.json())
    .then((d) => { climateCities = d.cities || []; renderClimateForm(); })
    .catch(() => { climateLoaded = null; });
  return climateLoaded;
}

function cityName(c) { return inLang(c.name); }

// "-31.2" -> "−31,2 °C" (the local number format)
function degrees(n) { return `${fmt(n, 1)} °C`; }

function quakeText(c) {
  if (!c.quake) return t("climate.quakeNone");
  const base = t("climate.quakeText").replace("{a}", c.quake.p475).replace("{b}", c.quake.p2475);
  return c.quake.major ? `${base}. ${t("climate.quakeMajor")}` : base;
}

// Materials the user already has in this project (selection + chosen), so they are one tap away.
function projectMaterials() {
  const p = getCurrent();
  const names = [...(p.selection?.options || []).map((o) => o.name), ...(p.chosen || []).map((c) => c.material)];
  const seen = new Set();
  return names.filter((n) => {
    const key = n.toLowerCase();
    if (!n || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 8);
}

function renderClimateFacts() {
  const c = climateCities.find((x) => x.id === $("#climate-city").value);
  const box = $("#climate-facts");
  if (!c) { box.replaceChildren(); return; }
  const cell = (label, value) => el("div", { class: "fact" },
    el("span", { class: "fact-v", text: value }), el("span", { class: "fact-l", text: label }));
  box.replaceChildren(
    cell(t("climate.winter"), degrees(c.winter)),
    cell(t("climate.low"), degrees(c.low)),
    cell(t("climate.julyHigh"), degrees(c.julyHigh)),
    cell(t("climate.high"), degrees(c.high)),
    cell(t("climate.heatDays"), `${c.heatDays} ${t("climate.days")}`),
    cell(t("climate.wind"), `${fmt(c.windJan, 1)} ${t("climate.ms")}`),
    el("div", { class: "fact wide" }, el("span", { class: "fact-v", text: quakeText(c) }), el("span", { class: "fact-l", text: t("climate.quake") })),
    el("p", { class: "muted small fact-src", text: t("climate.source") }));
}

function renderClimatePicks() {
  const names = projectMaterials();
  for (const n of climatePicked) if (!names.includes(n)) names.push(n);   // keep ones sent here from other tabs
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
  renderClimateFacts();
  renderClimatePicks();
}

// Called from the category list ("Check climate") and anywhere else a material should be checked.
function typeToClimate(name) {
  climatePicked.add(name);
  showTab("climate");
  scrollToSections();
}

$("#climate-city").addEventListener("change", (e) => { store("mm_city", e.target.value); renderClimateFacts(); });

$("#climate-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target;
  const box = $("#climate-result");
  const extra = f.extra.value.split(",").map((s) => s.trim()).filter(Boolean);
  const materials = [...new Set([...climatePicked, ...extra])].slice(0, 6);
  if (!materials.length) { showError(box, new Error("no_materials")); return; }
  const city = climateCities.find((c) => c.id === f.city.value);

  busy(f.querySelector("button[type=submit]"), async () => {
    showLoading(box);
    try {
      const data = await api("/api/climate", { lang, city: f.city.value, materials });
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
        el("p", { class: "muted small", text: t("climate.note") })));
    } catch (err) { showError(box, err); }
  });
});

onTab("climate", () => { loadClimate().then(() => { renderClimatePicks(); renderClimateFacts(); }); });
onLang(() => { if (climateCities.length) renderClimateForm(); });
onProjectChange(() => { if (climateCities.length) renderClimatePicks(); });
