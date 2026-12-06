// Privacy policy / terms pages: show the text in the visitor's language.
// Order: ?lang=.. in the address, then the language picked on the main site,
// then the browser's language, else Russian. The buttons at the top switch it.
(function () {
  const langs = ["kk", "ru", "en"];
  let saved = null;
  try { saved = localStorage.getItem("mm_lang"); } catch { /* storage blocked */ }
  const fromUrl = new URLSearchParams(location.search).get("lang");
  const browser = (navigator.language || "").slice(0, 2);
  const first = [fromUrl, saved, browser].find((code) => langs.includes(code)) || "ru";

  function show(code) {
    document.querySelectorAll("article[data-lang]").forEach((a) => (a.hidden = a.dataset.lang !== code));
    document.querySelectorAll("[data-show]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.show === code)));
    document.documentElement.lang = code;
    const title = document.querySelector(`article[data-lang="${code}"] h1`);
    if (title) document.title = `${title.textContent} · MaterialMatch AI`;
  }

  document.querySelectorAll("[data-show]").forEach((b) => b.addEventListener("click", () => show(b.dataset.show)));
  show(first);
})();
