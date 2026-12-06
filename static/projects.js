// Projects: everything you do is auto-saved into the current project
// (in this browser). Projects can be shared as a link: the whole project is
// compressed INTO the link (after the #), so no server storage is needed and
// it survives the free host restarting.

// ---------- Packing a project into a link ----------
function toBase64Url(bytes) {
  let s = "";
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromBase64Url(text) {
  const s = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}
async function pipeBytes(bytes, stream) {
  const out = new Blob([bytes]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

async function packProject(p) {
  const { id, ...shareable } = p;
  const bytes = new TextEncoder().encode(JSON.stringify(shareable));
  if ("CompressionStream" in window) {
    return "z" + toBase64Url(await pipeBytes(bytes, new CompressionStream("deflate-raw")));
  }
  return "j" + toBase64Url(bytes);
}

async function unpackProject(code) {
  let bytes = fromBase64Url(code.slice(1));
  if (code[0] === "z") bytes = await pipeBytes(bytes, new DecompressionStream("deflate-raw"));
  const p = JSON.parse(new TextDecoder().decode(bytes));
  if (!p || typeof p !== "object" || typeof p.name !== "string") throw new Error("bad");
  // Keep only the expected parts, with safe defaults.
  const arr = (x) => (Array.isArray(x) ? x.slice(0, 100) : []);
  return {
    name: p.name.slice(0, 120), created: String(p.created || ""), updated: String(p.updated || ""),
    selection: p.selection && Array.isArray(p.selection.options) ? p.selection : null,
    chosen: arr(p.chosen), calcs: arr(p.calcs), estimates: arr(p.estimates), photos: arr(p.photos),
    climate: arr(p.climate).filter((c) => c && Array.isArray(c.verdicts)),
  };
}

async function shareProject(p) {
  const url = `${location.origin}/#p=${await packProject(p)}`;
  // On phones: the native share sheet (WhatsApp, Telegram, ...).
  if (navigator.share && matchMedia("(pointer: coarse)").matches) {
    try { await navigator.share({ title: p.name, url }); return; } catch { /* cancelled */ }
  }
  try {
    await navigator.clipboard.writeText(url);
    toast(t("projects.linkCopied"));
  } catch {
    window.prompt(t("projects.linkFailed"), url);
  }
}

// ---------- Showing a project ----------
function section(titleKey, items, render) {
  if (!items?.length) return null;
  return el("div", { class: "proj-section" },
    el("div", { class: "field-title", text: `${t(titleKey)} (${items.length})` }),
    el("ul", { class: "proj-list" }, items.map((x) => el("li", {}, render(x)))));
}

function projectDetails(p) {
  const s = p.selection;
  const parts = [
    s ? el("div", { class: "proj-section" },
      el("div", { class: "field-title", text: t("projects.selection") }),
      el("div", { class: "muted small", text: [s.project?.building, s.project?.purpose, s.project?.area, s.project?.budget].filter(Boolean).join(" · ") }),
      el("ul", { class: "proj-list" }, s.options.map((o) => el("li", {},
        el("strong", { text: o.name }),
        s.best?.name && o.name.toLowerCase() === s.best.name.toLowerCase() ? el("span", { class: "badge", text: t("result.best") }) : null,
        o.why ? el("div", { class: "muted small", text: o.why }) : null)))) : null,
    section("projects.chosen", p.chosen, (c) => [el("strong", { text: c.material }), el("span", { class: "muted small", text: `  ${c.date || ""}` })]),
    section("projects.calcs", p.calcs, (c) => [
      el("strong", { text: c.title }),
      el("div", { class: "muted small", text: (c.lines || []).map((l) => `${l[0]}: ${l[1]}`).join(" · ") })]),
    section("projects.estimates", p.estimates, (x) => [
      el("strong", { text: x.material }),
      el("div", { class: "small", text: `${x.quantity} × ${x.price} = ` }, el("b", { text: formatMoney(x.total) }))]),
    section("projects.climate", p.climate, (x) => [
      el("strong", { text: String(x.city || "") }),
      el("span", { class: "muted small", text: `  ${x.date || ""}` }),
      el("div", { class: "small" }, x.verdicts.map((v, i) => [i ? " · " : "", String(v.name || ""), ": ",
        el("b", { class: `v-text v-${["ok", "check", "bad"].includes(v.verdict) ? v.verdict : "check"}`,
          text: t(`climate.v.${["ok", "check", "bad"].includes(v.verdict) ? v.verdict : "check"}`) })]))]),
    section("projects.photos", p.photos, (x) => [
      el("strong", { text: x.material }),
      el("div", { class: "muted small", text: x.description || "" }),
      x.recommendations?.length ? el("div", { class: "small", text: x.recommendations[0] }) : null]),
  ].filter(Boolean);

  return parts.length ? parts : [el("p", { class: "muted", text: t("projects.empty") })];
}

function renderProjects() {
  const current = getCurrent();
  const others = listProjects().filter((p) => p.id !== current.id);

  const nameInput = el("input", { value: current.name, maxlength: 120, "aria-label": t("projects.name") });
  nameInput.addEventListener("change", () => {
    const name = nameInput.value.trim() || current.name;
    updateCurrent((p) => (p.name = name));
  });

  $("#projects-view").replaceChildren(
    el("div", { class: "option best" },
      el("div", { class: "field-title", text: t("projects.current") }),
      el("label", { class: "proj-name" }, nameInput),
      el("div", { class: "muted small", text: `${t("projects.updated")}: ${current.updated}` }),
      projectDetails(current),
      el("div", { class: "btn-row" },
        el("button", { class: "primary", text: t("projects.share"), onclick: () => shareProject(getCurrent()) }),
        el("button", { class: "ghost", text: t("projects.newProject"), onclick: () => { createProject(); toast(t("projects.opened")); } })),
    ),
    el("h3", { class: "proj-heading", text: t("projects.saved") }),
    others.length
      ? el("div", { class: "proj-cards" }, others.map((p) => el("div", { class: "proj-card" },
          el("div", {},
            el("strong", { text: p.name }),
            el("div", { class: "muted small", text: `${t("projects.updated")}: ${p.updated}` })),
          el("div", { class: "btn-row" },
            el("button", { class: "ghost", text: t("projects.open"), onclick: () => { setCurrent(p.id); toast(t("projects.opened")); } }),
            el("button", { class: "ghost", text: t("projects.shareShort"), title: t("projects.share"), onclick: () => shareProject(p) }),
            el("button", { class: "ghost danger", text: t("projects.delete"), onclick: () => {
              if (confirm(t("projects.confirmDelete"))) { saveProjects(listProjects().filter((x) => x.id !== p.id)); renderProjects(); }
            } })))))
      : el("p", { class: "muted", text: t("projects.emptyList") }),
  );
}

// ---------- Opening a shared link ----------
let sharedChecked = false;

async function openSharedLink() {
  if (sharedChecked) return;
  sharedChecked = true;
  const m = location.hash.match(/^#p=([zj][A-Za-z0-9_-]+)$/);
  if (!m) return;
  history.replaceState(null, "", location.pathname);   // clean the address bar
  const box = $("#shared-project");
  showTab("projects");
  try {
    const p = await unpackProject(m[1]);
    const saveBtn = el("button", { class: "primary", text: t("projects.saveShared") });
    saveBtn.addEventListener("click", () => {
      createProject(p);
      box.replaceChildren();
      toast(t("projects.sharedSaved"));
    });
    box.replaceChildren(el("div", { class: "option shared" },
      el("div", { class: "field-title", text: t("projects.shared") }),
      el("h3", { text: p.name }),
      projectDetails(p),
      el("div", { class: "btn-row" }, saveBtn)));
  } catch {
    box.replaceChildren(el("p", { class: "error", text: t("projects.badLink") }));
  }
}

onTab("projects", renderProjects);
onProjectChange(() => { if (currentTab === "projects") renderProjects(); });
onLang(() => { if (currentTab === "projects") renderProjects(); openSharedLink(); });
