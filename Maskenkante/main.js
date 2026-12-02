/*
 * Maskenkante – korrigiert eine Ebenenmaske nur innerhalb der aktuellen Auswahl.
 *
 * Ablauf einer Sitzung:
 *  1. Beim ersten Reglerzug liest das Plugin den Maskenbereich rund um die Auswahl
 *     und die Auswahl selbst in den Speicher (Imaging-API). Das ist das Backup.
 *  2. Jede Vorschau wird im Plugin berechnet (maskmath.js) und nur dieser Bereich
 *     in die Maske zurückgeschrieben. Außerhalb der Auswahl bleibt die Maske
 *     exakt wie im Backup.
 *  3. Während des Ziehens wird bei großen Bereichen eine Entwurfs-Vorschau in
 *     reduzierter Auflösung gerechnet, beim Loslassen die volle Qualität.
 *  4. "Anwenden" beendet die Sitzung, "Verwerfen" schreibt das Backup zurück.
 *
 * Im Protokoll bleibt pro Sitzung nur ein Schritt stehen: vor jeder neuen
 * Vorschau springt das Plugin auf den Zustand vor der letzten Vorschau zurück.
 */

const { app, core, action, imaging } = require("photoshop");
const { batchPlay } = action;

const MARGIN = 80;             // Randzugabe um die Auswahl (Reichweite der Filter)
const DRAFT_PIXELS = 4e6;      // ab dieser Bereichsgröße Entwurfs-Vorschau beim Ziehen
const PARAMS = ["smooth", "feather", "contrast", "shift", "transition"];

let session = null;
let maskView = false;
let showOriginal = false; // Checkbox "Original anzeigen"

class UserError extends Error {}

const $ = (id) => document.getElementById(id);

// ================================================================ UI

function setStatus(msg, kind) {
  const el = $("status");
  el.textContent = msg;
  el.className = kind || "";
}

function updateViewButton() {
  $("toggleView").textContent = maskView ? "Bild anzeigen (N)" : "Maske anzeigen (N)";
}

function explain(err) {
  if (err instanceof UserError) return err.message;
  const msg = (err && err.message) || String(err);
  if (/modal/i.test(msg)) {
    return "Photoshop ist gerade beschäftigt (z. B. offener Dialog oder aktives Werkzeug). Bitte kurz warten und erneut versuchen.";
  }
  return "Fehler: " + msg;
}

const controls = {};

function round1(x) {
  return Math.round(x * 10) / 10;
}

function formatValue(name, x) {
  return round1(x).toFixed(1).replace(".", ",") + " " + controls[name].unit;
}

function setControl(name, value) {
  const c = controls[name];
  const v = Math.min(c.max, Math.max(c.min, round1(value)));
  c.slider.value = v;
  c.field.value = formatValue(name, v);
  return v;
}

function readValues() {
  const v = {};
  for (const name of PARAMS) v[name] = round1(Number(controls[name].slider.value) || 0);
  return v;
}

function resetSliders() {
  for (const name of ["smooth", "feather", "contrast", "shift"]) setControl(name, controls[name].def);
}

// Reglerwert geändert: "Original anzeigen" automatisch ausschalten, neu rechnen.
// Beim Ziehen ("draft") wird nach kurzem Stillhalten automatisch in voller
// Qualität nachgerechnet. Mit "Hochwertige Vorschau" immer volle Qualität.
const IDLE_MS = 300;
const HQ_KEY = "maskenkante.highQuality";
let highQuality = localStorage.getItem(HQ_KEY) === "1";
let idleTimer = null;

function valuesChanged(quality) {
  setShowOriginal(false);
  if (idleTimer) {
    clearTimeout(idleTimer);
    idleTimer = null;
  }
  if (quality === "draft" && !highQuality) {
    idleTimer = setTimeout(() => {
      idleTimer = null;
      // kleiner Bereich: der Entwurf war schon volle Auflösung
      if (session && session.draftScale <= 1) return;
      requestRender("full");
    }, IDLE_MS);
    requestRender("draft");
  } else {
    requestRender("full");
  }
}

function setShowOriginal(on) {
  showOriginal = on;
  $("showOriginal").checked = on;
}

