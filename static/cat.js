// Floating cat AI assistant.
// - Idle: after a few seconds without activity it dances, waves, stretches,
//   and eventually falls asleep. Any activity wakes it up.
// - Click: "blep" - squeezes its eyes shut and sticks its tongue out, then opens / closes the chat.
// - Dance: copied from the kitten video (paws out wide, waddling from foot to foot).
// - While the AI is working anywhere in the app, it shows a "thinking" pose.
// - The chat knows the user's current project (sent as context).
// Animations themselves are CSS classes in style.css.

const cat = $("#cat");
const catChat = $("#cat-chat");
const catBubble = $("#cat-bubble");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

const CAT_STATES = ["calm", "dance", "wave", "stretch", "blep", "thinking", "sleep"];
let catState = "calm";
let lastActivity = Date.now();
let catBusy = 0;
let catLocked = false;   // true while a one-off animation (blep) is playing

function setCatState(state) {
  if (catState === state) return;
  catState = state;
  cat.classList.remove(...CAT_STATES);
  cat.classList.add(state);
  syncCatAnims();
}

// ---------- Lottie dance (maracas) + nap ----------
// Once loaded, the "dance" and "sleep" states play these chubby-cat animations
// instead of the drawing (which stays as the fallback). VIEW = the part of each
// animation that lines up with the drawn cat's spot.
const CAT_ANIM_VIEW = { dance: "309 195 289 361", sleep: "917 326 1876 1491" };
const catAnims = {};
for (const [name, view] of Object.entries(CAT_ANIM_VIEW)) {
  playLottie($(`#cat .cat-anim[data-anim="${name}"]`), name, { view, fit: "xMidYMax meet", autoplay: false })
    .then((anim) => { if (anim) { catAnims[name] = anim; syncCatAnims(); } });
}
function syncCatAnims() {
  for (const [name, anim] of Object.entries(catAnims)) {
    if (catState === name) { if (anim.isPaused) anim.goToAndPlay(0, true); }
    else if (!anim.isPaused) anim.pause();
  }
  cat.classList.toggle("lottie-on", catState in catAnims);
}

// Play a short animation, then return to "calm".
function playOnce(state, ms) {
  catLocked = true;
  setCatState(state);
  clearTimeout(playOnce.timer);
  playOnce.timer = setTimeout(() => {
    catLocked = false;
    setCatState(catBusy ? "thinking" : "calm");
  }, ms);
}

// ---------- Speech bubble ----------
// action (optional) = what a tap on the bubble does, e.g. ask Bricky a question
function say(text, ms = 4500, action = null) {
  if (!catChat.hidden) return;
  catBubble.textContent = text;
  catBubble.classList.toggle("clickable", !!action);
  catBubble.onclick = action ? () => { catBubble.hidden = true; action(); } : null;
  catBubble.hidden = false;
  clearTimeout(say.timer);
  say.timer = setTimeout(() => (catBubble.hidden = true), ms);
}
const randomGreeting = () => {
  // signed in to the demo account (account.js)? then greet by name now and then
  const user = typeof getUser === "function" ? getUser() : null;
  if (user && Math.random() < 0.5) return t("auth.hello").replace("{name}", user.name);
  const g = t("cat.greetings");
  return g[Math.floor(Math.random() * g.length)];
};

// ---------- Idle behaviour ----------
["pointermove", "pointerdown", "keydown", "scroll", "touchstart"].forEach((ev) =>
  window.addEventListener(ev, () => {
    const wasSleeping = catState === "sleep";
    lastActivity = Date.now();
    if (catLocked || catBusy) return;
    if (wasSleeping) playOnce("stretch", 1600);
    else if (catState !== "calm") setCatState("calm");
  }, { passive: true }));

// Every second: decide what the cat does based on how long it's been idle.
// 0-6 s calm · then dance / wave / dance / stretch on a loop · 90 s+ sleep
const IDLE_LOOP = [["dance", 8], ["wave", 3], ["dance", 8], ["stretch", 2]];
setInterval(() => {
  if (catLocked || catBusy || reducedMotion || $("#cat-widget").hidden) return;
  const idle = (Date.now() - lastActivity) / 1000;
  if (idle < 6) return setCatState("calm");
  if (idle > 90) return setCatState("sleep");
  const loopLen = IDLE_LOOP.reduce((s, [, sec]) => s + sec, 0);
  let pos = (idle - 6) % loopLen;
  for (const [state, sec] of IDLE_LOOP) {
    if (pos < sec) return setCatState(state);
    pos -= sec;
  }
}, 1000);

// Thinking pose while any AI request runs (busy() in app.js fires this).
document.addEventListener("ai-busy", (e) => {
  catBusy = Math.max(0, catBusy + (e.detail ? 1 : -1));
  if (!catLocked) setCatState(catBusy ? "thinking" : "calm");
});

// ---------- Click: blep (tongue out), then toggle chat ----------
cat.addEventListener("click", () => {
  lastActivity = Date.now();
  catBubble.hidden = true;
  playOnce("blep", 1800);
  setTimeout(() => toggleChat(), reducedMotion ? 0 : 700);
});

