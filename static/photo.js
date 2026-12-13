// Photo analysis: the user takes / picks a photo, the browser shrinks it,
// the AI says what it is, its condition, problems and what to do.

let photoData = null;   // shrunk image as a data URL

// Shrink to max 1280 px on the long side and re-encode as JPEG,
// so uploads are small and fast even on mobile data.
function shrinkImage(file, maxSide = 1280) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("bad_image")); };
    img.src = url;
  });
}

const photoForm = $("#photo-form");

photoForm.file.addEventListener("change", async () => {
  const file = photoForm.file.files[0];
  if (!file) return;
  try {
    photoData = await shrinkImage(file);
    $("#photo-preview").src = photoData;
    $("#photo-preview").hidden = false;
    photoForm.querySelector("button[type=submit]").disabled = false;
    $("#photo-result").replaceChildren();
  } catch {
    photoData = null;
    $("#photo-result").replaceChildren(el("p", { class: "error", text: t("photo.tooBig") }));
  }
});

photoForm.addEventListener("submit", (e) => {
  e.preventDefault();
  if (!photoData) return;
  const box = $("#photo-result");
  const question = photoForm.question.value.trim();

  busy(photoForm.querySelector("button[type=submit]"), async () => {
    showLoading(box);
    try {
      const d = await api("/api/photo", { lang, image: photoData, question });
      updateCurrent((p) => p.photos.unshift({
        material: d.material, description: d.description, condition: d.condition,
        problems: d.problems, recommendations: d.recommendations, question, answer: d.answer, date: nowText(),
      }));
      box.replaceChildren(el("div", { class: "results" }, el("article", { class: "option" },
        el("div", { class: "field-title", text: t("photo.material") }),
        d.material ? el("h3", { text: d.material }) : null,
        d.description ? el("p", { text: d.description }) : null,
        d.answer ? el("div", { class: "summary" }, el("strong", { text: t("photo.answer") }), el("div", { text: d.answer })) : null,
        field("photo.condition", d.condition),
        d.problems.length ? el("div", { class: "field-title", text: t("photo.problems") }) : null,
        list("cons", d.problems),
        d.recommendations.length ? el("div", { class: "field-title", text: t("photo.recommendations") }) : null,
        list("pros", d.recommendations),
        el("p", { class: "muted small", text: t("photo.note") }),
      )));
      revealResult(box);
    } catch (err) { showError(box, err); }
  });
});