function initControls() {
  for (const row of document.querySelectorAll("[data-param]")) {
    const name = row.getAttribute("data-param");
    const slider = row.querySelector("sp-slider");
    const field = row.querySelector("sp-textfield");
    const c = {
      slider,
      field,
      unit: row.getAttribute("data-unit") || "",
      // Pfeiltasten-Schritte im Zahlenfeld (normal / mit Umschalt)
      step: Number(row.getAttribute("data-step")) || 0.1,
      bigStep: Number(row.getAttribute("data-step-big")) || 1,
      min: Number(slider.getAttribute("min")),
      max: Number(slider.getAttribute("max")),
      def: Number(slider.getAttribute("value")) || 0,
    };
    controls[name] = c;
    field.value = formatValue(name, c.def);

    // Ziehen: Entwurf, Loslassen: volle Qualität
    slider.addEventListener("input", () => {
      field.value = formatValue(name, Number(slider.value) || 0);
      valuesChanged("draft");
    });
    slider.addEventListener("change", () => {
      field.value = formatValue(name, Number(slider.value) || 0);
      valuesChanged("full");
    });

    const commitField = () => {
      const cleaned = String(field.value).replace(",", ".").replace(/[^0-9.\-]/g, "");
      const parsed = parseFloat(cleaned);
      const before = Number(slider.value);
      const v = setControl(name, isNaN(parsed) ? before : parsed);
      if (v !== before) valuesChanged("full");
    };
    field.addEventListener("change", commitField);
    field.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        commitField();
      } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault();
        const step = (e.shiftKey ? c.bigStep : c.step) * (e.key === "ArrowUp" ? 1 : -1);
        const before = Number(slider.value);
        const v = setControl(name, before + step);
        if (v !== before) valuesChanged("full");
      }
    });

    // Doppelklick auf Regler oder Beschriftung: Standardwert
    const reset = () => {
      const before = Number(slider.value);
      setControl(name, c.def);
      if (before !== c.def) valuesChanged("full");
    };
    slider.addEventListener("dblclick", reset);
    row.querySelector("sp-label").addEventListener("dblclick", reset);
  }
}

// ================================================================ Photoshop-Helfer

async function bp(desc) {
  const res = await batchPlay([desc], {});
  const r = res && res[0];
  if (r && r._obj === "error") {
    throw new Error(r.message || "Photoshop-Befehl fehlgeschlagen (" + desc._obj + ")");
  }
  return r;
}

const maskRef = { _ref: "channel", _enum: "channel", _value: "mask" };

async function getActiveLayer() {
  return bp({ _obj: "get", _target: [{ _ref: "layer", _enum: "ordinal", _value: "targetEnum" }] });
}

const unitVal = (u) => (u && typeof u === "object" ? u._value : Number(u));

async function getSelectionInfo() {
  const res = await batchPlay(
    [{
      _obj: "get",
      _target: [{ _property: "selection" }, { _ref: "document", _enum: "ordinal", _value: "targetEnum" }],
    }],
    {}
  );
  const s = res && res[0] && res[0].selection;
  if (!s) return null;
  return {
    key: JSON.stringify(s),
    bounds: {
      left: Math.floor(unitVal(s.left)),
      top: Math.floor(unitVal(s.top)),
      right: Math.ceil(unitVal(s.right)),
      bottom: Math.ceil(unitVal(s.bottom)),
    },
  };
}

function findHistoryState(doc, id) {
  const states = doc.historyStates;
  for (let i = 0; i < states.length; i++) {
    if (states[i].id === id) return states[i];
  }
  return null;
}

async function showComposite(doc) {
  try {
    doc.activeChannels = doc.compositeChannels;
  } catch (e) {
    const mode = String(doc.mode || "");
    const comp = /cmyk/i.test(mode) ? "CMYK" : /lab/i.test(mode) ? "lab" : /gray/i.test(mode) ? "black" : "RGB";
    await bp({ _obj: "select", _target: [{ _ref: "channel", _enum: "channel", _value: comp }] });
  }
}

async function targetMaskWithView(doc) {
  await showComposite(doc);
  await bp({ _obj: "select", _target: [maskRef], makeVisible: false });
  if (maskView) await bp({ _obj: "select", _target: [maskRef], makeVisible: true });
}

