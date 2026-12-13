// Material prices: live prices from suppliers' own price lists (server: prices.py, /api/prices).
// Only a few Kazakh suppliers publish prices, all for metal products, so this shows exactly
// what they publish (with their price date and a link back), and for everything else it
// lists suppliers to ask for a quote. A price can be sent to the estimate in one tap.

let priceData = null;
let priceLoading = null;
let priceGroup = "all";
let priceShown = 40;   // rows on screen; "Show more" adds more

const PRICE_GROUPS = ["all", "rebar", "pipe_profile", "pipe", "sheet", "profnastil", "angle", "channel", "beam", "other"];

// Suppliers that don't publish a price list (from the team's research; sites checked).
const QUOTE_SUPPLIERS = [
  { key: "alihan", name: "Alihan Company (Stroyopt.kz)", url: "https://stroyopt.kz/" },
  { key: "tvoydom", name: "Tvoydom.kz", url: "https://tvoydom.kz/" },
  { key: "ktk", name: "Kaztemirkontrakt", url: "https://kaztemirkontrakt.kz/" },
];

function loadPrices() {
  priceLoading ??= api("/api/prices")
    .then((d) => { priceData = d; return d; })
    .catch((err) => { priceLoading = null; throw err; });
  return priceLoading;
}

const localeOf = () => ({ ru: "ru-RU", kk: "kk-KZ", en: "en-US" }[lang] || "en-US");
function dateText(iso) {
  const d = new Date(`${iso}T12:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(localeOf(), { day: "numeric", month: "short", year: "numeric" });
}
function timeText(unix) {
  return new Date(unix * 1000).toLocaleTimeString(localeOf(), { hour: "2-digit", minute: "2-digit" });
}

function renderPriceGroups() {
  const present = new Set((priceData?.items || []).map((i) => i.group));
  $("#price-groups").replaceChildren(...PRICE_GROUPS.filter((g) => g === "all" || present.has(g)).map((g) =>
    el("button", { type: "button", class: "chip", "aria-pressed": String(g === priceGroup), text: t(`prices.groups.${g}`),
      onclick: () => { priceGroup = g; priceShown = 40; renderPriceGroups(); renderPrices(); } })));
}

function matchingPrices() {
  const words = $("#price-q").value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return priceData.items.filter((i) => (priceGroup === "all" || i.group === priceGroup)
    && words.every((w) => `${i.name} ${i.size} ${i.std} ${i.section}`.toLowerCase().includes(w)));
}

function priceRow(i, n) {
  const src = priceData.sources.find((s) => s.id === i.src);
  const label = i.size && !i.name.includes(i.size) ? `${i.name} ${i.size}` : i.name;
  const main = `${fmt(i.price, 2)} ₸`;
  return el("div", { class: "price-row", style: `animation-delay:${Math.min(n, 14) * 22}ms` },
    el("div", { class: "pr-name" },
      el("strong", { text: i.name }),
      el("small", { text: [i.size !== i.name ? i.size : "", i.length, i.std].filter(Boolean).join(" · ") })),
    el("div", { class: "pr-price" },
      i.from ? t("prices.fromTpl").replace("{p}", main) : main,
      el("small", { text: ` / ${i.unit}` }),
      i.price2 ? el("span", { class: "pr-alt", text: `${fmt(i.price2, 2)} ₸ / ${i.unit2}` }) : null),
    el("div", { class: "pr-src" },
      el("a", { href: i.url, target: "_blank", rel: "noopener", text: src?.name || i.src }),
      el("div", { text: i.date ? `${t("prices.date")}: ${dateText(i.date)}` : t("prices.noDate") })),
    el("button", { type: "button", class: "ghost small", text: t("prices.toEstimate"),
      onclick: () => prefillEstimatePrice(label, i.price, i.unit) }));
}

function renderPrices() {
  if (!priceData) return;
  const items = matchingPrices();
  const status = [t("prices.count").replace("{n}", fmt(items.length, 0))];
  priceData.sources.forEach((s) => status.push(s.ok ? `${s.name}: ${fmt(s.count, 0)}` : t("prices.failed").replace("{name}", s.name)));
  status.push(t("prices.read").replace("{time}", timeText(priceData.updated)));
  $("#price-status").textContent = status.join(" · ");
  const rows = items.slice(0, priceShown).map(priceRow);
  if (!items.length) rows.push(el("p", { class: "muted", text: t("prices.none") }));
  if (items.length > priceShown) {
    rows.push(el("button", { type: "button", class: "ghost price-more", text: t("prices.more"),
      onclick: () => { priceShown += 60; renderPrices(); } }));
  }
  $("#price-list").replaceChildren(...rows);
}

function renderQuotes() {
  $("#quote-list").replaceChildren(...QUOTE_SUPPLIERS.map((s) => el("li", {},
    el("a", { href: s.url, target: "_blank", rel: "noopener" },
      el("strong", { text: s.name }),
      el("span", { text: t(`prices.quote.${s.key}`) }),
      el("small", { text: s.url.replace(/^https:\/\/|\/$/g, "") })))));
}

let priceTyping = 0;
$("#price-q").addEventListener("input", () => {
  clearTimeout(priceTyping);
  priceTyping = setTimeout(() => { priceShown = 40; renderPrices(); }, 140);
});

onTab("prices", () => {
  renderQuotes();
  renderPriceGroups();
  if (priceData) { renderPrices(); return; }
  showLoading($("#price-list"));
  $("#price-status").textContent = "";
  loadPrices()
    .then(() => { renderPriceGroups(); renderPrices(); })
    .catch((err) => showError($("#price-list"), err.message === "offline" ? err : new Error("prices_unavailable")));
});
onLang(() => {
  if (currentView !== "tool" || currentTab !== "prices") return;
  renderQuotes();
  renderPriceGroups();
  renderPrices();
});
