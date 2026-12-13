// Accounts: Firebase Authentication + Cloud Firestore (free "Spark" plan).
// - Sign in with Google, or create an account with email + password (password reset by email).
// - Signed in, every project is saved to the account automatically: kept in this browser for
//   speed and copied to the cloud, so it opens on any phone or computer, and changes made on
//   another device show up here by themselves. Projects made before signing in move into the
//   account on the first sign-in.
// - Passwords go to Google's Firebase only, never to our server. Our server and the AI never
//   see the account. Firebase's code is only loaded for people who open the sign-in window or
//   are already signed in on this device (flag "mm_auth"), not for every visitor. The settings are in static/firebase-config.js (public by design; the
//   Firestore rules in the README keep each person's projects private).

const FIREBASE_SDK = "https://www.gstatic.com/firebasejs/12.6.0";
const authEnabled = !!(window.FIREBASE_CONFIG && window.FIREBASE_CONFIG.apiKey);
let fb = null;               // { auth, fs, a, db } once Firebase has loaded
let fbUser = null;           // the signed-in user, or null
let syncState = "idle";      // idle | busy | error
let cloudIds = new Set();    // projects that exist in the cloud
let lastSynced = {};         // project id -> what the cloud has (JSON), to send only changes
let stopListening = null;
let syncTimer = 0;
let authMode = "signin";

const authDlg = $("#auth");
const authForm = $("#auth-form");

// Used by cat.js: Bricky greets you by name.
function getUser() { return fbUser ? { name: displayName(fbUser) } : null; }
function displayName(u) { return (u.displayName || (u.email || "").split("@")[0] || "?").trim().slice(0, 40); }
function initialOf(name) { return [...name.trim()][0]?.toUpperCase() || "?"; }

function loadFirebase() {
  loadFirebase.promise ??= Promise.all([
    import(`${FIREBASE_SDK}/firebase-app.js`),
    import(`${FIREBASE_SDK}/firebase-auth.js`),
    import(`${FIREBASE_SDK}/firebase-firestore.js`),
  ]).then(([app, auth, fs]) => {
    const firebaseApp = app.initializeApp(window.FIREBASE_CONFIG);
    fb = { auth, fs, a: auth.getAuth(firebaseApp), db: fs.getFirestore(firebaseApp) };
    return fb;
  });
  return loadFirebase.promise;
}

// ---------------------------------------------------------------- keeping projects in the cloud
const projectsCol = (uid) => fb.fs.collection(fb.db, "users", uid, "projects");
const byUpdated = (a, b) => String(b.updated || "").localeCompare(String(a.updated || ""));

// A project read from the cloud, with only the expected parts (like a shared link).
function cleanProject(raw, id) {
  if (!raw || typeof raw !== "object" || typeof raw.name !== "string") return null;
  const arr = (x) => (Array.isArray(x) ? x.slice(0, 200) : []);
  return {
    id, name: raw.name.slice(0, 120), created: String(raw.created || ""), updated: String(raw.updated || ""),
    selection: raw.selection && Array.isArray(raw.selection.options) ? raw.selection : null,
    chosen: arr(raw.chosen), calcs: arr(raw.calcs), estimates: arr(raw.estimates), photos: arr(raw.photos),
    climate: arr(raw.climate).filter((c) => c && Array.isArray(c.verdicts)),
  };
}
function fromDoc(doc) {
  try { return cleanProject(JSON.parse(doc.data().json), doc.id); } catch { return null; }
}

function setSync(state) {
  syncState = state;
  renderAccount();
}
function syncText() {
  return t(syncState === "busy" ? "auth.syncing" : syncState === "error" ? "auth.syncError" : "auth.synced");
}

