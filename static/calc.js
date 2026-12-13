// Quantity calculator. Pure maths in the browser (no AI), metric units.
// Each calculator: fields (name, default, step) + compute(values) returning
// result lines and the "main" quantity that can be sent to the estimate.

const MASONRY_PRESETS = {
  aerated: { unitL: 600, unitH: 200, unitT: 300, joint: 3, wallT: 300 },
  ceramic: { unitL: 250, unitH: 140, unitT: 120, joint: 10, wallT: 250 },
  brick:   { unitL: 250, unitH: 65,  unitT: 120, joint: 10, wallT: 250 },
};

const ceil = Math.ceil;
const round2 = (n) => Math.round(n * 100) / 100;

const CALCULATORS = {
  masonry: {
    fields: [
      ["preset", "aerated", "preset"],
      ["length", 10, 0.1], ["height", 3, 0.1], ["openings", 0, 0.1],
      ["unitL", 600, 1], ["unitH", 200, 1], ["unitT", 300, 1], ["joint", 3, 1], ["wallT", 300, 1],
      ["waste", 5, 1],
    ],
    compute(v) {
      const area = v.length * v.height - v.openings;
      if (area <= 0 || v.unitL <= 0 || v.unitH <= 0 || v.unitT <= 0 || v.wallT <= 0) return null;
      const m = (x) => x / 1000;
      // How many units thick the wall is (e.g. 250 mm wall of 120 mm bricks = 2).
      const wythes = Math.max(1, Math.round(v.wallT / (v.unitT + v.joint)));
      const perM2 = wythes / (m(v.unitL + v.joint) * m(v.unitH + v.joint));
      const units = ceil(area * perM2 * (1 + v.waste / 100));
      const volume = area * m(v.wallT);
      const mortar = Math.max(0, volume - area * perM2 * m(v.unitL) * m(v.unitH) * m(v.unitT));
      const lines = [
        ["wallArea", `${fmt(round2(area))} ${t("units.m2")}`],
        ["volume", `${fmt(round2(volume))} ${t("units.m3")}`],
        ["units", `${fmt(units, 0)} ${t("units.pcs")}`],
      ];
      if (v.joint <= 5) {
        const glueBags = ceil((volume * 25) / 25);   // ≈25 kg per m³, 25 kg bags
        lines.push(["glue", `${fmt(round2(volume * 25))} ${t("units.kg")} ≈ ${glueBags} ${t("units.bag")}`]);
      } else {
        lines.push(["mortar", `${fmt(round2(mortar))} ${t("units.m3")}`]);
      }
      const name = v.preset === "custom" ? `${v.unitL}×${v.unitH}×${v.unitT}` : t(`calc.presets.${v.preset}`);
      return { lines, main: { material: name, qty: units, unit: "pcs" } };
    },
  },

  plaster: {
    fields: [["area", 30, 0.1], ["thickness", 10, 1], ["rate", 0.9, 0.1], ["bag", 30, 1], ["waste", 5, 1]],
    compute(v) {
      if (v.area <= 0 || v.thickness <= 0 || v.rate <= 0 || v.bag <= 0) return null;
      const kg = v.area * v.thickness * v.rate * (1 + v.waste / 100);
      const bags = ceil(kg / v.bag);
      return {
        lines: [["mass", `${fmt(round2(kg))} ${t("units.kg")}`], ["bags", `${bags} ${t("units.bag")} × ${v.bag} ${t("units.kg")}`]],
        main: { material: t("calc.types.plaster"), qty: bags, unit: "bag" },
      };
    },
  },

  insulation: {
    fields: [["area", 50, 0.1], ["thickness", 100, 10], ["packVol", 0.288, 0.001], ["waste", 5, 1]],
    compute(v) {
      if (v.area <= 0 || v.thickness <= 0 || v.packVol <= 0) return null;
      const vol = v.area * (v.thickness / 1000) * (1 + v.waste / 100);
      const packs = ceil(vol / v.packVol);
      return {
        lines: [["insVolume", `${fmt(round2(vol))} ${t("units.m3")}`], ["packs", `${packs} ${t("units.pack")}`]],
        main: { material: `${t("calc.types.insulation")} ${v.thickness} mm`, qty: packs, unit: "pack" },
      };
    },
  },

  tiles: {
    fields: [["area", 20, 0.1], ["packArea", 1.44, 0.01], ["waste", 10, 1]],
    compute(v) {
      if (v.area <= 0 || v.packArea <= 0) return null;
      const total = v.area * (1 + v.waste / 100);
      const packs = ceil(total / v.packArea);
      return {
        lines: [["areaWaste", `${fmt(round2(total))} ${t("units.m2")}`], ["packs", `${packs} ${t("units.pack")}`]],
        main: { material: t("calc.types.tiles"), qty: packs, unit: "pack" },
      };
    },
  },

  paint: {
    fields: [["area", 40, 0.1], ["coats", 2, 1], ["paintRate", 0.12, 0.01], ["can", 10, 0.5], ["waste", 5, 1]],
    compute(v) {
      if (v.area <= 0 || v.coats <= 0 || v.paintRate <= 0 || v.can <= 0) return null;
      const liters = v.area * v.coats * v.paintRate * (1 + v.waste / 100);
      const cans = ceil(liters / v.can);
      return {
        lines: [["liters", `${fmt(round2(liters))} ${t("units.l")}`], ["cans", `${cans} × ${v.can} ${t("units.l")}`]],
        main: { material: t("calc.types.paint"), qty: cans, unit: "can" },
      };
    },
  },

  concrete: {
    fields: [["slabL", 6, 0.1], ["slabW", 4, 0.1], ["thickness", 150, 10], ["waste", 3, 1]],
    compute(v) {
      if (v.slabL <= 0 || v.slabW <= 0 || v.thickness <= 0) return null;
      const vol = v.slabL * v.slabW * (v.thickness / 1000) * (1 + v.waste / 100);
      return {
        lines: [["concrete", `${fmt(round2(vol))} ${t("units.m3")}`]],
        main: { material: t("calc.types.concrete"), qty: round2(vol), unit: "m3" },
      };
    },
  },
};