// Kopiert ein gelesenes Bild (Bereich got) in einen Puffer für den Bereich rect.
// Pixel außerhalb von got: Randwert fortsetzen (Maske) bzw. fill (Auswahl).
function placeInRect(data, got, rect, fill) {
  const w = rect.right - rect.left;
  const h = rect.bottom - rect.top;
  const gw = got.right - got.left;
  const gh = got.bottom - got.top;
  if (got.left === rect.left && got.top === rect.top && gw === w && gh === h) return data;
  const out = new data.constructor(w * h);
  for (let y = 0; y < h; y++) {
    let gy = y + rect.top - got.top;
    const outsideY = gy < 0 || gy >= gh;
    gy = gy < 0 ? 0 : gy >= gh ? gh - 1 : gy;
    for (let x = 0; x < w; x++) {
      let gx = x + rect.left - got.left;
      const outside = outsideY || gx < 0 || gx >= gw;
      if (outside && fill !== undefined) {
        out[y * w + x] = fill;
      } else {
        gx = gx < 0 ? 0 : gx >= gw ? gw - 1 : gx;
        out[y * w + x] = gh > 0 && gw > 0 ? data[gy * gw + gx] : 0;
      }
    }
  }
  return out;
}

function boundsOf(sb, fallback) {
  if (!sb) return fallback;
  return { left: sb.left, top: sb.top, right: sb.right, bottom: sb.bottom };
}

async function readMask(doc, layerId, rect) {
  const res = await imaging.getLayerMask({ documentID: doc.id, layerID: layerId, kind: "user", sourceBounds: rect });
  try {
    const raw = await res.imageData.getData({ chunky: true });
    const size = res.imageData.componentSize;
    if (size === 32) throw new UserError("32-Bit-Dokumente werden nicht unterstützt.");
    const maxVal = size === 16 ? 32768 : 255;
    const placed = placeInRect(raw, boundsOf(res.sourceBounds, rect), rect);
    return { data: MaskMath.toFloat(placed, maxVal), maxVal };
  } finally {
    res.imageData.dispose();
  }
}

async function readSelection(doc, rect) {
  const res = await imaging.getSelection({ documentID: doc.id, sourceBounds: rect });
  try {
    const raw = await res.imageData.getData({ chunky: true });
    const maxVal = res.imageData.componentSize === 16 ? 32768 : 255;
    const placed = placeInRect(raw, boundsOf(res.sourceBounds, rect), rect, 0);
    return MaskMath.toFloat(placed, maxVal);
  } finally {
    res.imageData.dispose();
  }
}

async function writeMask(s, floatData) {
  const buffer = MaskMath.toInt(floatData, s.maxVal);
  const opts = { width: s.w, height: s.h, components: 1, chunky: true, colorSpace: "Grayscale" };
  let imageData;
  try {
    imageData = await imaging.createImageDataFromBuffer(buffer, opts);
  } catch (e) {
    imageData = await imaging.createImageDataFromBuffer(buffer, Object.assign({ colorProfile: "Gray Gamma 2.2" }, opts));
  }
  try {
    await imaging.putLayerMask({
      documentID: s.docId,
      layerID: s.layerId,
      kind: "user",
      imageData,
      replace: false,
      targetBounds: { left: s.rect.left, top: s.rect.top },
      commandName: "Maskenkorrektur",
    });
  } finally {
    imageData.dispose();
  }
}

// ================================================================ Sitzung

async function startSession(doc, layer, sel) {
  if (!layer.hasUserMask) {
    throw new UserError("Die aktive Ebene „" + layer.name + "“ hat keine Ebenenmaske.");
  }
  const docW = Math.round(Number(doc.width));
  const docH = Math.round(Number(doc.height));
  // Ohne Auswahl: die gesamte Maske bearbeiten
  const rect = sel
    ? {
        left: Math.max(0, sel.bounds.left - MARGIN),
        top: Math.max(0, sel.bounds.top - MARGIN),
        right: Math.min(docW, sel.bounds.right + MARGIN),
        bottom: Math.min(docH, sel.bounds.bottom + MARGIN),
      }
    : { left: 0, top: 0, right: docW, bottom: docH };
  const w = rect.right - rect.left;
  const h = rect.bottom - rect.top;
  if (w <= 0 || h <= 0) throw new UserError("Die Auswahl liegt außerhalb des Dokuments.");

  const mask = await readMask(doc, layer.layerID, rect);
  const S = sel ? await readSelection(doc, rect) : null; // null = alles

  const draftScale = w * h > DRAFT_PIXELS ? Math.min(4, Math.ceil(Math.sqrt((w * h) / DRAFT_PIXELS)) + 1) : 1;

  session = {
    docId: doc.id,
    layerId: layer.layerID,
    selKey: sel ? sel.key : null,
    rect, w, h,
    maxVal: mask.maxVal,
    B: mask.data,
    S,
    weight: null,      // { t, data }
    draftScale,
    draft: null,       // verkleinertes Backup
    baseStateId: doc.activeHistoryState.id,
    lastPreviewStateId: null,
  };
}

