// Live weather for the climate towns.
// The numbers come from our server (/api/weather), which asks Open-Meteo for all
// 19 towns at once and reuses the answer for 15 minutes. If our server can't get them
// (free hosts share one internet address, and Open-Meteo limits each address), the
// browser asks Open-Meteo itself, the same way. This file turns them into
// icons, words and a little advice for the building site (simple, well-known rules,
// not AI). Used by the climate map (climate.js) and the weather card on Home.

let weatherData = null;      // { updated, towns: { id: {...} } } once loaded
let weatherFailed = false;
let weatherLoading = null;
let weatherViaBrowser = false;   // our server couldn't get it this time: ask Open-Meteo from here

// Ask Open-Meteo straight from the browser (same request and the same shape as /api/weather).
async function weatherFromBrowser() {
  await loadClimate();
  const towns = climateCities;
  if (!towns.length) throw new Error("weather_unavailable");
  const params = new URLSearchParams({
    latitude: towns.map((c) => c.lat).join(","),
    longitude: towns.map((c) => c.lon).join(","),
    current: "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,wind_gusts_10m,precipitation,is_day",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,wind_gusts_10m_max",
    forecast_days: "4", wind_speed_unit: "ms", timezone: "auto",
  });
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
  if (!res.ok) throw new Error("weather_unavailable");
  let raw = await res.json();
  if (!Array.isArray(raw)) raw = [raw];
  if (raw.length !== towns.length) throw new Error("weather_unavailable");
  const round = (v, d = 1) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : null);
  const town = (r) => {
    const c = r.current || {}, d = r.daily || {};
    const at = (k, i) => (d[k] || [])[i];
    return {
      time: String(c.time || ""), temp: round(c.temperature_2m), feels: round(c.apparent_temperature),
      humidity: round(c.relative_humidity_2m, 0), code: Number.isInteger(c.weather_code) ? c.weather_code : null,
      wind: round(c.wind_speed_10m), gusts: round(c.wind_gusts_10m), rain: round(c.precipitation), day: c.is_day !== 0,
      days: (d.time || []).slice(0, 4).map((date, i) => ({
        date: String(date), code: Number.isInteger(at("weather_code", i)) ? at("weather_code", i) : null,
        max: round(at("temperature_2m_max", i)), min: round(at("temperature_2m_min", i)),
        rain: round(at("precipitation_sum", i)), gusts: round(at("wind_gusts_10m_max", i)),
      })),
    };
  };
  return { updated: Math.floor(Date.now() / 1000), towns: Object.fromEntries(towns.map((c, i) => [c.id, town(raw[i])])) };
}

function loadWeather(force = false) {
  const fresh = weatherData && Date.now() / 1000 - weatherData.updated < 600;
  if (fresh && !force) return Promise.resolve(weatherData);
  weatherLoading ??= (weatherViaBrowser ? weatherFromBrowser()
    : api("/api/weather")
      // the server couldn't get the weather (e.g. Open-Meteo's limit): the browser asks Open-Meteo itself
      .then((d) => (d.fallback ? Promise.reject(new Error("fallback")) : d))
      .catch((err) => {
        if (err.message === "offline") throw err;
        weatherViaBrowser = true;
        return weatherFromBrowser();
      }))
    .then((d) => { weatherData = d; weatherFailed = false; return d; })
    .catch(() => { weatherFailed = true; return weatherData; })
    .finally(() => { weatherLoading = null; });
  return weatherLoading;
}

