// Moving scenery: the night sky behind the page, the little building site under
// the hero (crane swinging a pallet of bricks, pixel Bricky walking about),
// the header that hides while you scroll down, and gentle fade-ins.
// All drawings are fixed shapes from this file (never user or AI text).
// With "reduce motion" switched on in the system, everything stays still.

const calmMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const SVG_NS = "http://www.w3.org/2000/svg";

// Pixel art -> SVG rects. `rows` is a list of strings, one character per pixel;
// `colors` maps a character to a colour ("." = empty).
function pixels(rows, colors, x0 = 0, y0 = 0, size = 1) {
  let out = "";
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const c = colors[row[x]];
      if (!c) continue;
      let w = 1;   // merge runs of the same colour into one rect
      while (row[x + w] === row[x]) w++;
      out += `<rect x="${x0 + x * size}" y="${y0 + y * size}" width="${w * size}" height="${size}" fill="${c}"/>`;
      x += w - 1;
    }
  });
  return out;
}

function svg(viewBox, inner, cls) {
  const node = document.createElementNS(SVG_NS, "svg");
  node.setAttribute("viewBox", viewBox);
  node.setAttribute("aria-hidden", "true");
  node.setAttribute("shape-rendering", "crispEdges");
  if (cls) node.setAttribute("class", cls);
  node.innerHTML = inner;   // fixed shapes from this file only
  return node;
}

// ---------- Pixel Bricky (chubby grey cat, facing right) ----------
const CAT_COLORS = { G: "#8e9299", D: "#6c7077", L: "#b9bcc1", K: "#1d1d21", P: "#e9a3ad", Y: "#a6c85a" };
const CAT_BODY = [
  "............D...D.",
  "...........DGD.DGD",
  "...........GGGGGGG",
  "...........GYKGYKG",
  "D..........GGGPGGG",
  "GD.........GGLLLGG",
  ".G...GGGGGGGGGGGG.",
  ".GGGGGGGGGGGGGGGG.",
  "..GGGLLLLLLLGGGGG.",
  "..GGGGLLLLLGGGGGG.",
  "..GGGGGGGGGGGGGGG.",
];
const CAT_LEGS = [
  ["...DD..DD..DD..DD.", "...DD..DD..DD..DD."],
  ["....DD..DD..DD.DD.", "....DD...DD..DD..."],
];
function pixelCat() {
  return svg("0 0 18 13",
    pixels(CAT_BODY, CAT_COLORS)
    + `<g class="pc-legs a">${pixels(CAT_LEGS[0], CAT_COLORS, 0, 11)}</g>`
    + `<g class="pc-legs b">${pixels(CAT_LEGS[1], CAT_COLORS, 0, 11)}</g>`,
    "pixel-cat");
}

// ---------- Sky: stars + drifting pixel clouds (fixed behind the whole page) ----------
const CLOUD = [
  "......WWWW..........",
  "....WWWWWWWW..WWW...",
  "..WWWWWWWWWWWWWWWWW.",
  "WWWWWWWWWWWWWWWWWWWW",
];
function buildSky() {
  const sky = el("div", { class: "sky", "aria-hidden": "true" });
  for (let i = 0; i < 46; i++) {
    sky.append(el("span", { class: "star",
      style: `left:${(i * 37.7) % 100}%;top:${(i * 53.3) % 70}%;--d:${(i % 7) * .6}s;--s:${i % 5 === 0 ? 2 : 1}px` }));
  }
  [[8, 30, 90, 6], [22, 18, 140, 4], [40, 24, 120, 5], [58, 14, 160, 3], [72, 32, 110, 4]].forEach(([top, delay, dur, scale], i) => {
    const c = svg("0 0 20 4", pixels(CLOUD, { W: "#ffffff" }), "cloud");
    c.style.cssText = `top:${top}%;width:${scale * 20}px;animation-duration:${dur}s;animation-delay:-${delay + i * 17}s`;
    sky.append(c);
  });
  document.body.prepend(sky);
}