async function startSync(user) {
  const uid = user.uid;
  setSync("busy");
  let cloud = [];
  try {
    cloud = (await fb.fs.getDocs(projectsCol(uid))).docs.map(fromDoc).filter(Boolean);
  } catch (err) {
    console.warn("Could not read the projects from the account:", err);
    syncState = "error";
  }
  if (fbUser?.uid !== uid) return;   // signed out meanwhile
  lastSynced = Object.fromEntries(cloud.map((p) => [p.id, JSON.stringify(p)]));
  cloudIds = new Set(cloud.map((p) => p.id));

  // cloud + what this browser kept for the account + projects made here before signing in
  const merged = new Map();
  const add = (p) => { const have = merged.get(p.id); if (!have || String(p.updated) > String(have.updated)) merged.set(p.id, p); };
  cloud.forEach(add);
  const cache = loadJSON(`mm_projects_${uid}`, []);
  (Array.isArray(cache) ? cache : []).forEach(add);
  const guest = loadJSON("mm_projects", []);
  const moved = (Array.isArray(guest) ? guest : []).filter((p) => p && p.id && !isEmptyProject(p));
  moved.forEach(add);

  const guestCurrent = store("mm_current");
  projectSpace = uid;   // from here on the store works on this account's projects
  saveProjects([...merged.values()].sort(byUpdated), true);
  if (moved.length) {
    if (moved.some((p) => p.id === guestCurrent)) store(currentKey(), guestCurrent);
    store("mm_projects", null);   // they live in the account now
    store("mm_current", null);
    toast(t("auth.moved"));
  }
  setProjectSpace(uid);   // redraw everything with the account's projects
  if (syncState !== "error") setSync("idle");
  scheduleSync(0);   // send what the cloud doesn't have yet

  // changes made on another phone or computer arrive here by themselves
  stopListening = fb.fs.onSnapshot(projectsCol(uid), applyRemote, (err) => { console.warn(err); setSync("error"); });
}

function applyRemote(snap) {
  if (!fbUser || snap.metadata.hasPendingWrites) return;   // our own changes coming back
  const byId = new Map(listProjects().map((p) => [p.id, p]));
  let changed = false;
  snap.docChanges().forEach((ch) => {
    const id = ch.doc.id;
    if (ch.type === "removed") {
      cloudIds.delete(id);
      delete lastSynced[id];
      if (byId.delete(id)) changed = true;
      return;
    }
    const p = fromDoc(ch.doc);
    if (!p) return;
    const json = JSON.stringify(p);
    cloudIds.add(id);
    lastSynced[id] = json;
    const mine = byId.get(id);
    if (!mine || (String(p.updated) >= String(mine.updated) && JSON.stringify(mine) !== json)) { byId.set(id, p); changed = true; }
  });
  if (!changed) return;
  saveProjects([...byId.values()].sort(byUpdated), true);
  projectHooks.forEach((fn) => fn());
}

async function syncNow() {
  if (!fbUser || !fb || projectSpace !== fbUser.uid) return;
  const uid = fbUser.uid;
  const list = listProjects();
  const ids = new Set(list.map((p) => p.id));
  const jobs = [];
  for (const p of list) {
    if (isEmptyProject(p) && !cloudIds.has(p.id)) continue;   // untouched blank projects stay local
    const json = JSON.stringify(p);
    if (lastSynced[p.id] === json || json.length > 900000) continue;   // unchanged, or too big for one record
    jobs.push(fb.fs.setDoc(fb.fs.doc(fb.db, "users", uid, "projects", p.id), { name: p.name.slice(0, 120), updated: p.updated || "", json, v: 1 })
      .then(() => { lastSynced[p.id] = json; cloudIds.add(p.id); }));
  }
  for (const id of [...cloudIds]) {
    if (!ids.has(id)) jobs.push(fb.fs.deleteDoc(fb.fs.doc(fb.db, "users", uid, "projects", id))
      .then(() => { cloudIds.delete(id); delete lastSynced[id]; }));
  }
  if (!jobs.length) { if (syncState !== "idle") setSync("idle"); return; }
  setSync("busy");
  try {
    await Promise.all(jobs);
    setSync("idle");
  } catch (err) {
    console.warn("Could not save to the account:", err);
    setSync("error");
  }
}
function scheduleSync(ms = 700) {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(syncNow, ms);
}
document.addEventListener("projects-saved", () => { if (fbUser) scheduleSync(); });
window.addEventListener("online", () => { if (fbUser) scheduleSync(0); });

function stopSync() {
  stopListening?.();
  stopListening = null;
  clearTimeout(syncTimer);
  cloudIds = new Set();
  lastSynced = {};
}

async function onUser(user) {
  const before = fbUser?.uid;
  fbUser = user;
  if (user) {
    store("mm_auth", "1");
    if (user.uid !== before) await startSync(user);
  } else {
    store("mm_auth", null);
    stopSync();
    if (before) {
      // signed out: this browser forgets the account's copy (it stays in the cloud)
      store(`mm_projects_${before}`, null);
      store(`mm_current_${before}`, null);
    }
    setProjectSpace("");
  }
  renderAccount();
}

// ---------------------------------------------------------------- what you see
function avatar(u, big = false) {
  const box = el("span", { class: "avatar" + (big ? " big" : ""), "aria-hidden": "true" });
  const name = displayName(u);
  if (u.photoURL && /^https:\/\//.test(u.photoURL)) {
    const img = el("img", { src: u.photoURL, alt: "", referrerpolicy: "no-referrer" });
    img.onerror = () => { img.remove(); box.textContent = initialOf(name); };
    box.append(img);
  } else box.textContent = initialOf(name);
  return box;
}

