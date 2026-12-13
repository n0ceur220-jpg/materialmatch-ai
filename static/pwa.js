// Install as an app (PWA).
// - Registers the service worker (static/sw.js, served at /sw.js), so the app opens without internet.
// - "Install app" button in the header:
//     Chrome / Edge / Android: opens the browser's own install window;
//     iPhone / iPad (Safari has no install window): shows how to do it with Share -> Add to Home Screen.
//   Hidden when the site is already running as an installed app.
// - Tells you when the connection drops or comes back.

const runningAsApp = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent)
  || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);   // iPadOS says it's a Mac
let installPrompt = null;   // Chrome's saved install window, ready to show on click

if ("serviceWorker" in navigator) {
  addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => { /* site still works without it */ }));
}

// The button sits in the top bar on computers and under Profile > Settings everywhere.
function renderInstall() {
  const show = !runningAsApp && !!(installPrompt || isIOS);
  $("#install-row").hidden = !show;
  for (const box of [$("#install"), $("#install-profile")]) {
    box.hidden = !show;
    if (!show) { box.replaceChildren(); continue; }
    box.replaceChildren(el("button", { class: "btn ghost small install-btn", type: "button", title: t("app.install"), "aria-label": t("app.install"), onclick: installApp },
      installIcon(), el("span", { text: t("app.install") })));
  }
}

function installIcon() {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "ico");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = '<path d="M12 4v11"/><path d="m7.5 10.5 4.5 4.5 4.5-4.5"/><path d="M5 19h14"/>';   // fixed shape
  return svg;
}

async function installApp() {
  if (installPrompt) {
    installPrompt.prompt();
    const { outcome } = await installPrompt.userChoice;
    installPrompt = null;   // Chrome allows each saved window to be used once
    renderInstall();
    if (outcome === "accepted") toast(t("app.installed"));
    return;
  }
  // iPhone / iPad: step-by-step instructions in a small window
  const dlg = $("#ios-install");
  $("#ios-install-steps").replaceChildren(...t("app.iosSteps").map((s, i) =>
    el("li", {}, el("span", { class: "step-n", text: String(i + 1) }), el("span", { text: s }))));
  dlg.showModal();
}

addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();   // keep Chrome's own mini-bar away; our button opens the window instead
  installPrompt = e;
  renderInstall();
});
addEventListener("appinstalled", () => { installPrompt = null; renderInstall(); toast(t("app.installed")); });

$("#ios-install-close").addEventListener("click", () => $("#ios-install").close());
$("#ios-install").addEventListener("click", (e) => { if (e.target.id === "ios-install") e.target.close(); });

addEventListener("offline", () => toast(t("app.offline")));
addEventListener("online", () => toast(t("app.online")));

onLang(renderInstall);
