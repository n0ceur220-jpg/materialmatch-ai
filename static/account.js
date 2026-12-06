// Demo account: sign in with a name and an avatar colour.
// It is a demo on purpose (no password, no server): the name is kept only in
// this browser (localStorage "mm_user") and is never sent anywhere.
// Signed in, the header shows your avatar and Bricky greets you by name.

const signin = $("#signin");
const signinForm = $("#signin-form");

function getUser() {
  const u = loadJSON("mm_user", null);
  if (!u || typeof u.name !== "string" || !u.name.trim()) return null;
  return {
    name: u.name.trim().slice(0, 40),
    color: /^#[0-9a-f]{6}$/i.test(u.color) ? u.color : "#f5c518",
  };
}

function initial(name) { return [...name.trim()][0]?.toUpperCase() || "?"; }

function closeAccountMenu() {
  $("#account-menu")?.remove();
  $("#account .avatar-btn")?.setAttribute("aria-expanded", "false");
}

function renderAccount() {
  const box = $("#account");
  const user = getUser();
  if (!user) {
    box.replaceChildren(el("button", { class: "btn primary small", type: "button", text: t("account.signIn"), onclick: openSignin }));
    return;
  }
  const btn = el("button", { class: "avatar-btn", type: "button", "aria-haspopup": "true", "aria-expanded": "false",
    "aria-label": t("account.menu"), title: user.name },
    el("span", { class: "avatar", style: `--c:${user.color}`, text: initial(user.name) }),
    el("span", { class: "avatar-name hide-narrow", text: user.name }));
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    if ($("#account-menu")) { closeAccountMenu(); return; }
    btn.setAttribute("aria-expanded", "true");
    box.append(el("div", { class: "account-menu", id: "account-menu", role: "menu" },
      el("div", { class: "muted small", text: t("account.signedAs") }),
      el("strong", { text: user.name }),
      el("span", { class: "tag", text: t("account.demo") }),
      el("button", { class: "ghost small", type: "button", role: "menuitem", text: t("account.edit"),
        onclick: () => { closeAccountMenu(); openSignin(); } }),
      el("button", { class: "ghost small danger", type: "button", role: "menuitem", text: t("account.out"),
        onclick: () => { store("mm_user", null); closeAccountMenu(); renderAccount(); toast(t("account.bye")); } })));
  });
  box.replaceChildren(btn);
}

function openSignin() {
  const user = getUser();
  signinForm.name.value = user?.name || "";
  const color = user?.color || "#f5c518";
  $$('input[name="color"]', signinForm).forEach((r) => (r.checked = r.value === color));
  // Bricky sits on top of the card (drawn by scene.js), napping until you type
  const art = $(".signin-art");
  if (!art.firstChild && typeof pixelCat === "function") art.append(pixelCat());
  signin.showModal();
  signinForm.name.focus();
}

signinForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const name = signinForm.name.value.trim().slice(0, 40);
  if (!name) { signinForm.name.focus(); return; }
  const color = signinForm.querySelector('input[name="color"]:checked')?.value || "#f5c518";
  const first = !getUser();
  saveJSON("mm_user", { name, color });
  signin.close();
  renderAccount();
  const hi = t("account.welcome").replace("{name}", name);
  toast(hi);
  if (first && typeof say === "function") say(hi);
});
signinForm.name.addEventListener("input", () => $(".signin-art").classList.toggle("awake", !!signinForm.name.value));
$("#signin-cancel").addEventListener("click", () => signin.close());
// a click on the dark area around the card closes it
signin.addEventListener("click", (e) => { if (e.target === signin) signin.close(); });
document.addEventListener("click", (e) => { if (!e.target.closest("#account")) closeAccountMenu(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeAccountMenu(); });

onLang(renderAccount);