function renderAccount() {
  const head = $("#account");
  if (fbUser) {
    const name = displayName(fbUser);
    head.replaceChildren(el("button", { type: "button", class: "avatar-btn", title: `${name}: ${syncText()}`, "aria-label": `${t("profile.title")}: ${name}`,
      onclick: () => showView("profile") },
      avatar(fbUser), el("span", { class: "avatar-name", text: name.split(" ")[0] }),
      el("span", { class: `sync-dot${syncState === "busy" ? " busy" : syncState === "error" ? " off" : ""}`, "aria-hidden": "true" })));
  } else {
    head.replaceChildren(el("button", { type: "button", class: "primary small", text: t("auth.tabSignIn"), onclick: () => openAuth("signin") }));
  }
  renderProfileAccount();
  $("#projects-sync").textContent = fbUser ? syncText() : t("auth.localOnly");
}

function renderProfileAccount() {
  const box = $("#profile-account");
  if (!fbUser) {
    box.replaceChildren(
      el("h2", { class: "card-title", text: t("profile.account") }),
      el("p", { class: "muted", text: authEnabled ? t("profile.guestText") : t("profile.notReady") }),
      el("ul", { class: "acct-perks" }, t("profile.perks").map((s) => el("li", {}, icon("check"), el("span", { text: s })))),
      el("div", { class: "btn-row" },
        el("button", { type: "button", class: "primary", text: t("auth.tabSignIn"), disabled: !authEnabled, onclick: () => openAuth("signin") }),
        el("button", { type: "button", class: "ghost", text: t("auth.tabCreate"), disabled: !authEnabled, onclick: () => openAuth("create") })));
    return;
  }
  box.replaceChildren(
    el("div", { class: "acct-head" }, avatar(fbUser, true),
      el("div", {}, el("h2", { text: displayName(fbUser) }), el("p", { class: "muted small", text: fbUser.email || "" }))),
    el("p", { class: "small" }, el("span", { class: `sync-dot${syncState === "busy" ? " busy" : syncState === "error" ? " off" : ""}`, style: "display:inline-block;margin-right:8px" }), syncText()),
    el("div", { class: "btn-row" },
      el("button", { type: "button", class: "ghost", text: t("profile.signOut"), onclick: signOut }),
      el("button", { type: "button", class: "ghost danger", text: t("profile.deleteAccount"), onclick: deleteAccount })));
}

// ---------------------------------------------------------------- the sign-in window
function authErr(text) { const p = $("#auth-error"); p.textContent = text || ""; p.hidden = !text; }
function authNote(text) { const p = $("#auth-note"); p.textContent = text || ""; p.hidden = !text; }