// ---------- Building site strip under the hero ----------
const TREE = [
  "...g...",
  "..ggg..",
  ".ggGgg.",
  "..ggg..",
  ".gggGg.",
  "gggggGg",
  "...b...",
  "...b...",
];
const TREE_COLORS = { g: "#3f7a4a", G: "#5b9a5e", b: "#6b4a32" };
function buildSite() {
  const hero = $(".hero-text");
  if (!hero) return;
  const tree = (x, s) => `<g class="sway" style="transform-origin:${x + 3.5 * s}px 88px">${pixels(TREE, TREE_COLORS, x, 88 - 8 * s, s)}</g>`;
  // crane: lattice mast, jib, counterweight, and a cable + pallet that swings
  const crane = `
    <g class="crane">
      <rect x="236" y="20" width="6" height="68" fill="#d9ab0b"/>
      ${Array.from({ length: 8 }, (_, i) => `<rect x="237" y="${24 + i * 8}" width="4" height="1" fill="#8a6c06"/>`).join("")}
      <rect x="176" y="18" width="92" height="4" fill="#f5c518"/>
      <rect x="258" y="22" width="10" height="7" fill="#55555c"/>
      <rect x="234" y="12" width="10" height="7" fill="#f5c518"/>
      <rect x="236" y="14" width="6" height="3" fill="#9cd3ff" opacity=".8"/>
      <g class="swing" style="transform-origin:190px 22px">
        <rect x="189" y="22" width="1" height="34" fill="#c9c9c9"/>
        <rect x="186" y="56" width="7" height="2" fill="#9b998f"/>
        <rect x="182" y="58" width="16" height="3" fill="#6b4a32"/>
        ${pixels(["RRrRR", "rRRrR", "RRrRR"], { R: "#b5523b", r: "#8f3e2c" }, 183, 49, 2.8)}
      </g>
    </g>`;
  // the house being built, with a little flag that flutters
  const house = `
    <rect x="300" y="52" width="46" height="36" fill="#9e4a36"/>
    ${pixels(["RrRrRrRrRrRr", "rRrRrRrRrRrR"], { R: "#a85340", r: "#8f3e2c" }, 300, 52, 3.84)}
    <rect x="296" y="48" width="54" height="5" fill="#3b3b42"/>
    <rect x="308" y="62" width="9" height="9" fill="#f5c518" class="window"/>
    <rect x="330" y="62" width="9" height="9" fill="#f5c518" class="window w2"/>
    <rect x="319" y="72" width="8" height="16" fill="#2a2a2f"/>
    <rect x="345" y="30" width="1.5" height="18" fill="#d8d5cb"/>
    <rect x="346.5" y="30" width="9" height="6" fill="#f5c518" class="flag" style="transform-origin:346.5px 33px"/>`;
  const ground = `
    <rect x="0" y="88" width="400" height="2" fill="#3f7a4a"/>
    <rect x="0" y="90" width="400" height="10" fill="#1c1c1f"/>
    ${Array.from({ length: 40 }, (_, i) => `<rect x="${i * 10 + (i % 3) * 2}" y="${86 - (i % 2)}" width="1" height="${2 + (i % 2)}" fill="#5b9a5e"/>`).join("")}`;
  const scene = svg("0 0 400 100", ground + tree(18, 3) + tree(52, 2) + tree(128, 2.4) + crane + house, "site-svg");
  scene.setAttribute("preserveAspectRatio", "xMidYMax meet");
  const walker = el("div", { class: "walker" }, pixelCat());
  const site = el("div", { class: "site", "aria-hidden": "true" }, scene, walker);
  hero.after(site);
}

// ---------- Header: floats at the top, hides while scrolling down ----------
function headerOnScroll() {
  let last = scrollY, ticking = false;
  addEventListener("scroll", () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      const y = scrollY;
      const down = y > last + 4, up = y < last - 4;
      if (down && y > 160) document.body.classList.add("head-hidden");
      else if (up || y < 80) document.body.classList.remove("head-hidden");
      document.body.classList.toggle("scrolled", y > 8);
      last = y;
      ticking = false;
    });
  }, { passive: true });
}

// ---------- Gentle fade-in for a few big blocks as they come into view ----------
function revealOnScroll() {
  const blocks = $$(".reveal");
  if (calmMotion || !("IntersectionObserver" in window)) return;
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
  }, { rootMargin: "0px 0px -10% 0px" });
  blocks.forEach((b) => { b.classList.add("will"); io.observe(b); });
}

buildSky();
buildSite();
headerOnScroll();
revealOnScroll();