function getWeight(s, t) {
  if (!s.S) return null; // ganze Maske: volle Wirkung überall
  if (!s.weight || s.weight.t !== t) {
    s.weight = { t, data: MaskMath.transitionWeight(s.S, s.w, s.h, t) };
  }
  return s.weight.data;
}

function computePreview(s, v, quality) {
  if (showOriginal) return s.B;
  const p ={ smooth: v.smooth, shift: v.shift, feather: v.feather, contrast: v.contrast };
  let work;
  if (quality === "draft" && s.draftScale > 1) {
    const k = s.draftScale;
    if (!s.draft) s.draft = MaskMath.downsample(s.B, s.w, s.h, k);
    const lp = {
      smooth: p.smooth / k,
      shift: p.shift / k,
      feather: p.feather / k,
      contrast: p.contrast,
      edgeWidth: MaskMath.SMOOTH_EDGE_WIDTH / k,
      shiftEdgeWidth: MaskMath.SHIFT_EDGE_WIDTH / k,
    };
    const lr = MaskMath.processMask(s.draft.data, s.draft.w, s.draft.h, lp);
    work = MaskMath.upsample(lr, s.draft.w, s.draft.h, k, s.w, s.h);
  } else {
    work = MaskMath.processMask(s.B, s.w, s.h, p);
  }
  const weight = getWeight(s, v.transition);
  return weight ? MaskMath.blend(s.B, work, weight) : work;
}

async function renderPreview(v, quality) {
  await core.executeAsModal(async (ctx) => {
    const doc = app.activeDocument;
    if (!doc) throw new UserError("Kein Dokument geöffnet.");
    if (session && session.docId !== doc.id) {
      throw new UserError("Die laufende Korrektur gehört zu einem anderen Dokument. Bitte dort „Anwenden“ oder „Verwerfen“.");
    }

    const layer = await getActiveLayer();
    const sel = await getSelectionInfo();

    // Neue/aufgehobene Auswahl oder andere Ebene: bisherige Korrektur bleibt, neue Sitzung
    const selKey = sel ? sel.key : null;
    if (session && (layer.layerID !== session.layerId || selKey !== session.selKey)) {
      session = null;
    }
    if (!session) await startSession(doc, layer, sel);

    const out = computePreview(session, v, quality);

    // Protokoll schlank halten: letzte Vorschau zurücknehmen
    const cur = doc.activeHistoryState;
    if (session.lastPreviewStateId && cur && cur.id === session.lastPreviewStateId) {
      const base = findHistoryState(doc, session.baseStateId);
      if (base) doc.activeHistoryState = base;
    }

    const hid = await ctx.hostControl.suspendHistory({ documentID: doc.id, name: "Maskenkorrektur" });
    await writeMask(session, out);
    await ctx.hostControl.resumeHistory(hid, true);
    session.lastPreviewStateId = doc.activeHistoryState.id;
  }, { commandName: "Maskenkorrektur" });
}

// ================================================================ Render-Schleife

let pendingQuality = null;
let loopPromise = null;

function requestRender(quality) {
  pendingQuality = pendingQuality === "full" || quality === "full" ? "full" : "draft";
  if (!loopPromise) loopPromise = renderLoop();
}

async function renderLoop() {
  try {
    while (pendingQuality) {
      const q = pendingQuality;
      pendingQuality = null;
      try {
        await renderPreview(readValues(), q);
        setStatus(
          showOriginal
            ? "Original wird angezeigt."
            : q === "draft" && session && session.draftScale > 1
            ? "Entwurf – volle Qualität beim Stillhalten oder Loslassen."
            : session && !session.S
            ? "Keine Auswahl – die gesamte Maske wird bearbeitet."
            : "Vorschau aktiv – „Anwenden“ übernimmt, „Verwerfen“ stellt die Maske wieder her.",
          "active"
        );
      } catch (err) {
        setStatus(explain(err), "error");
        pendingQuality = null;
      }
    }
  } finally {
    loopPromise = null;
  }
}

async function waitForRender() {
  if (loopPromise) await loopPromise;
}

// ================================================================ Buttons und Befehle