// WMO weather code -> [text key, icon]
const WX = {
  0: ["clear", "sun"], 1: ["mainlyClear", "partly"], 2: ["partly", "partly"], 3: ["overcast", "cloud"],
  45: ["fog", "fog"], 48: ["fog", "fog"],
  51: ["drizzle", "drizzle"], 53: ["drizzle", "drizzle"], 55: ["drizzle", "drizzle"],
  56: ["freezingRain", "rain"], 57: ["freezingRain", "rain"],
  61: ["rain", "rain"], 63: ["rain", "rain"], 65: ["rain", "rain"], 66: ["freezingRain", "rain"], 67: ["freezingRain", "rain"],
  71: ["snow", "snow"], 73: ["snow", "snow"], 75: ["snow", "snow"], 77: ["snow", "snow"],
  80: ["showers", "rain"], 81: ["showers", "rain"], 82: ["showers", "rain"],
  85: ["snowShowers", "snow"], 86: ["snowShowers", "snow"],
  95: ["storm", "storm"], 96: ["storm", "storm"], 99: ["storm", "storm"],
};
function wxInfo(code, day = true) {
  const [key, ico] = WX[code] || ["overcast", "cloud"];
  return { key, ico: !day && ico === "sun" ? "moon" : !day && ico === "partly" ? "cloud" : ico };
}

// Weather icons (24 x 24, strokes; fixed shapes from this file only)
const WX_ICONS = {
  sun: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5V5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/>',
  moon: '<path d="M19.5 14.5A7.5 7.5 0 1 1 9.5 4.5a6 6 0 0 0 10 10Z"/>',
  partly: '<path d="M8.5 3v1.5M3.5 8.5H5M5 5l1 1M12 5l-1 1"/><path d="M5.6 11A3.5 3.5 0 0 1 11.6 7"/><path d="M7.5 19.5h10a3.6 3.6 0 0 0 .4-7.2 5 5 0 0 0-9.6-1.1 4.2 4.2 0 0 0-.8 8.3Z"/>',
  cloud: '<path d="M7 18.5h10.5a4 4 0 0 0 .5-8 5.5 5.5 0 0 0-10.6-1.4A4.7 4.7 0 0 0 7 18.5Z"/>',
  fog: '<path d="M7 13.5h10.5a3.6 3.6 0 0 0 .4-7.2 5 5 0 0 0-9.6-1.1A4.2 4.2 0 0 0 7 13.5Z"/><path d="M4 17h16M6 20.5h12"/>',
  drizzle: '<path d="M7 14.5h10.5a3.8 3.8 0 0 0 .5-7.6 5.3 5.3 0 0 0-10.3-1.3A4.4 4.4 0 0 0 7 14.5Z"/><path d="M9 18v.5M12 19.5v.5M15 18v.5"/>',
  rain: '<path d="M7 14.5h10.5a3.8 3.8 0 0 0 .5-7.6 5.3 5.3 0 0 0-10.3-1.3A4.4 4.4 0 0 0 7 14.5Z"/><path d="m9 17.5-1 3M13 17.5l-1 3M17 17.5l-1 3"/>',
  snow: '<path d="M7 14h10.5a3.8 3.8 0 0 0 .5-7.6 5.3 5.3 0 0 0-10.3-1.3A4.4 4.4 0 0 0 7 14Z"/><path d="M8.5 18h.01M12 19.5h.01M15.5 18h.01M10 21.5h.01M14 21.5h.01"/>',
  storm: '<path d="M7 14h10.5a3.8 3.8 0 0 0 .5-7.6 5.3 5.3 0 0 0-10.3-1.3A4.4 4.4 0 0 0 7 14Z"/><path d="m12.5 14-2.5 4h3l-2 4"/>',
};
function wxIcon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", `wx-ico ${name}`);
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = WX_ICONS[name] || WX_ICONS.cloud;
  return svg;
}