function toggleChat(open = catChat.hidden) {
  catChat.hidden = !open;
  cat.setAttribute("aria-expanded", String(open));
  if (open) {
    renderCatChat();
    setTimeout(() => $("#cat-form textarea").focus(), 50);
  }
}
$("#cat-close").addEventListener("click", () => toggleChat(false));
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !catChat.hidden) toggleChat(false); });

// ---------- Chat ----------
let catMessages = loadJSON("mm_cat_chat", []);
if (!Array.isArray(catMessages)) catMessages = [];

function renderCatChat() {
  const log = $("#cat-log");
  log.replaceChildren(...catMessages.map((m) => el("div", { class: `msg ${m.role}`, text: m.content })));
  $("#cat-chips").hidden = catMessages.length > 0;
  log.scrollTop = log.scrollHeight;
}

function renderChips() {
  $("#cat-chips").replaceChildren(...t("cat.chips").map((c) =>
    el("button", { class: "chip", type: "button", text: c, onclick: () => sendToCat(c) })));
}

// A short summary of what the user has in their project, so the cat can help with it.
function projectContext() {
  const p = getCurrent();
  const out = [`Project: ${p.name}`, `Open screen in the app: ${currentView === "tool" ? currentTab : currentView}`];
  const s = p.selection;
  if (s) {
    out.push(`Last selection for: ${s.project.building}, ${s.project.purpose}, area ${s.project.area}, budget ${s.project.budget}, look: ${s.project.appearance}`);
    out.push(`Suggested options: ${s.options.map((o) => o.name).join("; ")}. Best: ${s.best?.name || "-"}`);
  }
  if (p.chosen.length) out.push(`Chosen materials: ${p.chosen.slice(0, 5).map((c) => c.material).join("; ")}`);
  p.calcs.slice(0, 4).forEach((c) => out.push(`Calculation ${c.title}: ${c.lines.map((l) => l.join(" ")).join(", ")}`));
  p.estimates.slice(0, 4).forEach((x) => out.push(`Estimate: ${x.material}, ${x.quantity} x ${x.price} = ${x.total} KZT`));
  (p.climate || []).slice(0, 2).forEach((x) => out.push(`Climate check for ${x.city}: ${x.verdicts.map((v) => `${v.name} = ${v.verdict}`).join("; ")}`));
  p.photos.slice(0, 2).forEach((x) => out.push(`Photo analysis: ${x.material}; problems: ${(x.problems || []).join("; ")}`));
  return out.join("\n").slice(0, 2900);
}

async function sendToCat(text) {
  text = text.trim();
  if (!text) return;
  const form = $("#cat-form");
  const btn = form.querySelector("button[type=submit]");
  if (btn.disabled) return;
  catMessages.push({ role: "user", content: text });
  form.q.value = "";
  renderCatChat();
  const spot = catLoader("mini");   // tiny curled-up cat while Bricky thinks
  const thinking = el("div", { class: "msg assistant loading" }, spot, t("loading"));
  $("#cat-log").append(thinking);
  $("#cat-log").scrollTop = $("#cat-log").scrollHeight;

  await busy(btn, async () => {
    try {
      const data = await api("/api/chat", { lang, messages: catMessages.slice(-30), context: projectContext() });
      catMessages.push({ role: "assistant", content: data.answer });
      saveJSON("mm_cat_chat", catMessages.slice(-30));
      renderCatChat();
      playOnce("wave", 1500);
    } catch (err) {
      catMessages.pop();   // let the user resend the same question
      form.q.value = text;
      thinking.replaceWith(el("div", { class: "msg assistant error", text: errText(err) }));
    } finally {
      spot.stop();
    }
  });
}

// Open the chat and ask Bricky a ready-made question ("Ask Bricky" on a material type).
// If he is still answering something, the question waits in the text box instead.
function askCat(text) {
  catBubble.hidden = true;
  playOnce("blep", 1800);
  toggleChat(true);
  if ($("#cat-form button[type=submit]").disabled) $("#cat-form").q.value = text;
  else sendToCat(text);
}

$("#cat-form").addEventListener("submit", (e) => { e.preventDefault(); sendToCat(e.target.q.value); });
$("#cat-form textarea").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("#cat-form").requestSubmit(); }
});
$("#cat-clear").addEventListener("click", () => { catMessages = []; saveJSON("mm_cat_chat", []); renderCatChat(); });

// ---------- Language + first greeting ----------
onLang(() => {
  renderChips();
  if (!catChat.hidden) renderCatChat();
  let greeted = false;
  try { greeted = !!sessionStorage.getItem("mm_cat_hi"); sessionStorage.setItem("mm_cat_hi", "1"); } catch { /* ignore */ }
  if (!greeted) {
    setTimeout(() => { say(randomGreeting()); playOnce("wave", 1800); }, 1500);
  }
});

// Now and then, when idle, the cat says something.
setInterval(() => {
  if ((Date.now() - lastActivity) / 1000 > 20 && catState !== "sleep" && Math.random() < 0.3) say(randomGreeting(), 3500);
}, 30000);


// Every "Ask Bricky" button (header, hero, "How it works" cards) opens the chat with a blep.
document.addEventListener("click", (e) => {
  if (!e.target.closest(".ask-cat")) return;
  catBubble.hidden = true;
  playOnce("blep", 1800);
  toggleChat(true);
});