async function onApply() {
  await waitForRender();
  if (!session) {
    setStatus("Keine laufende Korrektur.");
    return;
  }
  session = null;
  setShowOriginal(false);
  resetSliders();
  clearPresetSelection();
  setStatus("Übernommen. Nächsten Bereich auswählen und weiter korrigieren.");
}

async function onCancel() {
  await waitForRender();
  if (!session) {
    resetSliders();
    setStatus("Keine laufende Korrektur.");
    return;
  }
  try {
    await core.executeAsModal(async (ctx) => {
      const doc = app.activeDocument;
      if (!doc || doc.id !== session.docId) {
        throw new UserError("Bitte das Dokument der laufenden Korrektur aktivieren.");
      }
      const cur = doc.activeHistoryState;
      const base = findHistoryState(doc, session.baseStateId);
      if (session.lastPreviewStateId && cur && cur.id === session.lastPreviewStateId && base) {
        doc.activeHistoryState = base;
      } else {
        const hid = await ctx.hostControl.suspendHistory({ documentID: doc.id, name: "Maskenkorrektur verwerfen" });
        await writeMask(session, session.B);
        await ctx.hostControl.resumeHistory(hid, true);
      }
    }, { commandName: "Maskenkorrektur verwerfen" });
    session = null;
    setShowOriginal(false);
    resetSliders();
    clearPresetSelection();
    setStatus("Verworfen – Maske ist wieder im Ausgangszustand.");
  } catch (err) {
    setStatus(explain(err), "error");
  }
}

async function onToggleView() {
  await waitForRender();
  const next = !maskView;
  try {
    await core.executeAsModal(async () => {
      const doc = app.activeDocument;
      if (!doc) throw new UserError("Kein Dokument geöffnet.");
      const layer = await getActiveLayer();
      if (!layer.hasUserMask) throw new UserError("Die aktive Ebene hat keine Ebenenmaske.");
      maskView = next;
      await targetMaskWithView(doc);
    }, { commandName: "Maskenansicht umschalten" });
  } catch (err) {
    setStatus(explain(err), "error");
  }
  updateViewButton();
}

// ================================================================ Vorgaben

const PRESET_KEY = "maskenkante.presets.v1";
let currentPreset = null; // Name der gewählten Vorgabe
let presetMode = null;    // "save" | "rename" | "delete"