// Advice for the building site today (rules of thumb, shown as notes, not as AI):
// - winter concreting: daily average below +5 °C with frost
// - gusts of 15 m/s or more: lifting and roof work become risky
// - rain or snow: keep materials covered
// - 30 °C or more: keep fresh concrete and plaster moist
function siteTips(w) {
  const today = w.days?.[0];
  const tips = [];
  if (today && today.max != null && today.min != null && (today.max + today.min) / 2 < 5 && today.min < 0) tips.push("frost");
  if (Math.max(w.gusts ?? 0, today?.gusts ?? 0) >= 15) tips.push("wind");
  const wetNow = [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 71, 73, 75, 77, 80, 81, 82, 85, 86, 95, 96, 99].includes(w.code);
  if (wetNow || (w.rain ?? 0) > 0 || (today?.rain ?? 0) >= 1) tips.push("wet");
  if ((today?.max ?? -99) >= 30) tips.push("heat");
  return tips;
}

const deg = (v, d = 0) => (v == null ? "" : `${num(v, d)}°`);

function dayName(iso, i) {
  if (i === 0) return t("weather.today");
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString({ ru: "ru-RU", kk: "kk-KZ", en: "en-US" }[lang] || "en-US", { weekday: "short" });
}

// The weather right now (+ the next days and today's site notes, if wanted).
function weatherBlock(w, { days = true, tips = true } = {}) {
  const info = wxInfo(w.code, w.day);
  const wind = `${t("weather.wind")} ${num(w.wind ?? 0)} ${t("climate.ms")}`
    + (w.gusts != null ? `, ${t("weather.gusts")} ${num(w.gusts)}` : "")
    + (w.humidity != null ? ` · ${t("weather.humidity")} ${fmt(w.humidity, 0)}%` : "");
  const parts = [el("div", { class: "wx-now" },
    wxIcon(info.ico),
    el("span", { class: "wx-temp", text: deg(w.temp, 1) }),
    el("span", { class: "wx-desc" },
      el("strong", { text: t(`weather.codes.${info.key}`) }),
      w.feels != null ? el("span", { text: t("weather.feels").replace("{t}", deg(w.feels)) }) : null,
      el("span", { text: wind })))];
  if (days && w.days?.length) {
    parts.push(el("div", { class: "wx-days" }, w.days.map((d, i) => {
      const di = wxInfo(d.code, true);
      return el("div", { class: "wx-day", title: t(`weather.codes.${di.key}`) },
        el("span", { text: dayName(d.date, i) }), wxIcon(di.ico),
        el("b", { text: deg(d.max) }), el("span", { class: "muted", text: deg(d.min) }));
    })));
  }
  if (tips) {
    const list = siteTips(w);
    if (list.length) parts.push(el("span", { class: "field-title", text: t("weather.tipsTitle") }),
      el("ul", { class: "wx-tips" }, list.map((k) => el("li", { text: t(`weather.tips.${k}`) }))));
  }
  return parts;
}

// The weather card on Home: your town right now (the last town you picked, Astana at first).
function renderHomeWeather() {
  const card = $("#home-weather");
  if (!card) return;
  const id = store("mm_city") || "astana";
  const town = typeof climateCities !== "undefined" ? climateCities.find((c) => c.id === id) : null;
  const w = weatherData?.towns?.[id];
  const go = el("span", { class: "quick-go", "aria-hidden": "true" }, icon("arrow"));
  if (!town || !w) {
    card.replaceChildren(el("span", { class: "quick-ico tag-ico", "aria-hidden": "true" }, icon("climate")),
      el("span", { class: "quick-text" }, el("strong", { text: t("home.weatherTitle") }), el("span", { class: "muted", text: t("home.weatherText") })), go);
    if (!weatherFailed) loadClimate().then(loadWeather).then((d) => { if (d?.towns?.[id] && currentView === "home") renderHomeWeather(); });
    return;
  }
  const info = wxInfo(w.code, w.day);
  card.replaceChildren(wxIcon(info.ico),
    el("span", { class: "quick-text" },
      el("strong", {}, `${inLang(town.name)} `, el("span", { class: "wx-temp", text: deg(w.temp, 1) })),
      el("span", { class: "muted", text: `${t(`weather.codes.${info.key}`)} · ${t("weather.wind")} ${num(w.wind ?? 0)} ${t("climate.ms")}` })),
    go);
}