// ---------- Building the form ----------
function renderCalcTypes() {
  const sel = $("#calc-type");
  const keep = sel.value || "masonry";
  sel.replaceChildren(...Object.keys(CALCULATORS).map((k) => el("option", { value: k, text: t(`calc.types.${k}`) })));
  sel.value = keep;
}

function renderCalcFields() {
  const type = $("#calc-type").value;
  const box = $("#calc-fields");
  const old = Object.fromEntries([...box.querySelectorAll("[name]")].map((i) => [i.name, i.value]));
  const keepOld = box.dataset.type === type;
  box.dataset.type = type;

  box.replaceChildren(...CALCULATORS[type].fields.map(([name, def, step]) => {
    const value = keepOld && old[name] !== undefined ? old[name] : def;
    if (step === "preset") {
      const sel = el("select", { name },
        ...Object.keys(MASONRY_PRESETS).concat("custom").map((k) => el("option", { value: k, text: t(`calc.presets.${k}`) })));
      sel.value = value;
      sel.addEventListener("change", () => {
        const p = MASONRY_PRESETS[sel.value];
        if (p) for (const [k, val] of Object.entries(p)) box.querySelector(`[name=${k}]`).value = val;
      });
      return el("label", { class: "wide" }, el("span", { text: t(`calc.f.${name}`) }), sel);
    }
    return el("label", {}, el("span", { text: t(`calc.f.${name}`) }),
      el("input", { name, type: "number", inputmode: "decimal", step, min: 0, value, required: true }));
  }));
  $("#calc-result").replaceChildren();
}

$("#calc-type").addEventListener("change", renderCalcFields);

// ---------- Calculating ----------
$("#calc-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const type = $("#calc-type").value;
  const values = {};
  for (const input of $("#calc-fields").querySelectorAll("[name]")) {
    values[input.name] = input.tagName === "SELECT" ? input.value : Number(String(input.value).replace(",", "."));
  }
  const box = $("#calc-result");
  const numbersOk = Object.entries(values).every(([k, v]) => k === "preset" || (Number.isFinite(v) && v >= 0));
  const res = numbersOk ? CALCULATORS[type].compute(values) : null;
  if (!res) { box.replaceChildren(el("p", { class: "error", text: t("errors.bad_number") })); return; }

  const qtyText = `${fmt(res.main.qty)} ${t(`units.${res.main.unit}`)}`;
  const saveBtn = el("button", { class: "ghost", type: "button", text: t("calc.toProject") });
  saveBtn.addEventListener("click", () => {
    updateCurrent((p) => p.calcs.unshift({
      type, title: res.main.material, date: nowText(),
      lines: res.lines.map(([k, v]) => [t(`calc.r.${k}`), v]),
    }));
    saveBtn.disabled = true;
    toast(t("calc.savedToast"));
  });

  box.replaceChildren(el("div", { class: "results" }, el("div", { class: "option" },
    el("h3", { text: res.main.material }),
    el("dl", { class: "calc-lines" }, res.lines.map(([k, v]) => [el("dt", { text: t(`calc.r.${k}`) }), el("dd", { text: v })])),
    el("p", { class: "muted small", text: t("calc.note") }),
    el("div", { class: "btn-row" },
      el("button", { class: "primary", type: "button", text: t("calc.toEstimate"), onclick: () => prefillEstimate(res.main.material, qtyText) }),
      saveBtn),
  )));
  revealResult(box);
});

onLang(() => { renderCalcTypes(); renderCalcFields(); });