function loadPresets() {
  try {
    const list = JSON.parse(localStorage.getItem(PRESET_KEY) || "[]");
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}

function storePresets(list) {
  list.sort((a, b) => a.name.localeCompare(b.name, "de"));
  localStorage.setItem(PRESET_KEY, JSON.stringify(list));
}

function rebuildPresetMenu() {
  const menu = $("presetMenu");
  while (menu.firstChild) menu.removeChild(menu.firstChild);
  const entries = [{ label: "Standardwerte", value: "" }].concat(
    loadPresets().map((p) => ({ label: p.name, value: p.name }))
  );
  let selectedIndex = -1;
  entries.forEach((e, i) => {
    const item = document.createElement("sp-menu-item");
    item.textContent = e.label;
    item.setAttribute("data-value", e.value);
    if (currentPreset !== null && e.value === currentPreset) {
      item.setAttribute("selected", "");
      selectedIndex = i;
    }
    menu.appendChild(item);
  });
  try {
    $("presetPicker").selectedIndex = selectedIndex;
  } catch (e) { /* ältere UXP-Versionen */ }
}

// Menü zurück auf "Vorgabe wählen"
function clearPresetSelection() {
  currentPreset = null;
  closePresetEdit();
  rebuildPresetMenu();
  try {
    $("presetPicker").selectedIndex = -1;
  } catch (e) { /* ältere UXP-Versionen */ }
}

function onPresetPicked() {
  const picker = $("presetPicker");
  const items = $("presetMenu").querySelectorAll("sp-menu-item");
  const item = items[picker.selectedIndex];
  if (!item) return;
  const name = item.getAttribute("data-value");
  if (!name) {
    currentPreset = null;
    for (const key of PARAMS) setControl(key, controls[key].def);
    rebuildPresetMenu();
  } else {
    const preset = loadPresets().find((p) => p.name === name);
    if (!preset) return;
    currentPreset = name;
    for (const key of PARAMS) {
      if (typeof preset.values[key] === "number") setControl(key, preset.values[key]);
    }
  }
  closePresetEdit();
  valuesChanged("full");
}

function openPresetEdit(mode) {
  if ((mode === "rename" || mode === "delete") && !currentPreset) {
    setStatus("Bitte zuerst eine eigene Vorgabe im Menü wählen.");
    return;
  }
  presetMode = mode;
  const field = $("presetName");
  $("presetEdit").style.display = "flex";
  if (mode === "delete") {
    $("presetPrompt").textContent = "Vorgabe „" + currentPreset + "“ löschen?";
    $("presetPrompt").style.display = "block";
    field.style.display = "none";
    $("presetOk").textContent = "Löschen";
  } else {
    $("presetPrompt").textContent = mode === "rename" ? "Neuer Name:" : "Aktuelle Werte speichern als:";
    $("presetPrompt").style.display = "block";
    field.style.display = "block";
    field.value = currentPreset || "";
    $("presetOk").textContent = mode === "rename" ? "Umbenennen" : "Speichern";
    try { field.focus(); } catch (e) { /* egal */ }
  }
}

function closePresetEdit() {
  presetMode = null;
  $("presetEdit").style.display = "none";
}

function confirmPresetEdit() {
  const list = loadPresets();
  if (presetMode === "delete") {
    storePresets(list.filter((p) => p.name !== currentPreset));
    setStatus("Vorgabe „" + currentPreset + "“ gelöscht.");
    currentPreset = null;
  } else {
    const name = String($("presetName").value || "").trim();
    if (!name) {
      setStatus("Bitte einen Namen eingeben.", "error");
      return;
    }
    if (presetMode === "rename") {
      if (name !== currentPreset && list.some((p) => p.name === name)) {
        setStatus("Eine Vorgabe „" + name + "“ gibt es schon.", "error");
        return;
      }
      const p = list.find((x) => x.name === currentPreset);
      if (p) p.name = name;
      storePresets(list);
      setStatus("Vorgabe umbenannt in „" + name + "“.");
    } else {
      const existing = list.find((x) => x.name === name);
      if (existing) {
        existing.values = readValues();
        setStatus("Vorgabe „" + name + "“ aktualisiert.");
      } else {
        list.push({ name, values: readValues() });
        setStatus("Vorgabe „" + name + "“ gespeichert.");
      }
      storePresets(list);
    }
    currentPreset = name;
  }
  closePresetEdit();
  rebuildPresetMenu();
}

function initPresets() {
  rebuildPresetMenu();
  closePresetEdit();
  $("presetPicker").addEventListener("change", onPresetPicked);
  $("presetSave").addEventListener("click", () => openPresetEdit("save"));
  $("presetRename").addEventListener("click", () => openPresetEdit("rename"));
  $("presetDelete").addEventListener("click", () => openPresetEdit("delete"));
  $("presetOk").addEventListener("click", confirmPresetEdit);
  $("presetCancel").addEventListener("click", closePresetEdit);
  $("presetName").addEventListener("keydown", (e) => {
    if (e.key === "Enter") confirmPresetEdit();
    else if (e.key === "Escape") closePresetEdit();
  });
}

// ================================================================ Init

initControls();
initPresets();
$("highQuality").checked = highQuality;
$("highQuality").addEventListener("change", () => {
  highQuality = !!$("highQuality").checked;
  localStorage.setItem(HQ_KEY, highQuality ? "1" : "0");
});
$("showOriginal").addEventListener("change", () => {
  showOriginal = !!$("showOriginal").checked;
  if (session) requestRender("full");
});
$("apply").addEventListener("click", onApply);
$("cancel").addEventListener("click", onCancel);
$("toggleView").addEventListener("click", onToggleView);
updateViewButton();

// Taste N im Bedienfeld: Maske/Bild umschalten (nicht beim Tippen in Zahlenfeldern)
document.addEventListener("keydown", (e) => {
  const tag = (e.target && e.target.tagName || "").toLowerCase();
  if (tag === "sp-textfield" || tag === "input") return;
  if ((e.key === "n" || e.key === "N") && !e.metaKey && !e.ctrlKey && !e.altKey) {
    e.preventDefault();
    onToggleView();
  }
});

// Menübefehl unter Plug-ins → Maskenkante (dort per Tastaturbefehl belegbar, sofern Photoshop das anbietet)
try {
  require("uxp").entrypoints.setup({
    commands: {
      toggleMaskView: () => onToggleView(),
    },
    panels: {
      maskenkantePanel: {
        show() {},
      },
    },
  });
} catch (e) {
  console.warn("entrypoints.setup fehlgeschlagen", e);
}