function setAuthMode(mode) {
  authMode = mode;
  authDlg.dataset.mode = mode;
  $("#auth-title").textContent = t(mode === "create" ? "auth.createTitle" : "auth.signInTitle");
  $("#auth-submit").textContent = t(mode === "create" ? "auth.submitCreate" : "auth.submitSignIn");
  authForm.password.autocomplete = mode === "create" ? "new-password" : "current-password";
  $$("#auth-mode button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === mode)));
}

function openAuth(mode = "signin") {
  if (authEnabled) startFirebase();   // load it now, so "Continue with Google" works at once
  setAuthMode(mode);
  authErr("");
  authNote(authEnabled ? "" : t("profile.notReady"));
  authForm.password.value = "";
  if (!authDlg.open) authDlg.showModal();
  (mode === "create" ? authForm.name : authForm.email).focus();
}

const AUTH_ERRORS = {
  "auth/invalid-email": "badEmail", "auth/missing-email": "badEmail",
  "auth/invalid-credential": "wrong", "auth/wrong-password": "wrong", "auth/user-not-found": "wrong", "auth/invalid-login-credentials": "wrong",
  "auth/email-already-in-use": "taken", "auth/weak-password": "weak", "auth/too-many-requests": "tooMany",
  "auth/network-request-failed": "network", "auth/popup-blocked": "popupBlocked", "auth/unauthorized-domain": "domain",
  "auth/operation-not-allowed": "notEnabled", "auth/requires-recent-login": "recent",
};
function authErrorText(err) {
  const code = err?.code || "";
  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") return "";
  return t(`auth.errors.${AUTH_ERRORS[code] || "generic"}`);
}

async function authBusy(btn, fn) {
  btn.disabled = true;
  btn.setAttribute("aria-busy", "true");
  authErr("");
  try { await fn(); } catch (err) { console.warn(err); authErr(authErrorText(err)); } finally {
    btn.disabled = false;
    btn.removeAttribute("aria-busy");
  }
}

const emailOk = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

authForm.addEventListener("submit", (e) => {
  e.preventDefault();
  if (!authEnabled) return authErr(t("profile.notReady"));
  const email = authForm.email.value.trim();
  const password = authForm.password.value;
  const name = authForm.name.value.trim();
  if (!emailOk(email)) return authErr(t("auth.errors.badEmail"));
  if (authMode === "create") {
    if (!name) return authErr(t("auth.errors.noName"));
    if (password.length < 8) return authErr(t("auth.errors.weak"));
    if (!authForm.agree.checked) return authErr(t("auth.errors.agree"));
  } else if (!password) return authErr(t("auth.errors.noPassword"));

  authBusy($("#auth-submit"), async () => {
    const { auth, a } = await loadFirebase();
    if (authMode === "create") {
      const cred = await auth.createUserWithEmailAndPassword(a, email, password);
      await auth.updateProfile(cred.user, { displayName: name.slice(0, 40) });
      renderAccount();
      toast(t("auth.welcome").replace("{name}", name.slice(0, 40)));
    } else {
      const cred = await auth.signInWithEmailAndPassword(a, email, password);
      toast(t("auth.welcomeBack").replace("{name}", displayName(cred.user)));
    }
    authDlg.close();
  });
});

$("#auth-google").addEventListener("click", () => {
  if (!authEnabled) return authErr(t("profile.notReady"));
  if (!fb) { authErr(t("auth.errors.loading")); loadFirebase().catch(() => {}); return; }
  const provider = new fb.auth.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  const pending = fb.auth.signInWithPopup(fb.a, provider);   // opened right inside the tap, so it isn't blocked
  authBusy($("#auth-google"), async () => {
    const cred = await pending;
    toast(t("auth.welcome").replace("{name}", displayName(cred.user)));
    authDlg.close();
  });
});

$("#auth-forgot").addEventListener("click", () => {
  if (!authEnabled) return authErr(t("profile.notReady"));
  const email = authForm.email.value.trim();
  if (!emailOk(email)) { authErr(t("auth.errors.emailFirst")); authForm.email.focus(); return; }
  authBusy($("#auth-forgot"), async () => {
    const { auth, a } = await loadFirebase();
    a.languageCode = lang;   // the reset email in the site's language (where Firebase has it)
    await auth.sendPasswordResetEmail(a, email);
    authNote(t("auth.resetSent").replace("{email}", email));
  });
});

$("#auth-mode").addEventListener("click", (e) => {
  const b = e.target.closest("[data-mode]");
  if (b) { setAuthMode(b.dataset.mode); authErr(""); }
});
$("#auth-close").addEventListener("click", () => authDlg.close());
authDlg.addEventListener("click", (e) => { if (e.target === authDlg) authDlg.close(); });   // tap outside the card

async function signOut() {
  if (!fb) return;
  await fb.auth.signOut(fb.a);
  toast(t("auth.bye"));
}

async function deleteAccount() {
  if (!fbUser || !fb || !confirm(t("profile.confirmDelete"))) return;
  const user = fbUser;
  try {
    stopSync();
    const snap = await fb.fs.getDocs(projectsCol(user.uid));
    await Promise.all(snap.docs.map((d) => fb.fs.deleteDoc(d.ref)));
    await fb.auth.deleteUser(user);
    toast(t("auth.deleted"));
  } catch (err) {
    console.warn(err);
    toast(authErrorText(err) || t("auth.errors.generic"));
    if (fbUser) startSync(fbUser);   // still signed in: keep saving
  }
}

// ---------------------------------------------------------------- start
onLang(() => {
  renderAccount();
  if (authDlg.open) setAuthMode(authMode);
});
// Load Firebase and follow sign-ins (once).
function startFirebase() {
  startFirebase.started ??= loadFirebase()
    .then(({ auth, a }) => auth.onAuthStateChanged(a, (user) => { onUser(user).catch((err) => console.warn(err)); }))
    .catch((err) => { console.warn("Sign-in could not load:", err); startFirebase.started = null; loadFirebase.promise = null; renderAccount(); });
  return startFirebase.started;
}
// Someone signed in on this device before: restore the session straight away.
if (authEnabled && store("mm_auth") === "1") startFirebase();
