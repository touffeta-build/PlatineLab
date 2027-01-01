"use strict";

const BASE_NODES = [];
for (let i = 0; i < 24; i++) BASE_NODES.push("B:" + i);
["J:PSU+", "J:PSU-", "J:DMM+", "J:DMM-", "J:OSC_CH1", "J:OSC_CH2", "J:OSC_GND"].forEach(j => BASE_NODES.push(j));

const ZOOM_STEPS = [500, 600, 720, 860];

const QUICK_MODULES = [
  { short: "Résistance", spec: { type: "resistor", label: "1 kΩ", sub: "2 W", value: 1000, power: 2 } },
  { short: "Condo", spec: { type: "capacitor_np", label: "10 µF", sub: "Non polarisé", value: 10e-6, maxV: 63 } },
  { short: "DEL", spec: { type: "led", label: "DEL Rouge", sub: "Vf ≈ 1,8 V", color: "red", vf: 1.8 } },
  { short: "Inter.", spec: { type: "switch", label: "Interrupteur", sub: "À bascule", value: 0, closed: false } }
];

const state = {
  face: "squares",
  modules: [],
  cables: [],
  boards: {
    squares: { modules: [], cables: [] },
    cross: { modules: [], cables: [] }
  },
  nextId: 1,
  selectedModuleId: null,
  armedSpec: null,
  activeCableColor: null,
  cableDisplayMode: "hybrid",
  highlightedCableId: null,
  pendingCableStart: null,
  customR: 2200,
  zoomIdx: 1,
  psu: { on: true, wave: "dc", voltage: 9.0, freq: 25, iLimit: 1.0, current: 0, limiting: false },
  dmm: { mode: "VDC", reading: "0.00 V", idealReading: "0.00 V", beepEnabled: false, continuityBeep: false, poweredWarn: false, vBuf: [], tBuf: [] },
  scope: {
    run: true,
    timeMsDiv: 10,
    gainVDiv: 5,
    mode: "yt",
    tBuf: [],
    ch1Buf: [],
    ch2Buf: [],
    trig: { source: "ch1", edge: "rising", level: 0, mode: "auto", status: "AUTO" },
    cursors: { mode: "off", t1: 0.25, t2: 0.75, u1: 0.28, u2: 0.72 }
  },
  simTime: 0,
  socketCoords: {},
  wsSocketCoords: {},
  wsInstCoords: {},
  guttersX: [],
  guttersY: [],
  wsSurfaceOffset: { x: 0, y: 0 },
  wsBoardRight: 700,
  wsInstLeft: 740,
  validBridges: [],
  topoCache: null,
  topoDirty: true,
  simDirty: true,
  fuseBlownDirty: false,
  steadyFrames: 0,
  nodeVoltagesByRoot: {},
  circuitAnalysis: { label: "En attente", cls: "topo-open", relations: {} },
  domCache: { dmm: "", dmmIdeal: "", psuI: "", psuLim: "", alerts: "", ch1: "", ch2: "" }
};

/* Helpers */
function fmtFr(str) {
  return String(str).replace(/\./g, ",");
}

/* Cached DOM References */
const wsEl = document.querySelector(".workspace");
const boardViewport = document.getElementById("boardScrollViewport");
const leyboldChassis = document.getElementById("leyboldChassis");
const boardSurface = document.getElementById("boardSurface");
const boardGrid = document.getElementById("boardGrid");
const modulesLayer = document.getElementById("modulesLayer");
const slotsLayer = document.getElementById("slotsLayer");
const boardCablesSvg = document.getElementById("boardCablesSvg");
const cablesSvg = document.getElementById("cablesSvg");
const libraryContainer = document.getElementById("libraryContainer");
const librarySearchInput = document.getElementById("librarySearchInput");
const libModeToggleBtn = document.getElementById("libModeToggleBtn");
const uiModeBtns = Array.from(document.querySelectorAll("#uiModeSeg [data-ui-mode]"));
const quickModulesGrid = document.getElementById("quickModulesGrid");
const allModulesBtn = document.getElementById("allModulesBtn");
const inspectorBar = document.getElementById("inspectorBar");
const alertZone = document.getElementById("alertZone");
const topoBadge = document.getElementById("topoBadge");
const nodeTooltip = document.getElementById("nodeTooltip");
const toastEl = document.getElementById("toast");

const desktopToolbarSlot = document.getElementById("desktopToolbarSlot");
const mobileToolsCard = document.getElementById("mobileToolsCard");
const toolbarRoot = document.getElementById("toolbarRoot");
const mobHeaderBackPcBtn = document.getElementById("mobHeaderBackPcBtn");
const mobHeaderFlipBtn = document.getElementById("mobHeaderFlipBtn");
const mobHeaderMenuBtn = document.getElementById("mobHeaderMenuBtn");

const faceLabelEl = document.getElementById("faceLabel");
const topologyBadgeEl = document.getElementById("topologyBadge");
const dmmReadoutEl = document.getElementById("dmmReadout");
const dmmIdealReadoutEl = document.getElementById("dmmIdealReadout");
const dmmSubEl = document.getElementById("dmmSub");
const mobDmmDisplayEl = document.getElementById("mobDmmDisplay");
const mobDmmIdealDisplayEl = document.getElementById("mobDmmIdealDisplay");
const dmmBeepBtn = document.getElementById("dmmBeepBtn");
const dmmWarnEl = document.getElementById("dmmWarn");

const psuPowerBtn = document.getElementById("psuPowerBtn");
const mobPsuBtn = document.getElementById("mobPsuBtn");
const psuVoltSlider = document.getElementById("psuVoltSlider");
const psuVoltVal = document.getElementById("psuVoltVal");
const psuVoltLabel = document.getElementById("psuVoltLabel");
const psuFreqRow = document.getElementById("psuFreqRow");
const psuFreqSlider = document.getElementById("psuFreqSlider");
const psuFreqVal = document.getElementById("psuFreqVal");
const psuLimitSlider = document.getElementById("psuLimitSlider");
const psuLimitVal = document.getElementById("psuLimitVal");
const psuLimPresetBtns = Array.from(document.querySelectorAll("[data-psu-lim]"));
const psuCurrentVal = document.getElementById("psuCurrentVal");
const psuLimitBadge = document.getElementById("psuLimitBadge");

const scopeCanvas = document.getElementById("scopeCanvas");
const scopeCtx = scopeCanvas.getContext("2d");
const scopeCh1StatEl = document.getElementById("scopeCh1Stat");
const scopeCh2StatEl = document.getElementById("scopeCh2Stat");
const scopeRunBtn = document.getElementById("scopeRunBtn");
const scopeTimeSlider = document.getElementById("scopeTimeSlider");
const scopeTimeVal = document.getElementById("scopeTimeVal");
const scopeGainSlider = document.getElementById("scopeGainSlider");
const scopeGainVal = document.getElementById("scopeGainVal");

const mobZoomFitBtn = document.getElementById("mobZoomFitBtn");
const mobZoomOutBtn = document.getElementById("mobZoomOutBtn");
const mobZoomInBtn = document.getElementById("mobZoomInBtn");
const viewModeBtn = document.getElementById("viewModeBtn");
const presetSelect = document.getElementById("presetSelect");
const flipBoardBtn = document.getElementById("flipBoardBtn");
const clearBoardBtn = document.getElementById("clearBoardBtn");
const undoBtn = document.getElementById("undoBtn");
const redoBtn = document.getElementById("redoBtn");
const mobUndoBtn = document.getElementById("mobUndoBtn");
const mobRedoBtn = document.getElementById("mobRedoBtn");

const cableModeBtns = Array.from(document.querySelectorAll(".cable-mode-btn"));
const cableVisModeBtns = Array.from(document.querySelectorAll("#cableModeSeg [data-cable-mode]"));
const mobTabBtns = Array.from(document.querySelectorAll(".mob-tab-btn"));
const psuWaveBtns = Array.from(document.querySelectorAll("#psuWaveBtns .mini-btn"));
const dmmModeBtns = Array.from(document.querySelectorAll("#dmmModeBtns .mini-btn"));

const instJackMap = {};
document.querySelectorAll(".inst-jack[data-jack]").forEach(el => {
  instJackMap[el.dataset.jack] = el;
});

const socketElMap = new Map();
const blockEls = new Array(24);
const blockSocketCache = Array.from({ length: 24 }, () => []);
const moduleElMap = new Map();
const libSpecs = [];
const libItemEls = [];
let libGroupEls = [];
const quickModBtns = [];

let activeEquipotentialEls = [];
let activeSnapEls = [];
let activeCableStartEl = null;
let armedLibEl = null;

let _sleepTimer = 0;

function wakeSimLoop() {
  if (_sleepTimer) {
    clearTimeout(_sleepTimer);
    _sleepTimer = 0;
    requestAnimationFrame(tick);
  }
}

function markTopologyDirty() {
  state.topoDirty = true;
  state.simDirty = true;
  state.steadyFrames = 0;
  wakeSimLoop();
}

function markSimDirty() {
  state.simDirty = true;
  state.steadyFrames = 0;
  wakeSimLoop();
}

/* Historique Annuler / Rétablir (60 actions max, sans caches ni tampons oscilloscope) */
const HISTORY_LIMIT = 60;
const history = {
  stack: [],
  keys: [],
  index: -1
};

function cloneModuleForSnapshot(m) {
  const entry = {
    id: m.id,
    spec: { ...m.spec },
    sockA: m.sockA,
    sockB: m.sockB,
    rot: m.rot,
    closed: m.closed,
    ratio: m.ratio,
    light: m.light,
    temp: Number.isFinite(m.temp) ? m.temp : 25,
    blown: !!m.blown
  };
  if (m.pins && isMultiPinSpec(m.spec)) {
    entry.pins = { ...m.pins };
    if (Number.isFinite(m.anchorBr)) entry.anchorBr = m.anchorBr;
    if (Number.isFinite(m.anchorBc)) entry.anchorBc = m.anchorBc;
  }
  return entry;
}

function cloneCableForSnapshot(c) {
  return { id: c.id, from: c.from, to: c.to, color: c.color };
}

function hydrateModuleFromSnapshot(m) {
  const entry = {
    id: m.id,
    spec: { ...m.spec },
    sockA: m.sockA,
    sockB: m.sockB,
    rot: m.rot,
    closed: m.closed,
    ratio: m.ratio,
    light: m.light,
    temp: Number.isFinite(m.temp) ? m.temp : 25,
    blown: !!m.blown,
    iL: 0,
    vCap: 0,
    lastI: 0,
    lastV: 0,
    lastP: 0,
    overloaded: false,
    _lastLit: false
  };
  if (m.pins && isMultiPinSpec(m.spec)) {
    entry.pins = { ...m.pins };
    if (Number.isFinite(m.anchorBr)) entry.anchorBr = m.anchorBr;
    if (Number.isFinite(m.anchorBc)) entry.anchorBc = m.anchorBc;
  }
  return entry;
}

function cloneBoardSnapshot(board) {
  const src = board && typeof board === "object" ? board : { modules: [], cables: [] };
  return {
    modules: Array.isArray(src.modules) ? src.modules.map(cloneModuleForSnapshot) : [],
    cables: Array.isArray(src.cables) ? src.cables.map(cloneCableForSnapshot) : []
  };
}

function syncActiveBoardToStore() {
  state.boards[state.face] = {
    modules: state.modules.map(cloneModuleForSnapshot),
    cables: state.cables.map(cloneCableForSnapshot)
  };
}

function loadBoardFromStore(face) {
  const stored = state.boards[face] || { modules: [], cables: [] };
  state.modules = Array.isArray(stored.modules) ? stored.modules.map(hydrateModuleFromSnapshot) : [];
  state.cables = Array.isArray(stored.cables) ? stored.cables.map(cloneCableForSnapshot) : [];
}

function captureSnapshot() {
  syncActiveBoardToStore();
  const boards = {
    squares: cloneBoardSnapshot(state.boards.squares),
    cross: cloneBoardSnapshot(state.boards.cross)
  };
  const active = boards[state.face];
  return {
    face: state.face,
    selectedModuleId: state.selectedModuleId,
    nextId: state.nextId,
    modules: active.modules.map(cloneModuleForSnapshot),
    cables: active.cables.map(cloneCableForSnapshot),
    boards,
    psu: {
      on: !!state.psu.on,
      wave: state.psu.wave,
      voltage: state.psu.voltage,
      freq: state.psu.freq,
      iLimit: Number.isFinite(state.psu.iLimit) ? state.psu.iLimit : 1.0
    },
    dmmMode: state.dmm.mode,
    scope: {
      run: !!state.scope.run,
      timeMsDiv: state.scope.timeMsDiv,
      gainVDiv: state.scope.gainVDiv
    }
  };
}

function syncHistoryButtons() {
  const canUndo = history.index > 0;
  const canRedo = history.index >= 0 && history.index < history.stack.length - 1;
  const undoLabel = canUndo ? `Annuler : ${history.stack[history.index].label || "action"} (Ctrl+Z)` : "Rien à annuler (Ctrl+Z)";
  const redoLabel = canRedo ? `Rétablir : ${history.stack[history.index + 1].label || "action"} (Ctrl+Maj+Z)` : "Rien à rétablir (Ctrl+Maj+Z)";

  if (undoBtn) { undoBtn.disabled = !canUndo; undoBtn.title = undoLabel; }
  if (mobUndoBtn) { mobUndoBtn.disabled = !canUndo; mobUndoBtn.title = undoLabel; }
  if (redoBtn) { redoBtn.disabled = !canRedo; redoBtn.title = redoLabel; }
  if (mobRedoBtn) { mobRedoBtn.disabled = !canRedo; mobRedoBtn.title = redoLabel; }
}

function initHistory() {
  const snap = captureSnapshot();
  history.stack = [{ snap, label: "État initial" }];
  history.keys = [JSON.stringify(snap)];
  history.index = 0;
  syncHistoryButtons();
}

function commitHistory(label) {
  const snap = captureSnapshot();
  const key = JSON.stringify(snap);
  if (history.index >= 0 && history.keys[history.index] === key) return;

  history.stack.length = history.index + 1;
  history.keys.length = history.index + 1;
  history.stack.push({ snap, label });
  history.keys.push(key);

  if (history.stack.length > HISTORY_LIMIT + 1) {
    history.stack.shift();
    history.keys.shift();
  }
  history.index = history.stack.length - 1;
  syncHistoryButtons();
  if (window.STEStorage) {
    if (typeof window.STEStorage.onContentEdited === "function") {
      window.STEStorage.onContentEdited();
    }
    window.STEStorage.scheduleAutoSave();
  }
}

function applySnapshot(snap) {
  const faceChanged = state.face !== snap.face;
  const otherFace = snap.face === "squares" ? "cross" : "squares";
  if (snap.boards && typeof snap.boards === "object") {
    state.boards.squares = cloneBoardSnapshot(snap.boards.squares);
    state.boards.cross = cloneBoardSnapshot(snap.boards.cross);
    if (!snap.boards[snap.face] && Array.isArray(snap.modules) && Array.isArray(snap.cables)) {
      state.boards[snap.face] = cloneBoardSnapshot({ modules: snap.modules, cables: snap.cables });
    }
  } else {
    state.boards[snap.face] = cloneBoardSnapshot({ modules: snap.modules, cables: snap.cables });
    state.boards[otherFace] = { modules: [], cables: [] };
  }
  state.face = snap.face;
  state.nextId = Math.max(state.nextId, snap.nextId);
  loadBoardFromStore(state.face);
  state.selectedModuleId = state.modules.some(m => m.id === snap.selectedModuleId) ? snap.selectedModuleId : null;
  state.armedSpec = null;
  state.pendingCableStart = null;
  state.highlightedCableId = null;
  clearArmedLibHighlight();
  clearCableStartHighlight();

  state.psu.on = snap.psu.on;
  state.psu.wave = snap.psu.wave;
  state.psu.voltage = snap.psu.voltage;
  state.psu.freq = snap.psu.freq;
  state.psu.iLimit = Math.max(0.01, Math.min(1.0, Number.isFinite(snap.psu.iLimit) ? snap.psu.iLimit : 1.0));
  state.dmm.mode = snap.dmmMode;
  state.scope.run = snap.scope.run;
  state.scope.timeMsDiv = snap.scope.timeMsDiv;
  state.scope.gainVDiv = snap.scope.gainVDiv;
  resetInstrumentBuffers();

  syncPsuPowerButtons();
  syncPsuLimitUi();
  psuVoltSlider.value = state.psu.voltage;
  psuVoltVal.textContent = fmtFr(state.psu.voltage.toFixed(1)) + " V";
  psuFreqSlider.value = state.psu.freq;
  psuFreqVal.textContent = state.psu.freq + " Hz";
  psuFreqRow.style.display = state.psu.wave === "dc" ? "none" : "flex";
  psuVoltLabel.textContent = state.psu.wave === "dc" ? "Tension" : "Amplitude";
  for (let i = 0; i < psuWaveBtns.length; i++) {
    psuWaveBtns[i].classList.toggle("active", psuWaveBtns[i].dataset.wave === state.psu.wave);
  }
  for (let i = 0; i < dmmModeBtns.length; i++) {
    dmmModeBtns[i].classList.toggle("active", dmmModeBtns[i].dataset.mode === state.dmm.mode);
  }
  if (dmmSubEl && subMap[state.dmm.mode]) dmmSubEl.textContent = subMap[state.dmm.mode];
  scopeRunBtn.textContent = state.scope.run ? "RUN" : "PAUSE";
  scopeRunBtn.classList.toggle("active", state.scope.run);
  scopeTimeSlider.value = state.scope.timeMsDiv;
  scopeTimeVal.textContent = state.scope.timeMsDiv + " ms/d";
  scopeGainSlider.value = state.scope.gainVDiv;
  scopeGainVal.textContent = state.scope.gainVDiv + " V/div";
  if (window.STEScope && typeof window.STEScope.syncControlsFromState === "function") {
    window.STEScope.syncControlsFromState();
  }

  if (presetSelect) presetSelect.value = "";
  markTopologyDirty();
  if (faceChanged) {
    renderBoard();
  } else {
    renderPlacedModules();
    renderAvailableSlots();
    renderCables();
  }
  renderInspector();
  syncHistoryButtons();
}

function undo() {
  if (history.index <= 0) return;
  const label = history.stack[history.index].label || "action";
  history.index -= 1;
  applySnapshot(history.stack[history.index].snap);
  if (window.STESfx) window.STESfx.play("undo", false);
  if (window.STEStorage) window.STEStorage.scheduleAutoSave();
  showToast(`Annulé : ${label}`);
}

function redo() {
  if (history.index < 0 || history.index >= history.stack.length - 1) return;
  history.index += 1;
  const entry = history.stack[history.index];
  applySnapshot(entry.snap);
  if (window.STESfx) window.STESfx.play("undo", true);
  if (window.STEStorage) window.STEStorage.scheduleAutoSave();
  showToast(`Rétabli : ${entry.label || "action"}`);
}

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add("show");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toastEl.classList.remove("show"), 2600);
}

/* Maintenir les colonnes collantes juste sous un en-tête de 1 ou 2 lignes */
function syncHeaderOffset() {
  if (window.__STE_IS_MOBILE) return;
  const hdr = document.querySelector("header");
  if (!hdr || typeof hdr.getBoundingClientRect !== "function") return;
  const h = Math.ceil(hdr.getBoundingClientRect().height);
  if (h > 0) {
    document.documentElement.style.setProperty("--header-h", (h + 10) + "px");
  }
}

/* Tuile de grain papier légère générée une seule fois (évite le filtre SVG feTurbulence coûteux) */
function initPaperGrainTile() {
  const layer = document.querySelector(".paper-grain-layer");
  if (!layer || typeof document.createElement !== "function") return;
  try {
    const size = 160;
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const img = ctx.createImageData(size, size);
    const d = img.data;
    let seed = 1337;
    for (let i = 0; i < d.length; i += 4) {
      seed = (seed * 16807) % 2147483647;
      const v = 228 + (seed % 26);
      d[i] = v;
      d[i + 1] = v - 2;
      d[i + 2] = v - 6;
      d[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    layer.style.backgroundImage = `url(${c.toDataURL("image/png")})`;
  } catch (_) {}
}

/* Move shared toolbar cleanly between desktop header and mobile Outils tab */
function syncToolbarSlot() {
  const isMob = !!window.__STE_IS_MOBILE;
  if (isMob && mobileToolsCard && toolbarRoot.parentNode !== mobileToolsCard) {
    mobileToolsCard.appendChild(toolbarRoot);
  } else if (!isMob && desktopToolbarSlot && toolbarRoot.parentNode !== desktopToolbarSlot) {
    desktopToolbarSlot.appendChild(toolbarRoot);
  }
  syncHeaderOffset();
}

function setMobileTab(tab, fromUser = true) {
  const changed = document.body.dataset.mobTab !== tab;
  document.body.dataset.mobTab = tab;
  for (let j = 0; j < mobTabBtns.length; j++) {
    mobTabBtns[j].classList.toggle("active", mobTabBtns[j].dataset.tab === tab);
  }
  if (fromUser && changed && window.STESfx) window.STESfx.play("click");
  if (tab === "board") {
    scheduleGeometrySync(true);
  } else if (tab === "instruments") {
    requestAnimationFrame(() => drawScope());
  }
}
window.STESetMobileTab = setMobileTab;

/* Cahier 5/5 — Mode Débutant / Avancé + Bibliothèque repliable, Favoris & Récents */
const UI_MODE_KEY = "ste_lab_ui_mode_v1";
const LIB_FAVS_KEY = "ste_lab_lib_favs_v1";
const LIB_RECENTS_KEY = "ste_lab_lib_recents_v1";
const LIB_COLLAPSED_KEY = "ste_lab_lib_collapsed_v1";
const LIB_RECENTS_MAX = 4;

function readStorageJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (_) {
    return fallback;
  }
}

function writeStorageJson(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch (_) {}
}

function readUiMode() {
  try {
    const v = localStorage.getItem(UI_MODE_KEY);
    return v === "advanced" ? "advanced" : "beginner";
  } catch (_) {
    return "beginner";
  }
}

state.uiMode = readUiMode();
let libFavKeys = Array.isArray(readStorageJson(LIB_FAVS_KEY, [])) ? readStorageJson(LIB_FAVS_KEY, []) : [];
let libRecentKeys = Array.isArray(readStorageJson(LIB_RECENTS_KEY, [])) ? readStorageJson(LIB_RECENTS_KEY, []) : [];
let libCollapsed = readStorageJson(LIB_COLLAPSED_KEY, {});
if (!libCollapsed || typeof libCollapsed !== "object") libCollapsed = {};

function normalizeSearch(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("fr");
}

function getModuleCatalogKey(spec) {
  if (!spec) return "";
  return [
    spec.type || "",
    spec.label || "",
    spec.value !== undefined ? spec.value : "",
    spec.maxR !== undefined ? spec.maxR : "",
    spec.color || ""
  ].join("|");
}

function findCatalogSpecByKey(key) {
  for (let g = 0; g < MODULE_GROUPS.length; g++) {
    const items = MODULE_GROUPS[g].items;
    for (let i = 0; i < items.length; i++) {
      if (getModuleCatalogKey(items[i]) === key) return items[i];
    }
  }
  return null;
}

function recordRecentModule(spec) {
  const key = getModuleCatalogKey(spec);
  if (!key || !findCatalogSpecByKey(key)) return;
  libRecentKeys = [key, ...libRecentKeys.filter(k => k !== key)].slice(0, LIB_RECENTS_MAX);
  writeStorageJson(LIB_RECENTS_KEY, libRecentKeys);
  renderLibrary();
}

function toggleFavoriteModule(key) {
  if (!key) return;
  if (libFavKeys.includes(key)) {
    libFavKeys = libFavKeys.filter(k => k !== key);
  } else {
    libFavKeys = [key, ...libFavKeys];
  }
  writeStorageJson(LIB_FAVS_KEY, libFavKeys);
  renderLibrary();
}

function applyUiMode(mode, persist = true) {
  const next = mode === "advanced" ? "advanced" : "beginner";
  state.uiMode = next;
  if (document.body) document.body.dataset.uiMode = next;
  if (persist) {
    try { localStorage.setItem(UI_MODE_KEY, next); } catch (_) {}
    if (window.STESfx) window.STESfx.play("click");
  }
  for (let i = 0; i < uiModeBtns.length; i++) {
    const active = uiModeBtns[i].dataset.uiMode === next;
    uiModeBtns[i].classList.toggle("active", active);
    uiModeBtns[i].setAttribute("aria-pressed", String(active));
  }
  if (libModeToggleBtn) {
    const isAdv = next === "advanced";
    libModeToggleBtn.textContent = isAdv ? "Avancé" : "Débutant";
    libModeToggleBtn.classList.toggle("active", isAdv);
    libModeToggleBtn.setAttribute("aria-pressed", String(isAdv));
  }
  syncPsuActiveVisibility();
  renderLibrary();
}

function syncPsuActiveVisibility() {
  const isAc = state.psu.wave !== "dc";
  if (psuFreqRow) {
    psuFreqRow.style.display = isAc ? "flex" : "none";
    psuFreqRow.classList.toggle("keep-when-active", isAc);
  }
  const limRow = document.getElementById("psuLimitRow");
  if (limRow) limRow.classList.toggle("keep-when-active", !!state.psu.limiting);
}

for (let i = 0; i < uiModeBtns.length; i++) {
  uiModeBtns[i].addEventListener("click", (e) => {
    applyUiMode(e.currentTarget.dataset.uiMode, true);
  });
}

if (libModeToggleBtn) {
  libModeToggleBtn.addEventListener("click", () => {
    applyUiMode(state.uiMode === "advanced" ? "beginner" : "advanced", true);
  });
}

function buildLibItemEl(item, groupTitle, key) {
  const idx = libSpecs.length;
  libSpecs.push(item);

  const isFav = libFavKeys.includes(key);
  const isAdv = !item.beginner;

  const el = document.createElement("div");
  el.className = "lib-item" + (isAdv ? " is-advanced-item" : "");
  el.dataset.libIdx = String(idx);
  el.dataset.modKey = key;
  el.dataset.search = normalizeSearch(item.label + " " + item.sub + " " + groupTitle);
  el.setAttribute("role", "button");
  el.setAttribute("tabindex", "0");
  el.setAttribute("aria-pressed", "false");
  el.setAttribute("aria-label", `${item.label}, ${item.sub}`);

  el.innerHTML =
    `<button type="button" class="lib-fav-btn${isFav ? " is-fav" : ""}" data-fav-key="${key.replace(/"/g, "&quot;")}" aria-pressed="${String(isFav)}" aria-label="${isFav ? "Retirer des favoris" : "Ajouter aux favoris"} : ${item.label}" title="${isFav ? "Retirer des favoris" : "Ajouter aux favoris"}">${isFav ? "★" : "☆"}</button>` +
    `<div class="lib-symbol-box">${getSymbolSvg(item, true)}</div>` +
    `<div class="lib-item-label">${item.label}</div>` +
    `<div class="lib-item-sub">${item.sub}</div>` +
    (isAdv && state.uiMode === "beginner" ? `<span class="lib-adv-tag">Avancé</span>` : "");

  return el;
}

function buildCollapsibleGroup(groupId, titleText, items, extraOpts = {}) {
  const wrap = document.createElement("div");
  const isCollapsed = !!libCollapsed[groupId];
  wrap.className = "lib-group" + (isCollapsed ? " is-collapsed" : "") + (extraOpts.special ? " lib-special-group" : "");
  wrap.dataset.groupId = groupId;

  const visibleCount = state.uiMode === "beginner"
    ? items.filter(it => !!it.beginner).length
    : items.length;

  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "lib-group-toggle";
  toggle.dataset.toggleGroup = groupId;
  toggle.setAttribute("aria-expanded", String(!isCollapsed));
  toggle.innerHTML =
    `<span class="lib-group-label">${isCollapsed ? "▸" : "▾"} ${titleText}</span>` +
    `<span class="lib-group-meta">${visibleCount}</span>`;
  wrap.appendChild(toggle);

  const grid = document.createElement("div");
  grid.className = "lib-grid";

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const key = getModuleCatalogKey(item);
    const el = buildLibItemEl(item, titleText, key);
    grid.appendChild(el);
    libItemEls.push(el);
  }
  wrap.appendChild(grid);

  if (extraOpts.hasCustomResistor) {
    const customBox = document.createElement("div");
    customBox.className = "custom-res-box adv-only";
    customBox.innerHTML =
      `<input type="number" id="customRInput" min="1" max="10000000" value="${state.customR}" title="Valeur en Ohms" aria-label="Résistance personnalisée en Ohms" />` +
      `<span style="font-size:12px;color:#55565E">Ω</span>` +
      `<button id="addCustomRBtn" class="mini-btn active" type="button" style="white-space:nowrap">Poser</button>`;
    wrap.appendChild(customBox);
  }

  return wrap;
}

/* Library Rendering & Delegated Interaction */
function renderLibrary() {
  libraryContainer.innerHTML = "";
  libSpecs.length = 0;
  libItemEls.length = 0;
  libGroupEls = [];

  const frag = document.createDocumentFragment();

  const favItems = libFavKeys.map(findCatalogSpecByKey).filter(Boolean);
  if (favItems.length > 0) {
    const favGroup = buildCollapsibleGroup("grp_favs", "★ Favoris", favItems, { special: true });
    libGroupEls.push(favGroup);
    frag.appendChild(favGroup);
  }

  const recentItems = libRecentKeys.map(findCatalogSpecByKey).filter(Boolean);
  if (recentItems.length > 0) {
    const recGroup = buildCollapsibleGroup("grp_recents", "◷ Récents", recentItems, { special: true });
    libGroupEls.push(recGroup);
    frag.appendChild(recGroup);
  }

  for (let g = 0; g < MODULE_GROUPS.length; g++) {
    const group = MODULE_GROUPS[g];
    const wrap = buildCollapsibleGroup("grp_" + g, group.title, group.items, { hasCustomResistor: !!group.hasCustomResistor });
    libGroupEls.push(wrap);
    frag.appendChild(wrap);
  }

  libraryContainer.appendChild(frag);
  applyLibrarySearchFilter();
}

function applyLibrarySearchFilter() {
  const q = librarySearchInput ? normalizeSearch(librarySearchInput.value.trim()) : "";
  for (let i = 0; i < libItemEls.length; i++) {
    const el = libItemEls[i];
    const matched = q !== "" && el.dataset.search.includes(q);
    el.classList.toggle("search-match", matched);
    el.hidden = q !== "" && !matched;
  }
  for (let g = 0; g < libGroupEls.length; g++) {
    const grp = libGroupEls[g];
    const items = grp.querySelectorAll(".lib-item");
    let visibleAny = false;
    for (let k = 0; k < items.length; k++) {
      const it = items[k];
      const hiddenByMode = state.uiMode === "beginner" && it.classList.contains("is-advanced-item") && !it.classList.contains("search-match");
      if (!it.hidden && !hiddenByMode) { visibleAny = true; break; }
    }
    grp.hidden = !visibleAny;
    if (q !== "" && visibleAny) {
      grp.classList.remove("is-collapsed");
      const tog = grp.querySelector(".lib-group-toggle");
      if (tog) {
        tog.setAttribute("aria-expanded", "true");
        const lbl = tog.querySelector(".lib-group-label");
        if (lbl) lbl.textContent = lbl.textContent.replace(/^▸/, "▾");
      }
    } else if (q === "") {
      const gid = grp.dataset.groupId;
      const collapsed = !!libCollapsed[gid];
      grp.classList.toggle("is-collapsed", collapsed);
      const tog = grp.querySelector(".lib-group-toggle");
      if (tog) {
        tog.setAttribute("aria-expanded", String(!collapsed));
        const lbl = tog.querySelector(".lib-group-label");
        if (lbl) lbl.textContent = lbl.textContent.replace(/^[▸▾]/, collapsed ? "▸" : "▾");
      }
    }
  }
}

function renderQuickModules() {
  if (!quickModulesGrid) return;
  quickModulesGrid.innerHTML = "";
  quickModBtns.length = 0;
  const frag = document.createDocumentFragment();
  for (let i = 0; i < QUICK_MODULES.length; i++) {
    const qm = QUICK_MODULES[i];
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "quick-mod-btn";
    btn.dataset.qIdx = String(i);
    btn.innerHTML = `${getSymbolSvg(qm.spec, true)}<span>${qm.short}</span>`;
    quickModBtns.push(btn);
    frag.appendChild(btn);
  }
  quickModulesGrid.appendChild(frag);
}

if (quickModulesGrid) {
  quickModulesGrid.addEventListener("click", (e) => {
    const btn = e.target.closest(".quick-mod-btn");
    if (!btn) return;
    const qm = QUICK_MODULES[parseInt(btn.dataset.qIdx, 10)];
    if (!qm) return;
    armSpecForPlacement({ ...qm.spec }, btn);
  });
}

if (allModulesBtn) {
  allModulesBtn.addEventListener("click", () => setMobileTab("components"));
}

libraryContainer.addEventListener("click", (e) => {
  const favBtn = e.target.closest(".lib-fav-btn");
  if (favBtn) {
    e.stopPropagation();
    toggleFavoriteModule(favBtn.dataset.favKey);
    return;
  }
  const toggleBtn = e.target.closest(".lib-group-toggle");
  if (toggleBtn) {
    const gid = toggleBtn.dataset.toggleGroup;
    libCollapsed[gid] = !libCollapsed[gid];
    writeStorageJson(LIB_COLLAPSED_KEY, libCollapsed);
    applyLibrarySearchFilter();
    return;
  }
  const customBtn = e.target.closest("#addCustomRBtn");
  if (customBtn) {
    const customInput = document.getElementById("customRInput");
    const val = Math.max(1, parseFloat(customInput?.value) || state.customR || 1000);
    state.customR = val;
    armSpecForPlacement({ type: "resistor", label: formatResistance(val), sub: "0,5 W (Perso)", value: val, power: 0.5 }, customBtn);
    if (window.__STE_IS_MOBILE) setMobileTab("board");
    return;
  }
  const itemEl = e.target.closest(".lib-item");
  if (!itemEl) return;
  const spec = libSpecs[parseInt(itemEl.dataset.libIdx, 10)];
  if (!spec) return;
  armSpecForPlacement({ ...spec }, itemEl);
  if (window.__STE_IS_MOBILE && state.armedSpec) setMobileTab("board");
});

libraryContainer.addEventListener("keydown", (e) => {
  if (e.key !== "Enter" && e.key !== " ") return;
  if (e.target.closest(".lib-fav-btn") || e.target.closest(".lib-group-toggle") || e.target.closest("button") || e.target.closest("input")) return;
  const itemEl = e.target.closest(".lib-item");
  if (!itemEl) return;
  e.preventDefault();
  const spec = libSpecs[parseInt(itemEl.dataset.libIdx, 10)];
  if (!spec) return;
  armSpecForPlacement({ ...spec }, itemEl);
  if (window.__STE_IS_MOBILE && state.armedSpec) setMobileTab("board");
});

libraryContainer.addEventListener("input", (e) => {
  if (e.target.id === "customRInput") {
    state.customR = Math.max(1, parseFloat(e.target.value) || 1000);
  }
});

libraryContainer.addEventListener("pointerdown", (e) => {
  if (e.pointerType !== "mouse" || e.button !== 0) return;
  if (e.target.closest(".lib-fav-btn") || e.target.closest(".lib-group-toggle")) return;
  const itemEl = e.target.closest(".lib-item");
  if (!itemEl) return;
  const spec = libSpecs[parseInt(itemEl.dataset.libIdx, 10)];
  if (spec) startLibraryDrag(e, { ...spec });
});

if (librarySearchInput) {
  librarySearchInput.addEventListener("input", applyLibrarySearchFilter);
}

function clearArmedLibHighlight() {
  if (armedLibEl) {
    armedLibEl.classList.remove("armed");
    armedLibEl.setAttribute("aria-pressed", "false");
    armedLibEl = null;
  }
  for (let i = 0; i < quickModBtns.length; i++) {
    quickModBtns[i].classList.remove("armed");
    quickModBtns[i].setAttribute("aria-pressed", "false");
  }
}

function armSpecForPlacement(spec, el) {
  state.activeCableColor = null;
  state.pendingCableStart = null;
  state.highlightedCableId = null;
  updateCableButtons();
  clearCableStartHighlight();
  renderCables();

  const wasSame = state.armedSpec && state.armedSpec.label === spec.label && state.armedSpec.type === spec.type;
  clearArmedLibHighlight();
  if (wasSame) {
    state.armedSpec = null;
    renderAvailableSlots();
    return;
  }
  state.armedSpec = spec;
  if (el && (el.classList.contains("lib-item") || el.classList.contains("quick-mod-btn"))) {
    el.classList.add("armed");
    el.setAttribute("aria-pressed", "true");
    armedLibEl = el;
  }
  renderAvailableSlots();
  if (window.STESfx) window.STESfx.play("pick");
  showToast(`« ${spec.label} » prêt : touchez une case verte.`);
}

/* Board & Bridge Topology */
function getBlockSocketsLayout(face) {
  if (face === "squares") {
    const pos = [16, 50, 84];
    const sockets = [];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) sockets.push({ r, c, x: pos[c], y: pos[r] });
    return sockets;
  }
  return [
    { r: 0, c: 1, x: 50, y: 16 },
    { r: 1, c: 0, x: 16, y: 50 },
    { r: 1, c: 1, x: 50, y: 50 },
    { r: 1, c: 2, x: 84, y: 50 },
    { r: 2, c: 1, x: 50, y: 84 }
  ];
}

function buildValidBridges() {
  const bridges = [];
  for (let br = 0; br < 4; br++) {
    for (let bc = 0; bc < 6; bc++) {
      const b1 = br * 6 + bc;
      if (bc < 5) {
        const b2 = br * 6 + (bc + 1);
        const rows = state.face === "squares" ? [0, 1, 2] : [1];
        for (let i = 0; i < rows.length; i++) {
          const r = rows[i];
          bridges.push({ sockA: `S:${b1}:${r}:2`, sockB: `S:${b2}:${r}:0`, rot: 0, dir: "H" });
        }
      }
      if (br < 3) {
        const b2 = (br + 1) * 6 + bc;
        const cols = state.face === "squares" ? [0, 1, 2] : [1];
        for (let i = 0; i < cols.length; i++) {
          const c = cols[i];
          bridges.push({ sockA: `S:${b1}:2:${c}`, sockB: `S:${b2}:0:${c}`, rot: 90, dir: "V" });
        }
      }
    }
  }
  state.validBridges = bridges;
}

function isFootprintFree(sockList, ignoreModId = null) {
  const want = new Set(sockList);
  for (let i = 0; i < state.modules.length; i++) {
    const m = state.modules[i];
    if (m.id === ignoreModId) continue;
    const used = getModPinSockets(m);
    for (let j = 0; j < used.length; j++) {
      if (want.has(used[j])) return false;
    }
  }
  return true;
}

function isSlotOccupied(sockA, sockB, ignoreModId = null) {
  for (let i = 0; i < state.modules.length; i++) {
    const m = state.modules[i];
    if (m.id === ignoreModId) continue;
    if (isMultiPinSpec(m.spec)) {
      const used = getModPinSockets(m);
      if (used.includes(sockA) || used.includes(sockB)) return true;
      continue;
    }
    if ((m.sockA === sockA && m.sockB === sockB) || (m.sockA === sockB && m.sockB === sockA)) return true;
  }
  return false;
}

function computePinBounds(pinsObj) {
  const socks = Object.values(pinsObj);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < socks.length; i++) {
    const pt = state.socketCoords[socks[i]];
    if (!pt) return null;
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
  }
  return { minX, maxX, minY, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, w: maxX - minX, h: maxY - minY };
}

function renderAvailableSlots() {
  slotsLayer.innerHTML = "";
  if (!state.armedSpec) return;

  const frag = document.createDocumentFragment();
  if (isMultiPinSpec(state.armedSpec)) {
    const slots = buildFootprintSlots(state.armedSpec, 0);
    for (let i = 0; i < slots.length; i++) {
      const sl = slots[i];
      const sockList = Object.values(sl.pins);
      if (!isFootprintFree(sockList)) continue;
      const b = computePinBounds(sl.pins);
      if (!b) continue;
      const w = Math.max(46, b.w + 18);
      const h = Math.max(46, b.h + 18);
      const slotEl = document.createElement("div");
      slotEl.className = "bridge-slot-target footprint-slot-target";
      slotEl.dataset.sockA = sl.sockA;
      slotEl.dataset.sockB = sl.sockB;
      slotEl.dataset.rot = String(sl.rot);
      slotEl.dataset.anchorBr = String(sl.anchorBr);
      slotEl.dataset.anchorBc = String(sl.anchorBc);
      slotEl.dataset.pins = JSON.stringify(sl.pins);
      slotEl.style.width = w + "px";
      slotEl.style.height = h + "px";
      slotEl.style.left = (b.cx - w / 2) + "px";
      slotEl.style.top = (b.cy - h / 2) + "px";
      slotEl.title = `${state.armedSpec.label} (${state.armedSpec.pinOrder.join(" / ")})`;
      frag.appendChild(slotEl);
    }
    slotsLayer.appendChild(frag);
    return;
  }

  for (let i = 0; i < state.validBridges.length; i++) {
    const br = state.validBridges[i];
    if (isSlotOccupied(br.sockA, br.sockB)) continue;
    const a = state.socketCoords[br.sockA], b = state.socketCoords[br.sockB];
    if (!a || !b) continue;

    const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    const minor = state.face === "cross" ? 36 : (window.__STE_IS_MOBILE ? 18 : 24);
    const w = br.dir === "H" ? Math.max(36, dist + 10) : minor;
    const h = br.dir === "V" ? Math.max(36, dist + 10) : minor;

    const slotEl = document.createElement("div");
    slotEl.className = "bridge-slot-target";
    slotEl.dataset.sockA = br.sockA;
    slotEl.dataset.sockB = br.sockB;
    slotEl.dataset.rot = String(br.rot);
    slotEl.style.width = w + "px";
    slotEl.style.height = h + "px";
    slotEl.style.left = (cx - w / 2) + "px";
    slotEl.style.top = (cy - h / 2) + "px";
    frag.appendChild(slotEl);
  }
  slotsLayer.appendChild(frag);
}

slotsLayer.addEventListener("click", (e) => {
  const slotEl = e.target.closest(".bridge-slot-target");
  if (!slotEl || !state.armedSpec) return;
  e.stopPropagation();
  const extra = slotEl.dataset.pins
    ? {
        pins: JSON.parse(slotEl.dataset.pins),
        anchorBr: parseInt(slotEl.dataset.anchorBr, 10) || 0,
        anchorBc: parseInt(slotEl.dataset.anchorBc, 10) || 0
      }
    : null;
  placeModuleAtSlot(state.armedSpec, slotEl.dataset.sockA, slotEl.dataset.sockB, parseInt(slotEl.dataset.rot, 10) || 0, extra);
  state.armedSpec = null;
  clearArmedLibHighlight();
  renderAvailableSlots();
});

function placeModuleAtSlot(spec, sockA, sockB, rot, extra = null) {
  if (extra && extra.pins) {
    if (!isFootprintFree(Object.values(extra.pins))) {
      if (window.STESfx) window.STESfx.play("reject");
      showToast("Emplacement déjà occupé.");
      return;
    }
  } else if (isSlotOccupied(sockA, sockB)) {
    if (window.STESfx) window.STESfx.play("reject");
    showToast("Emplacement déjà occupé.");
    return;
  }
  const newMod = {
    id: "M" + state.nextId++,
    spec: { ...spec },
    sockA,
    sockB,
    rot,
    closed: spec.closed !== undefined ? spec.closed : true,
    ratio: spec.ratio !== undefined ? spec.ratio : 0.5,
    light: spec.light !== undefined ? spec.light : 0.5,
    temp: spec.temp !== undefined ? spec.temp : 25,
    blown: false,
    iL: 0,
    vCap: 0,
    lastI: 0,
    lastV: 0,
    lastP: 0,
    overloaded: false,
    _lastLit: false
  };
  if (extra && extra.pins) {
    newMod.pins = { ...extra.pins };
    newMod.anchorBr = extra.anchorBr;
    newMod.anchorBc = extra.anchorBc;
  }
  state.modules.push(newMod);
  state.selectedModuleId = newMod.id;
  recordRecentModule(spec);
  markTopologyDirty();
  renderPlacedModules();
  renderCables();
  renderInspector();
  if (window.STESfx) window.STESfx.play("place");
  commitHistory(`poser ${spec.label}`);
}

function clearEquipotentialHighlight() {
  for (let i = 0; i < activeEquipotentialEls.length; i++) {
    activeEquipotentialEls[i].classList.remove("equipotential");
  }
  activeEquipotentialEls.length = 0;
}

function highlightEquipotentialBlock(blockIdx, clientX, clientY) {
  clearEquipotentialHighlight();
  if (blockIdx === null || !state.topoCache) {
    nodeTooltip.style.display = "none";
    return;
  }
  const { wireFind } = state.topoCache;
  const targetRoot = wireFind("B:" + blockIdx);
  for (let b = 0; b < 24; b++) {
    if (wireFind("B:" + b) === targetRoot) {
      const socks = blockSocketCache[b];
      for (let s = 0; s < socks.length; s++) {
        socks[s].classList.add("equipotential");
        activeEquipotentialEls.push(socks[s]);
      }
    }
  }
  const v = state.nodeVoltagesByRoot[targetRoot];
  nodeTooltip.textContent = `Équipotentielle · V = ${fmtFr((v !== undefined ? v : 0).toFixed(2))} V`;
  nodeTooltip.style.left = Math.min(window.innerWidth - 190, clientX + 10) + "px";
  nodeTooltip.style.top = Math.max(8, clientY - 30) + "px";
  nodeTooltip.style.display = "block";
}

boardGrid.addEventListener("pointerover", (e) => {
  if (e.pointerType === "touch") return;
  const sock = e.target.closest(".socket");
  if (sock && !dragState && sock.dataset.block !== undefined) {
    highlightEquipotentialBlock(parseInt(sock.dataset.block, 10), e.clientX, e.clientY);
  }
});

boardGrid.addEventListener("pointerout", (e) => {
  if (e.target.closest(".socket")) highlightEquipotentialBlock(null);
});

boardGrid.addEventListener("click", (e) => {
  const sock = e.target.closest(".socket");
  if (!sock) {
    if (state.highlightedCableId) {
      state.highlightedCableId = null;
      applyCableHoverClasses();
    }
    return;
  }
  e.stopPropagation();
  const blockIdx = parseInt(sock.dataset.block, 10);
  if (state.activeCableColor) {
    handleCableEndpointClick(sock.dataset.socketId);
  } else {
    highlightEquipotentialBlock(blockIdx, e.clientX, e.clientY);
  }
});

function renderBoard() {
  boardGrid.innerHTML = "";
  socketElMap.clear();
  for (let b = 0; b < 24; b++) blockSocketCache[b].length = 0;

  const layout = getBlockSocketsLayout(state.face);
  const linesSvg = state.face === "squares"
    ? `<line x1="16%" y1="16%" x2="84%" y2="16%" stroke="#5B5D63" stroke-width="1.6"/>` +
      `<line x1="16%" y1="50%" x2="84%" y2="50%" stroke="#5B5D63" stroke-width="1.6"/>` +
      `<line x1="16%" y1="84%" x2="84%" y2="84%" stroke="#5B5D63" stroke-width="1.6"/>` +
      `<line x1="16%" y1="16%" x2="16%" y2="84%" stroke="#5B5D63" stroke-width="1.6"/>` +
      `<line x1="50%" y1="16%" x2="50%" y2="84%" stroke="#5B5D63" stroke-width="1.6"/>` +
      `<line x1="84%" y1="16%" x2="84%" y2="84%" stroke="#5B5D63" stroke-width="1.6"/>`
    : `<line x1="16%" y1="50%" x2="84%" y2="50%" stroke="#5B5D63" stroke-width="1.6"/>` +
      `<line x1="50%" y1="16%" x2="50%" y2="84%" stroke="#5B5D63" stroke-width="1.6"/>`;

  const frag = document.createDocumentFragment();
  for (let blockIdx = 0; blockIdx < 24; blockIdx++) {
    const blockEl = document.createElement("div");
    blockEl.className = "node-block";
    blockEl.dataset.block = String(blockIdx);
    blockEl.innerHTML = `<svg class="node-svg" aria-hidden="true">${linesSvg}</svg>`;

    for (let i = 0; i < layout.length; i++) {
      const s = layout[i];
      const sockId = `S:${blockIdx}:${s.r}:${s.c}`;
      const sockEl = document.createElement("div");
      sockEl.className = "socket";
      sockEl.style.left = s.x + "%";
      sockEl.style.top = s.y + "%";
      sockEl.dataset.socketId = sockId;
      sockEl.dataset.block = String(blockIdx);
      blockEl.appendChild(sockEl);
      socketElMap.set(sockId, sockEl);
      blockSocketCache[blockIdx].push(sockEl);
    }

    blockEls[blockIdx] = blockEl;
    frag.appendChild(blockEl);
  }
  boardGrid.appendChild(frag);

  const isSq = state.face === "squares";
  faceLabelEl.textContent = isSq ? "Face A, 24 carrés" : "Face B, 24 croix";
  if (mobHeaderFlipBtn) mobHeaderFlipBtn.textContent = isSq ? "Face A" : "Face B";
  topologyBadgeEl.textContent = isSq ? "FACE A · 24 CARRÉS" : "FACE B · 24 CROIX";

  buildValidBridges();
  scheduleGeometrySync(true);
}

/* Single-Pass Batched Geometry Sync */
let _geoSyncRaf = 0;
let _geoSyncFull = false;

function scheduleGeometrySync(fullRedraw = false) {
  if (fullRedraw) _geoSyncFull = true;
  if (_geoSyncRaf) return;
  _geoSyncRaf = requestAnimationFrame(() => {
    _geoSyncRaf = 0;
    const doFull = _geoSyncFull;
    _geoSyncFull = false;
    updateGeometryCache();
    if (doFull) {
      renderPlacedModules();
      renderAvailableSlots();
    }
    renderCables();
  });
}

function updateGeometryCache() {
  const surfRect = boardSurface.getBoundingClientRect();
  if (surfRect.width === 0 || surfRect.height === 0) return;

  const wsRect = wsEl.getBoundingClientRect();
  const chassisRect = leyboldChassis.getBoundingClientRect();

  state.wsSurfaceOffset = {
    x: surfRect.left - wsRect.left,
    y: surfRect.top - wsRect.top
  };
  state.wsBoardRight = chassisRect.right - wsRect.left;

  const rowRects = [
    blockEls[0].getBoundingClientRect(),
    blockEls[6].getBoundingClientRect(),
    blockEls[12].getBoundingClientRect(),
    blockEls[18].getBoundingClientRect()
  ];
  const colRects = [
    blockEls[0].getBoundingClientRect(),
    blockEls[1].getBoundingClientRect(),
    blockEls[2].getBoundingClientRect(),
    blockEls[3].getBoundingClientRect(),
    blockEls[4].getBoundingClientRect(),
    blockEls[5].getBoundingClientRect()
  ];

  const gY = [rowRects[0].top - surfRect.top - 5];
  for (let r = 0; r < 3; r++) gY.push((rowRects[r].bottom + rowRects[r + 1].top) / 2 - surfRect.top);
  gY.push(rowRects[3].bottom - surfRect.top + 5);
  state.guttersY = gY;

  const gX = [colRects[0].left - surfRect.left - 5];
  for (let c = 0; c < 5; c++) gX.push((colRects[c].right + colRects[c + 1].left) / 2 - surfRect.left);
  gX.push(colRects[5].right - surfRect.left + 5);
  state.guttersX = gX;

  const nextCoords = {};
  const nextWsCoords = {};
  const offX = state.wsSurfaceOffset.x;
  const offY = state.wsSurfaceOffset.y;

  socketElMap.forEach((el, sockId) => {
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2 - surfRect.left;
    const y = r.top + r.height / 2 - surfRect.top;
    const parts = sockId.split(":");
    const block = parseInt(parts[1], 10);
    const sr = parseInt(parts[2], 10);
    const sc = parseInt(parts[3], 10);
    nextCoords[sockId] = {
      x, y, block,
      row: Math.floor(block / 6),
      col: block % 6,
      sr, sc, el
    };
    nextWsCoords[sockId] = { x: x + offX, y: y + offY };
  });
  state.socketCoords = nextCoords;
  state.wsSocketCoords = nextWsCoords;

  const nextInst = {};
  let minInstX = Infinity;
  for (const key in instJackMap) {
    const el = instJackMap[key];
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      const x = r.left + r.width / 2 - wsRect.left;
      const y = r.top + r.height / 2 - wsRect.top;
      nextInst["J:" + key] = { x, y };
      if (x < minInstX) minInstX = x;
    }
  }
  state.wsInstCoords = nextInst;
  state.wsInstLeft = isFinite(minInstX) ? minInstX : state.wsBoardRight + 40;
}

/* Drag & Drop */
let dragState = null;

function findBestBridgeSlot(clientX, clientY, ignoreModId = null, spec = null, rot = 0, cachedSurfRect = null) {
  const surfRect = cachedSurfRect || boardSurface.getBoundingClientRect();
  if (clientX < surfRect.left - 24 || clientX > surfRect.right + 24 || clientY < surfRect.top - 24 || clientY > surfRect.bottom + 24) return null;
  const px = clientX - surfRect.left;
  const py = clientY - surfRect.top;
  if (spec && isMultiPinSpec(spec)) {
    const slots = buildFootprintSlots(spec, rot);
    let best = null, bestDist = 72;
    for (let i = 0; i < slots.length; i++) {
      const sl = slots[i];
      if (!isFootprintFree(Object.values(sl.pins), ignoreModId)) continue;
      const b = computePinBounds(sl.pins);
      if (!b) continue;
      const d = Math.hypot(px - b.cx, py - b.cy);
      if (d < bestDist) { bestDist = d; best = sl; }
    }
    return best;
  }
  let best = null, bestDist = 42;
  for (let i = 0; i < state.validBridges.length; i++) {
    const br = state.validBridges[i];
    if (isSlotOccupied(br.sockA, br.sockB, ignoreModId)) continue;
    const a = state.socketCoords[br.sockA], b = state.socketCoords[br.sockB];
    if (!a || !b) continue;
    const d = Math.hypot(px - (a.x + b.x) / 2, py - (a.y + b.y) / 2);
    if (d < bestDist) { bestDist = d; best = br; }
  }
  return best;
}

function createGhostElement(spec, rot) {
  const ghost = document.createElement("div");
  ghost.className = "drag-ghost";
  ghost.style.width = "68px";
  ghost.style.height = "40px";
  ghost.innerHTML = buildModuleVisualHtml(spec, rot, true, 0, false, false);
  document.body.appendChild(ghost);
  return ghost;
}

function getSnapKey(snap) {
  if (!snap) return "";
  const list = snap.pins ? Object.values(snap.pins) : [snap.sockA, snap.sockB];
  return list.slice().sort().join("|");
}

function startLibraryDrag(e, spec) {
  e.preventDefault();
  updateGeometryCache();
  const surfRect = boardSurface.getBoundingClientRect();
  const ghost = createGhostElement(spec, 0);
  ghost.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0) translate(-50%, -50%)`;
  dragState = { mode: "new", spec, rot: 0, ghost, snap: null, lastSnapKey: "", surfRect, startX: e.clientX, startY: e.clientY, moved: false };
}

function startExistingModuleDrag(e, mod) {
  e.preventDefault();
  e.stopPropagation();
  updateGeometryCache();
  const surfRect = boardSurface.getBoundingClientRect();
  highlightEquipotentialBlock(null);
  const ghost = createGhostElement(mod.spec, mod.rot);
  ghost.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0) translate(-50%, -50%) rotate(${mod.rot}deg)`;
  dragState = { mode: "move", mod, rot: mod.rot, ghost, snap: null, lastSnapKey: getSnapKey(mod), surfRect, startX: e.clientX, startY: e.clientY, moved: false };
}

function clearSnapHighlights() {
  for (let i = 0; i < activeSnapEls.length; i++) {
    activeSnapEls[i].classList.remove("snap-valid");
  }
  activeSnapEls.length = 0;
}

let _dragMoveRaf = 0;
let _lastDragPt = null;

window.addEventListener("pointermove", (e) => {
  if (!dragState) return;
  _lastDragPt = { x: e.clientX, y: e.clientY };
  if (_dragMoveRaf) return;
  _dragMoveRaf = requestAnimationFrame(() => {
    _dragMoveRaf = 0;
    if (!dragState || !_lastDragPt) return;
    const { x, y } = _lastDragPt;
    if (!dragState.moved && Math.hypot(x - dragState.startX, y - dragState.startY) > 6) {
      dragState.moved = true;
      if (window.STESfx) window.STESfx.play("pick");
    }
    clearSnapHighlights();
    const dragSpec = dragState.mode === "move" ? dragState.mod.spec : dragState.spec;
    const snap = findBestBridgeSlot(x, y, dragState.mode === "move" ? dragState.mod.id : null, dragSpec, dragState.rot, dragState.surfRect);
    dragState.snap = snap;
    const snapKey = getSnapKey(snap);
    if (dragState.moved && snapKey && snapKey !== dragState.lastSnapKey) {
      if (window.STESfx) window.STESfx.play("snap");
    }
    dragState.lastSnapKey = snapKey;
    const rotDeg = snap ? snap.rot : dragState.rot;
    dragState.ghost.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) rotate(${isMultiPinSpec(dragSpec) ? 0 : rotDeg}deg)`;
    if (snap) {
      const sockList = snap.pins ? Object.values(snap.pins) : [snap.sockA, snap.sockB];
      for (let i = 0; i < sockList.length; i++) {
        const elS = state.socketCoords[sockList[i]]?.el;
        if (elS) { elS.classList.add("snap-valid"); activeSnapEls.push(elS); }
      }
    }
  });
}, { passive: true });

function cancelActiveDrag() {
  if (_dragMoveRaf) { cancelAnimationFrame(_dragMoveRaf); _dragMoveRaf = 0; }
  if (!dragState) return;
  clearSnapHighlights();
  dragState.ghost.remove();
  dragState = null;
}

window.addEventListener("pointercancel", cancelActiveDrag);

window.addEventListener("pointerup", () => {
  if (_dragMoveRaf) { cancelAnimationFrame(_dragMoveRaf); _dragMoveRaf = 0; }
  if (!dragState) return;
  clearSnapHighlights();
  dragState.ghost.remove();
  if (dragState.mode === "new" && dragState.moved && dragState.snap) {
    state.armedSpec = null;
    clearArmedLibHighlight();
    const extra = dragState.snap.pins
      ? { pins: dragState.snap.pins, anchorBr: dragState.snap.anchorBr, anchorBc: dragState.snap.anchorBc }
      : null;
    placeModuleAtSlot(dragState.spec, dragState.snap.sockA, dragState.snap.sockB, dragState.snap.rot, extra);
    renderAvailableSlots();
  } else if (dragState.mode === "new" && dragState.moved && !dragState.snap && _lastDragPt && boardSurface) {
    const r = dragState.surfRect || boardSurface.getBoundingClientRect();
    if (_lastDragPt.x >= r.left && _lastDragPt.x <= r.right && _lastDragPt.y >= r.top && _lastDragPt.y <= r.bottom) {
      if (window.STESfx) window.STESfx.play("reject");
    }
  } else if (dragState.mode === "move") {
    if (!dragState.moved) {
      state.selectedModuleId = dragState.mod.id;
      renderPlacedModules();
      renderInspector();
    } else if (dragState.snap) {
      const changed = dragState.snap.pins
        ? (JSON.stringify(dragState.mod.pins) !== JSON.stringify(dragState.snap.pins))
        : (dragState.mod.sockA !== dragState.snap.sockA || dragState.mod.sockB !== dragState.snap.sockB);
      dragState.mod.sockA = dragState.snap.sockA;
      dragState.mod.sockB = dragState.snap.sockB;
      dragState.mod.rot = dragState.snap.rot;
      if (dragState.snap.pins) {
        dragState.mod.pins = { ...dragState.snap.pins };
        dragState.mod.anchorBr = dragState.snap.anchorBr;
        dragState.mod.anchorBc = dragState.snap.anchorBc;
      }
      markTopologyDirty();
      renderPlacedModules();
      renderCables();
      renderInspector();
      if (changed) {
        if (window.STESfx) window.STESfx.play("place");
        commitHistory(`déplacer ${dragState.mod.spec.label}`);
      }
    } else {
      removeModule(dragState.mod.id);
      showToast("Module retiré de la platine.");
    }
  }
  dragState = null;
});

function rotateModule(mod) {
  if (isMultiPinSpec(mod.spec)) {
    const br = Number.isFinite(mod.anchorBr) ? mod.anchorBr : 0;
    const bc = Number.isFinite(mod.anchorBc) ? mod.anchorBc : 0;
    const nextRot = ((mod.rot || 0) + 90) % 360;
    const nextPins = buildFootprintPinsObject(mod.spec, br, bc, nextRot);
    if (!nextPins || !isFootprintFree(Object.values(nextPins), mod.id)) {
      if (window.STESfx) window.STESfx.play("reject");
      showToast("Rotation bloquée : emplacement occupé.");
      return;
    }
    const vals = Object.values(nextPins);
    mod.pins = nextPins;
    mod.sockA = vals[0];
    mod.sockB = vals[1];
    mod.rot = nextRot;
    markTopologyDirty();
    renderPlacedModules();
    renderCables();
    renderInspector();
    if (window.STESfx) window.STESfx.play("rotate");
    commitHistory(`pivoter ${mod.spec.label}`);
    return;
  }
  const a = state.socketCoords[mod.sockA], b = state.socketCoords[mod.sockB];
  if (!a || !b) return;
  const isVert = Math.abs(b.y - a.y) > Math.abs(b.x - a.x);
  const targetDir = isVert ? "H" : "V";
  const bA = mod.sockA.split(":")[1], bB = mod.sockB.split(":")[1];
  const perp = state.validBridges.find(br => {
    if (br.dir !== targetDir || isSlotOccupied(br.sockA, br.sockB, mod.id)) return false;
    const brA = br.sockA.split(":")[1], brB = br.sockB.split(":")[1];
    return brA === bA || brB === bA || brA === bB || brB === bB;
  });
  if (perp) {
    mod.sockA = perp.sockA;
    mod.sockB = perp.sockB;
    mod.rot = perp.rot;
  } else {
    const tmp = mod.sockA;
    mod.sockA = mod.sockB;
    mod.sockB = tmp;
    mod.rot = (mod.rot + 180) % 360;
    showToast("Polarité inversée (180°).");
  }
  markTopologyDirty();
  renderPlacedModules();
  renderCables();
  renderInspector();
  if (window.STESfx) window.STESfx.play("rotate");
  commitHistory(`pivoter ${mod.spec.label}`);
}

function invertPolarity(mod) {
  if ((mod.spec.type === "spdt" || mod.spec.type === "relay") && mod.pins) {
    const tmp = mod.pins.NO;
    mod.pins.NO = mod.pins.NC;
    mod.pins.NC = tmp;
    if (mod.spec.type === "spdt") mod.sockB = mod.pins.NO;
    markTopologyDirty();
    renderPlacedModules();
    renderCables();
    renderInspector();
    commitHistory("inverser NO/NC");
    return;
  }
  if (mod.spec.type === "bridge" && mod.pins) {
    const tmp = mod.pins["+"];
    mod.pins["+"] = mod.pins["−"];
    mod.pins["−"] = tmp;
    markTopologyDirty();
    renderPlacedModules();
    renderCables();
    renderInspector();
    commitHistory("inverser +/−");
    return;
  }
  if ((mod.spec.type === "npn" || mod.spec.type === "pnp") && mod.pins) {
    const tmp = mod.pins.C;
    mod.pins.C = mod.pins.E;
    mod.pins.E = tmp;
    mod.sockB = mod.pins.C;
    markTopologyDirty();
    renderPlacedModules();
    renderCables();
    renderInspector();
    commitHistory("échanger C/E");
    return;
  }
  if (mod.spec.type === "mosfet" && mod.pins) {
    const tmp = mod.pins.D;
    mod.pins.D = mod.pins.S;
    mod.pins.S = tmp;
    mod.sockB = mod.pins.D;
    markTopologyDirty();
    renderPlacedModules();
    renderCables();
    renderInspector();
    commitHistory("échanger D/S");
    return;
  }
  if (mod.spec.type === "transformer" && mod.pins) {
    const t1 = mod.pins.P1, t2 = mod.pins.P2;
    mod.pins.P1 = mod.pins.S1; mod.pins.P2 = mod.pins.S2;
    mod.pins.S1 = t1; mod.pins.S2 = t2;
    mod.sockA = mod.pins.P1; mod.sockB = mod.pins.P2;
    markTopologyDirty();
    renderPlacedModules();
    renderCables();
    renderInspector();
    commitHistory("inverser P/S");
    return;
  }
  if (mod.spec.type === "opamp" && mod.pins) {
    const tmp = mod.pins["IN+"];
    mod.pins["IN+"] = mod.pins["IN−"];
    mod.pins["IN−"] = tmp;
    mod.sockA = mod.pins["IN+"]; mod.sockB = mod.pins["IN−"];
    markTopologyDirty();
    renderPlacedModules();
    renderCables();
    renderInspector();
    commitHistory("inverser IN+/IN−");
    return;
  }
  if (isMultiPinSpec(mod.spec)) return;
  const tmp = mod.sockA;
  mod.sockA = mod.sockB;
  mod.sockB = tmp;
  mod.rot = (mod.rot + 180) % 360;
  markTopologyDirty();
  renderPlacedModules();
  renderCables();
  renderInspector();
  commitHistory(`inverser ${mod.spec.label}`);
}

function removeModule(id) {
  const target = state.modules.find(m => m.id === id);
  if (!target) return;
  state.modules = state.modules.filter(m => m.id !== id);
  if (state.selectedModuleId === id) state.selectedModuleId = null;
  markTopologyDirty();
  renderPlacedModules();
  renderAvailableSlots();
  renderCables();
  renderInspector();
  if (window.STESfx) window.STESfx.play("remove");
  commitHistory(`retirer ${target.spec.label}`);
}

window.addEventListener("keydown", (e) => {
  const tag = e.target.tagName;
  const isTextInput = tag === "TEXTAREA" || tag === "SELECT" || (tag === "INPUT" && e.target.type !== "range");

  if ((e.ctrlKey || e.metaKey) && !e.altKey && !isTextInput) {
    const k = e.key.toLowerCase();
    if (k === "z" && !e.shiftKey) {
      e.preventDefault();
      undo();
      return;
    }
    if ((k === "z" && e.shiftKey) || k === "y") {
      e.preventDefault();
      redo();
      return;
    }
  }

  if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
  if ((e.key === "r" || e.key === "R") && state.selectedModuleId) {
    const mod = state.modules.find(m => m.id === state.selectedModuleId);
    if (mod) rotateModule(mod);
  } else if ((e.key === "Delete" || e.key === "Backspace") && state.selectedModuleId) {
    removeModule(state.selectedModuleId);
  } else if (e.key === "Escape") {
    state.activeCableColor = null;
    state.pendingCableStart = null;
    state.armedSpec = null;
    state.highlightedCableId = null;
    clearArmedLibHighlight();
    clearCableStartHighlight();
    updateCableButtons();
    renderAvailableSlots();
    renderCables();
  }
});

/* Buzzer audio opt-in (coupé par défaut, partage l'AudioContext unique) */
const _buzzerAudio = { enabled: false, ctx: null, osc: null, gain: null, playing: false };

function syncBuzzerAudio() {
  const anyBuzzing = state.modules.some(m => m.spec.type === "buzzer" && !m.overloaded && Math.abs(m.lastV || 0) >= 2.0);
  const shouldPlay = _buzzerAudio.enabled && !document.hidden && anyBuzzing;
  if (shouldPlay) {
    try {
      const sharedCtx = window.STESfx && typeof window.STESfx.getContext === "function"
        ? window.STESfx.getContext()
        : null;
      if (!sharedCtx) return;
      if (_buzzerAudio.ctx !== sharedCtx || !_buzzerAudio.osc || !_buzzerAudio.gain) {
        _buzzerAudio.ctx = sharedCtx;
        _buzzerAudio.osc = sharedCtx.createOscillator();
        _buzzerAudio.gain = sharedCtx.createGain();
        _buzzerAudio.osc.type = "triangle";
        _buzzerAudio.osc.frequency.value = 1850;
        _buzzerAudio.gain.gain.value = 0;
        _buzzerAudio.osc.connect(_buzzerAudio.gain);
        _buzzerAudio.gain.connect(sharedCtx.destination);
        _buzzerAudio.osc.start();
      }
      if (sharedCtx.state === "suspended") sharedCtx.resume().catch(() => {});
      const maxV = Math.max(...state.modules.filter(m => m.spec.type === "buzzer").map(m => Math.abs(m.lastV || 0)), 0);
      const targetGain = Math.min(0.055, 0.015 + (maxV / 9) * 0.04);
      _buzzerAudio.gain.gain.setTargetAtTime(targetGain, sharedCtx.currentTime, 0.02);
      _buzzerAudio.playing = true;
    } catch (_) {
      /* AudioContext bloqué ou indisponible */
    }
  } else if (_buzzerAudio.gain && _buzzerAudio.ctx && _buzzerAudio.playing) {
    try {
      _buzzerAudio.gain.gain.setTargetAtTime(0, _buzzerAudio.ctx.currentTime, 0.015);
    } catch (_) {}
    _buzzerAudio.playing = false;
  }
}

/* Bip de continuité multimètre opt-in (coupé par défaut, partage l'AudioContext unique) */
const _contAudio = { ctx: null, osc: null, gain: null, playing: false };

function syncContinuityBeep() {
  const shouldPlay = !!state.dmm.beepEnabled
    && !document.hidden
    && !state.psu.on
    && state.dmm.mode === "CONT"
    && !!state.dmm.continuityBeep;
  if (shouldPlay) {
    try {
      const sharedCtx = window.STESfx && typeof window.STESfx.getContext === "function"
        ? window.STESfx.getContext()
        : null;
      if (!sharedCtx) return;
      if (_contAudio.ctx !== sharedCtx || !_contAudio.osc || !_contAudio.gain) {
        _contAudio.ctx = sharedCtx;
        _contAudio.osc = sharedCtx.createOscillator();
        _contAudio.gain = sharedCtx.createGain();
        _contAudio.osc.type = "sine";
        _contAudio.osc.frequency.value = 2400;
        _contAudio.gain.gain.value = 0;
        _contAudio.osc.connect(_contAudio.gain);
        _contAudio.gain.connect(sharedCtx.destination);
        _contAudio.osc.start();
      }
      if (sharedCtx.state === "suspended") sharedCtx.resume().catch(() => {});
      _contAudio.gain.gain.setTargetAtTime(0.04, sharedCtx.currentTime, 0.01);
      _contAudio.playing = true;
    } catch (_) {
      /* AudioContext bloqué ou indisponible */
    }
  } else if (_contAudio.gain && _contAudio.ctx && _contAudio.playing) {
    try {
      _contAudio.gain.gain.setTargetAtTime(0, _contAudio.ctx.currentTime, 0.01);
    } catch (_) {}
    _contAudio.playing = false;
  }
}

document.addEventListener("visibilitychange", () => {
  syncBuzzerAudio();
  syncContinuityBeep();
});
window.addEventListener("pagehide", () => {
  _buzzerAudio.enabled = false;
  state.dmm.beepEnabled = false;
  syncBuzzerAudio();
  syncContinuityBeep();
});

/* Module Rendering with 4 Explicit States (Repos / Sélectionné / Actif / Défaut) */
function getMotorSpinInfo(mod) {
  if (!mod || mod.spec.type !== "motor" || mod.overloaded) return { dir: 0, dur: 0, rpm: 0 };
  const i = mod.lastI || 0;
  const absI = Math.abs(i);
  if (absI < 0.01) return { dir: 0, dur: 0, rpm: 0 };
  const dir = i > 0 ? 1 : -1;
  const rpm = Math.min(3600, Math.round((absI / 0.2) * 1800));
  const tNorm = Math.min(1, absI / 0.35);
  const dur = Number((2.6 - tNorm * (2.6 - 0.35)).toFixed(2));
  return { dir, dur, rpm };
}

function isModuleActiveState(mod) {
  const t = mod.spec.type;
  if (mod.blown || mod.overloaded) return false;
  if (t === "switch") return !!mod.closed;
  if (t === "spdt") return true;
  if (t === "relay") return !!mod.energized;
  if (t === "pushbutton") return !!mod.closed;
  if (t === "led") return Math.abs(mod.lastI || 0) > 0.0015;
  if (t === "photodiode") return Math.abs(mod.lastI || 0) > 0.0002;
  if (t === "lamp") return (mod.lastP || 0) > 0.04;
  if (t === "buzzer") return Math.abs(mod.lastV || 0) >= 2.0;
  if (t === "motor") return Math.abs(mod.lastI || 0) >= 0.01;
  if (t === "bridge") return Math.abs(mod.lastI || 0) > 0.0005;
  if (t === "npn" || t === "pnp") return mod.lastRegime === "Linéaire" || mod.lastRegime === "Saturé";
  if (t === "mosfet") return mod.lastRegime === "Ohmique" || mod.lastRegime === "Saturé";
  if (t === "transformer") return !!mod.lastIsAc && Math.abs(mod.lastVPri || 0) > 0.05;
  if (t === "opamp") return mod.lastState === "Linéaire" || mod.lastState === "Sat +" || mod.lastState === "Sat −";
  if (t === "ne555") return !!mod.powered;
  return false;
}

function getModuleStateSubText(mod) {
  const t = mod.spec.type;
  if (mod.blown) return { text: "GRILLÉ !", cls: "blown" };
  if (mod.overloaded) return { text: "SURCHARGE !", cls: "blown" };
  if (t === "switch") return mod.closed ? { text: "Fermé", cls: "state-active" } : { text: "Ouvert", cls: "" };
  if (t === "spdt") return mod.closed ? { text: "COM → NO", cls: "state-active" } : { text: "COM → NC", cls: "state-active" };
  if (t === "relay") return mod.energized ? { text: "Collé · NO", cls: "state-active" } : { text: "Repos · NC", cls: "" };
  if (t === "bridge") {
    return Math.abs(mod.lastI || 0) > 0.0005
      ? { text: `U+= ${fmtFr((mod.lastV || 0).toFixed(1))} V`, cls: "state-active" }
      : { text: "AC1, AC2, +, −", cls: "" };
  }
  if (t === "npn" || t === "pnp" || t === "mosfet") {
    const reg = mod.lastRegime || "Bloqué";
    return { text: reg, cls: reg === "Bloqué" ? "" : "state-active" };
  }
  if (t === "transformer") {
    const r = Number.isFinite(mod.ratio) ? mod.ratio : (mod.spec.ratio || 0.5);
    return mod.lastIsAc
      ? { text: `AC · ×${fmtFr(r.toFixed(1))}`, cls: "state-active" }
      : { text: "DC bloqué (0 V)", cls: "" };
  }
  if (t === "opamp") {
    const st = mod.lastState || "Non alimenté";
    return { text: st, cls: st === "Non alimenté" ? "" : "state-active" };
  }
  if (t === "ne555") {
    const st = mod.lastState || "Non alimenté";
    return { text: st, cls: st === "OUT = HAUT" ? "state-active" : "" };
  }
  if (t === "pushbutton") return mod.closed ? { text: "Appuyé", cls: "state-active" } : { text: "Relâché", cls: "" };
  if (t === "led") return Math.abs(mod.lastI || 0) > 0.0015 ? { text: "Passante", cls: "state-active" } : { text: mod.spec.sub, cls: "" };
  if (t === "photodiode") {
    const pct = Math.round((mod.light ?? 0.5) * 100);
    const ma = fmtFr(Math.abs((mod.lastI || 0) * 1000).toFixed(1));
    if ((mod.lastV || 0) > (mod.spec.vf || 0.6)) return { text: `Passante · ${ma} mA`, cls: "state-active" };
    return Math.abs(mod.lastI || 0) > 0.0002 ? { text: `${pct} % · ${ma} mA`, cls: "state-active" } : { text: `${pct} % lumière`, cls: "" };
  }
  if (t === "lamp") return (mod.lastP || 0) > Math.min(0.04, (mod.spec.power || 1) * 0.05) ? { text: "Allumée", cls: "state-active" } : { text: mod.spec.sub, cls: "" };
  if (t === "buzzer") return Math.abs(mod.lastV || 0) >= 2.0 ? { text: "Actif (bzz)", cls: "state-active" } : { text: mod.spec.sub, cls: "" };
  if (t === "motor") {
    const spin = getMotorSpinInfo(mod);
    if (spin.dir > 0) return { text: `↻ ${spin.rpm} tr/min`, cls: "state-active" };
    if (spin.dir < 0) return { text: `↺ ${spin.rpm} tr/min`, cls: "state-active" };
    return { text: "Arrêt", cls: "" };
  }
  if (t === "ntc") return { text: `${Math.round(mod.temp ?? 25)} °C · ${formatResistance(getNtcR(mod))}`, cls: "" };
  if (t === "ptc") return { text: `${Math.round(mod.temp ?? 25)} °C · ${formatResistance(getPtcR(mod))}`, cls: "" };
  return { text: mod.spec.sub, cls: "" };
}

function buildModuleVisualHtml(spec, rot, isClosed = true, glow = 0, blown = false, subInfo = null, overloaded = false) {
  const isJumper = spec.type === "jumper";
  const flip = rot === 180 || rot === 270;
  const specCopy = { ...spec, closed: isClosed, glow, blown, overloaded };
  const subText = subInfo ? subInfo.text : (blown ? "GRILLÉ !" : spec.sub);
  const subCls = subInfo ? subInfo.cls : (blown ? "blown" : "");

  return (
    `<div class="ste-body ${isJumper ? "jumper" : ""}" style="transform: rotate(${flip ? 180 : 0}deg)">` +
    (isJumper
      ? '<div class="ste-jumper-bar"></div>'
      : `<div class="ste-plate">${getSymbolSvg(specCopy, true)}<div class="ste-plate-text">${spec.label}</div><div class="ste-plate-sub ${subCls}">${subText}</div></div>`
    ) +
    `</div>`
  );
}

function computeModuleGlow(mod) {
  if (mod.spec.type === "led") return Math.min(1, Math.max(0, mod.lastI / 0.015));
  if (mod.spec.type === "photodiode") return Math.min(1, Math.max(0, mod.light ?? 0.5));
  if (mod.spec.type === "lamp") return Math.min(1, Math.sqrt(Math.max(0, mod.lastP / (mod.spec.power || 1))));
  if (mod.spec.type === "buzzer") return Math.abs(mod.lastV || 0) >= 2.0 ? Math.min(1, Math.abs(mod.lastV) / 6) : 0;
  if (mod.spec.type === "motor") return Math.abs(mod.lastI || 0) >= 0.01 ? Math.min(1, Math.abs(mod.lastI) / 0.2) : 0;
  if (mod.spec.type === "bridge") return Math.abs(mod.lastI || 0) > 0.0005 ? Math.min(1, Math.abs(mod.lastI) / 0.05) : 0;
  if (mod.spec.type === "npn" || mod.spec.type === "pnp") return (mod.lastRegime === "Linéaire" || mod.lastRegime === "Saturé") ? 1 : 0;
  if (mod.spec.type === "mosfet") return (mod.lastRegime === "Ohmique" || mod.lastRegime === "Saturé") ? 1 : 0;
  if (mod.spec.type === "transformer") return (mod.lastIsAc && Math.abs(mod.lastVPri || 0) > 0.05) ? 1 : 0;
  if (mod.spec.type === "opamp") return (mod.lastState === "Linéaire" || mod.lastState === "Sat +" || mod.lastState === "Sat −") ? 1 : 0;
  if (mod.spec.type === "ne555") return mod.ffQ ? 1 : 0;
  if (mod.spec.type === "relay") return mod.energized ? 1 : 0;
  return 0;
}

const _moduleBoxes = [];

function renderPlacedModules() {
  modulesLayer.innerHTML = "";
  moduleElMap.clear();
  _moduleBoxes.length = 0;

  const frag = document.createDocumentFragment();
  for (let i = 0; i < state.modules.length; i++) {
    const mod = state.modules[i];
    if (isMultiPinSpec(mod.spec) && mod.pins) {
      const b = computePinBounds(mod.pins);
      if (!b) continue;
      const isWide5 = mod.spec.type === "relay" || mod.spec.type === "opamp";
      const isIc8 = mod.spec.type === "ne555";
      const width = Math.max(isIc8 ? 140 : (isWide5 ? 98 : 66), b.w + (isIc8 ? 36 : (isWide5 ? 30 : 26)));
      const height = Math.max(isIc8 ? 74 : (isWide5 ? 66 : 58), b.h + 26);
      const left = b.cx - width / 2;
      const top = b.cy - height / 2;
      _moduleBoxes.push({ x1: left - 4, y1: top - 4, x2: left + width + 4, y2: top + height + 4, cx: b.cx, cy: b.cy });
      const active = isModuleActiveState(mod);
      const subInfo = getModuleStateSubText(mod);
      const el = document.createElement("div");
      el.className = "ste-module ste-multipin"
        + (state.selectedModuleId === mod.id ? " selected" : "")
        + (active ? " is-active" : "")
        + (mod.overloaded ? " overloaded" : "");
      el.dataset.id = mod.id;
      el.style.width = width + "px";
      el.style.height = height + "px";
      el.style.left = left + "px";
      el.style.top = top + "px";

      const specCopy = { ...mod.spec, closed: mod.spec.type === "relay" ? !!mod.energized : mod.closed, glow: computeModuleGlow(mod), blown: !!mod.blown, overloaded: !!mod.overloaded };
      let pinTagsHtml = "";
      const pinList = getModPinList(mod);
      for (let p = 0; p < pinList.length; p++) {
        const pt = state.socketCoords[pinList[p].sock];
        if (!pt) continue;
        const px = Math.min(width - 16, Math.max(16, pt.x - left));
        const py = Math.min(height - 9, Math.max(9, pt.y - top));
        const pn = pinList[p].name;
        const isActPin = (mod.spec.type === "spdt" && (pn === "COM" || pn === (mod.closed ? "NO" : "NC")))
          || (mod.spec.type === "relay" && ((pn === "C1" || pn === "C2") ? Math.abs(mod.lastCoilV || 0) >= 0.5 : (pn === "COM" || pn === (mod.energized ? "NO" : "NC"))))
          || (mod.spec.type === "bridge" && active && (pn === "+" || pn === "−" || (mod.lastPinI && Math.abs(mod.lastPinI[pn] || 0) > 1e-4)))
          || ((mod.spec.type === "npn" || mod.spec.type === "pnp" || mod.spec.type === "mosfet" || mod.spec.type === "transformer") && active)
          || (mod.spec.type === "opamp" && active && (pn === "OUT" || pn === "V+" || pn === "V−"))
          || (mod.spec.type === "ne555" && mod.powered && (pn === "VCC" || pn === "GND" || (pn === "OUT" && mod.ffQ) || (pn === "DIS" && !mod.ffQ)));
        pinTagsHtml += `<span class="mp-pin-tag${isActPin ? " is-active-pin" : ""}" data-pin="${pn}" style="left:${px.toFixed(1)}px;top:${py.toFixed(1)}px;transform:translate(-50%,-50%)">${pn}</span>`;
      }
      el.innerHTML =
        `<div class="ste-body">` +
        `<div class="ste-plate">${getSymbolSvg(specCopy, false)}<div class="ste-plate-text">${mod.spec.label}</div><div class="ste-plate-sub ${subInfo.cls}">${subInfo.text}</div></div>` +
        pinTagsHtml +
        `</div>`;
      moduleElMap.set(mod.id, {
        root: el,
        mod,
        subEl: el.querySelector(".ste-plate-sub"),
        pinTags: Array.from(el.querySelectorAll(".mp-pin-tag[data-pin]")),
        svgEl: el.querySelector("svg")
      });
      frag.appendChild(el);
      continue;
    }

    const a = state.socketCoords[mod.sockA], b = state.socketCoords[mod.sockB];
    if (!a || !b) continue;

    const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    const isVert = Math.abs(b.y - a.y) > Math.abs(b.x - a.x);
    const width = Math.max(46, dist + 14);
    const height = Math.min(48, Math.max(36, width * 0.66));

    const drawW = isVert ? height : width;
    const drawH = isVert ? width : height;
    _moduleBoxes.push({ x1: cx - drawW / 2 - 4, y1: cy - drawH / 2 - 4, x2: cx + drawW / 2 + 4, y2: cy + drawH / 2 + 4, cx, cy });

    const active = isModuleActiveState(mod);
    const glow = computeModuleGlow(mod);
    const subInfo = getModuleStateSubText(mod);
    mod._lastLit = glow > 0.08;
    mod._lastGlowQ = Math.round(glow * 10);
    mod._lastSubText = subInfo.text;
    mod._lastActive = active;

    const el = document.createElement("div");
    el.className = "ste-module"
      + (state.selectedModuleId === mod.id ? " selected" : "")
      + (active ? " is-active" : "")
      + (mod.overloaded ? " overloaded" : "");
    el.dataset.id = mod.id;
    el.style.width = width + "px";
    el.style.height = height + "px";
    el.style.left = (cx - width / 2) + "px";
    el.style.top = (cy - height / 2) + "px";
    if (isVert) el.style.transform = "rotate(90deg)";

    el.innerHTML = buildModuleVisualHtml(mod.spec, mod.rot, mod.closed, glow, mod.blown, subInfo, !!mod.overloaded);
    if (mod.spec.type === "motor") {
      const spin = getMotorSpinInfo(mod);
      el.classList.toggle("motor-fwd", spin.dir > 0);
      el.classList.toggle("motor-rev", spin.dir < 0);
      if (spin.dir !== 0) el.style.setProperty("--motor-dur", spin.dur + "s");
      mod._lastMotorDir = spin.dir;
      mod._lastMotorRpm = spin.rpm;
    }

    moduleElMap.set(mod.id, {
      root: el,
      mod,
      subEl: el.querySelector(".ste-plate-sub"),
      pinTags: null,
      svgEl: null
    });
    frag.appendChild(el);
  }
  modulesLayer.appendChild(frag);
  if (window.STESchematic) window.STESchematic.render();
  if (window.STEDiagnostics) window.STEDiagnostics.update();
  if (window.STELabs) window.STELabs.update();
}

modulesLayer.addEventListener("pointerdown", (e) => {
  const modEl = e.target.closest(".ste-module");
  if (!modEl || (e.pointerType === "mouse" && e.button !== 0)) return;
  const mod = state.modules.find(m => m.id === modEl.dataset.id);
  if (mod) startExistingModuleDrag(e, mod);
});

modulesLayer.addEventListener("contextmenu", (e) => {
  const modEl = e.target.closest(".ste-module");
  if (!modEl) return;
  e.preventDefault();
  e.stopPropagation();
  const mod = state.modules.find(m => m.id === modEl.dataset.id);
  if (mod) rotateModule(mod);
});

function getModuleFullName(mod) {
  const t = mod.spec.type;
  if (t === "resistor") return `Résistance ${mod.spec.label}`;
  if (t === "pot") return `Potentiomètre ${formatResistance(mod.spec.maxR)}`;
  if (t === "rheostat") return `Résistance réglable ${formatResistance(mod.spec.maxR)}`;
  if (t === "ldr") return "Photorésistance (LDR)";
  if (t === "ntc") return "Thermistance CTN (10 kΩ à 25 °C)";
  if (t === "ptc") return "Thermistance CTP (1 kΩ à 25 °C)";
  if (t === "buzzer") return "Buzzer 6 V";
  if (t === "motor") return "Moteur à courant continu 6 V";
  if (t === "capacitor") return `Condensateur polarisé ${mod.spec.label}`;
  if (t === "capacitor_np") return `Condensateur ${mod.spec.label}`;
  if (t === "inductor") return `Bobine (self) ${mod.spec.label}`;
  if (t === "diode") return "Diode 1N4007";
  if (t === "schottky") return "Diode Schottky";
  if (t === "bridge") return "Pont de diodes (double alternance)";
  if (t === "npn") return "Transistor NPN (B, C, E)";
  if (t === "pnp") return "Transistor PNP (B, C, E)";
  if (t === "mosfet") return "Transistor MOSFET canal N (G, D, S)";
  if (t === "transformer") return "Transformateur abaisseur / élévateur (AC)";
  if (t === "opamp") return "Amplificateur opérationnel (AOP)";
  if (t === "ne555") return "Temporisateur NE555 (DIP-8)";
  if (t === "photodiode") return "Photodiode (mode inverse)";
  if (t === "zener") return "Diode Zener ZPD 6.2";
  if (t === "led") {
    if (mod.spec.color === "green") return "DEL verte";
    if (mod.spec.color === "yellow") return "DEL jaune";
    if (mod.spec.color === "blue") return "DEL bleue";
    return "DEL rouge";
  }
  if (t === "lamp") return `Lampe ${formatDecimalFr(mod.spec.vNom || 6, 2)} V`;
  if (t === "switch") return "Interrupteur à bascule";
  if (t === "spdt") return "Inverseur SPDT (3 bornes)";
  if (t === "relay") return "Relais électromagnétique 6 V (5 bornes)";
  if (t === "pushbutton") return "Bouton poussoir NO";
  if (t === "fuse") return "Fusible réarmable";
  if (t === "jumper") return "Cavalier de liaison";
  return mod.spec.label;
}

function getModuleValueText(mod) {
  const t = mod.spec.type;
  if (t === "resistor") return `R = ${formatResistance(mod.spec.value)} · ${String(mod.spec.power || 2).replace(".", ",")} W max`;
  if (t === "pot" || t === "rheostat") return `R réglée = ${formatResistance(Math.round(mod.ratio * mod.spec.maxR))} / ${formatResistance(mod.spec.maxR)}`;
  if (t === "ldr") return `R = ${formatResistance(getLdrR(mod))} (${Math.round(mod.light * 100)} % lumière)`;
  if (t === "ntc") return `R = ${formatResistance(getNtcR(mod))} (${Math.round(mod.temp ?? 25)} °C · B = ${mod.spec.beta || 3950} K)`;
  if (t === "ptc") return `R = ${formatResistance(getPtcR(mod))} (${Math.round(mod.temp ?? 25)} °C)`;
  if (t === "buzzer") return `${mod.spec.vNom} V nom · ${mod.spec.maxV || 9} V max · son ${(_buzzerAudio.enabled ? "activé" : "coupé")}`;
  if (t === "motor") {
    const spin = getMotorSpinInfo(mod);
    const dirTxt = spin.dir > 0 ? `horaire · ~${spin.rpm} tr/min` : (spin.dir < 0 ? `antihoraire · ~${spin.rpm} tr/min` : "à l’arrêt");
    return `${mod.spec.vNom} V nom · ${mod.spec.maxV || 12} V max · ${mod.spec.rNom || 30} Ω · ${dirTxt}`;
  }
  if (t === "capacitor") return `C = ${mod.spec.label} · ${mod.spec.maxV || 16} V max (polarisé)`;
  if (t === "capacitor_np") return `C = ${mod.spec.label} · ${mod.spec.maxV || 63} V max`;
  if (t === "inductor") return `L = ${mod.spec.label} · R interne = ${String(mod.spec.rSeries || 0).replace(".", ",")} Ω`;
  if (t === "diode") return `Seuil Vf ≈ ${String(mod.spec.vf || 0.7).replace(".", ",")} V`;
  if (t === "schottky") return `Seuil Vf ≈ ${String(mod.spec.vf || 0.3).replace(".", ",")} V (faible chute)`;
  if (t === "bridge") {
    const vf = mod.spec.vf || 0.7;
    const cond = mod.lastCond ? ` · actives : ${mod.lastCond}` : "";
    return `4 diodes (Vf ≈ ${fmtFr(vf.toFixed(1))} V, chute ≈ ${fmtFr((2 * vf).toFixed(1))} V)${cond}`;
  }
  if (t === "npn" || t === "pnp") {
    const beta = mod.spec.beta || 100;
    const vbe = fmtFr((mod.lastVbe || 0).toFixed(2));
    const iB = mod.lastPinI ? Math.abs(mod.lastPinI.B || 0) * 1e3 : 0;
    const iBStr = iB < 1 ? fmtFr((iB * 1000).toFixed(0)) + " µA" : fmtFr(iB.toFixed(2)) + " mA";
    const reg = mod.lastRegime || "Bloqué";
    const vLabel = t === "pnp" ? "Veb" : "Vbe";
    return `β ≈ ${beta} · ${reg} · ${vLabel} = ${vbe} V · Ib = ${iBStr}`;
  }
  if (t === "mosfet") {
    const vgs = fmtFr((mod.lastVgs || 0).toFixed(2));
    const vth = fmtFr((mod.spec.vth || 2.0).toFixed(1));
    return `Vth = ${vth} V · ${mod.lastRegime || "Bloqué"} · Vgs = ${vgs} V`;
  }
  if (t === "transformer") {
    const r = Number.isFinite(mod.ratio) ? mod.ratio : (mod.spec.ratio || 0.5);
    return `Rapport Ns/Np = ${fmtFr(r.toFixed(2))} · ${mod.lastIsAc ? "Couplage AC actif" : "DC bloqué (passez l’alim en Sinus/Carré/Triangle)"}`;
  }
  if (t === "opamp") {
    const vd = fmtFr(((mod.lastVdiff || 0) * 1000).toFixed(1));
    return `Gain = ${mod.spec.gain || 1000} · ${mod.lastState || "Non alimenté"} · V+−V− = ${vd} mV`;
  }
  if (t === "ne555") {
    return `${mod.lastState || "Non alimenté"} · seuils 1/3–2/3 VCC · RST actif bas`;
  }
  if (t === "photodiode") {
    const pct = Math.round((mod.light ?? 0.5) * 100);
    const iPhMa = fmtFr((getPhotodiodeCurrent(mod) * 1000).toFixed(2));
    return `Lumière ${pct} % · Iph ≈ ${iPhMa} mA · Vf ≈ ${String(mod.spec.vf || 0.6).replace(".", ",")} V`;
  }
  if (t === "zener") return `Vz = ${String(mod.spec.vz || 6.2).replace(".", ",")} V · Vf ≈ ${String(mod.spec.vf || 0.7).replace(".", ",")} V`;
  if (t === "led") return `Seuil Vf ≈ ${String(mod.spec.vf || 1.8).replace(".", ",")} V`;
  if (t === "lamp") {
    const vN = Number.isFinite(mod.spec.vNom) && mod.spec.vNom > 0 ? mod.spec.vNom : 6;
    const pN = Number.isFinite(mod.spec.power) && mod.spec.power > 0 ? mod.spec.power : 1.8;
    const rH = Number.isFinite(mod.spec.rHot) && mod.spec.rHot > 0 ? mod.spec.rHot : (vN * vN) / pN;
    const iN = Number.isFinite(mod.spec.iNom) && mod.spec.iNom > 0 ? mod.spec.iNom : pN / vN;
    return `${formatDecimalFr(vN, 2)} V · ${formatDecimalFr(pN, 2)} W · ${formatDecimalFr(iN, 2)} A · R = ${formatResistance(rH)}`;
  }
  if (t === "switch") return mod.closed ? "Contact fermé (R ≈ 0 Ω)" : "Contact ouvert (I = 0 A)";
  if (t === "spdt") return mod.closed ? "Position travail : COM relié à NO" : "Position repos : COM relié à NC";
  if (t === "relay") {
    return `Bobine ${mod.spec.rCoil || 120} Ω · appel ≥ ${fmtFr((mod.spec.vPull || 4).toFixed(1))} V · relâch. ≤ ${fmtFr((mod.spec.vDrop || 1.5).toFixed(1))} V · ${mod.energized ? "COM → NO" : "COM → NC"}`;
  }
  if (t === "pushbutton") return mod.closed ? "Appuyé (contact fermé)" : "Relâché (contact ouvert)";
  if (t === "fuse") return mod.blown ? `Déclenché (> ${Math.round(mod.spec.iMax * 1000)} mA)` : `Calibre ${Math.round(mod.spec.iMax * 1000)} mA max`;
  if (t === "jumper") return "Pont conducteur (R ≈ 0 Ω)";
  return mod.spec.sub || "";
}

function formatModuleCurrent(i) {
  const val = i || 0;
  return Math.abs(val) >= 1 ? fmtFr(val.toFixed(2)) + " A" : fmtFr((val * 1000).toFixed(1)) + " mA";
}

function formatModulePower(p) {
  const val = p || 0;
  return Math.abs(val) >= 1 ? fmtFr(val.toFixed(2)) + " W" : fmtFr((val * 1000).toFixed(1)) + " mW";
}

let _inspRefs = null;

function renderInspector() {
  const mod = state.modules.find(m => m.id === state.selectedModuleId);
  if (!mod) {
    _inspRefs = null;
    inspectorBar.classList.remove("has-sheet");
    inspectorBar.innerHTML = `<span class="insp-placeholder">Sélectionnez un composant sur la platine ou le schéma pour afficher sa fiche.</span>`;
    if (window.STESchematic) window.STESchematic.syncSelection();
    return;
  }

  inspectorBar.classList.add("has-sheet");

  let extraCtrl = "";
  let toggleBtn = "";
  if (mod.spec.type === "pot" || mod.spec.type === "rheostat") {
    const rVal = Math.round(mod.ratio * mod.spec.maxR);
    extraCtrl =
      `<div class="insp-ctrl-inline">` +
      `<span id="inspPotVal" class="ctrl-val-mono" style="font-size:12.5px">${formatResistance(rVal)}</span>` +
      `<input type="range" id="inspPotSlider" min="0.01" max="1" step="0.01" value="${mod.ratio}" aria-label="Curseur résistance réglable" />` +
      `</div>`;
  } else if (mod.spec.type === "transformer") {
    const rNow = Number.isFinite(mod.ratio) ? mod.ratio : (mod.spec.ratio || 0.5);
    extraCtrl =
      `<div class="insp-ctrl-inline">` +
      `<span id="inspTransfoVal" class="ctrl-val-mono" style="font-size:12.5px">N = ${fmtFr(rNow.toFixed(2))}</span>` +
      `<input type="range" id="inspTransfoSlider" min="0.2" max="2" step="0.1" value="${rNow}" aria-label="Rapport de transformation Ns/Np" />` +
      `</div>`;
  } else if (mod.spec.type === "switch" || mod.spec.type === "pushbutton") {
    toggleBtn = `<button id="inspSwitchBtn" type="button" class="mini-btn active">${mod.closed ? "Ouvrir" : "Fermer"}</button>`;
  } else if (mod.spec.type === "spdt") {
    toggleBtn = `<button id="inspSwitchBtn" type="button" class="mini-btn active">${mod.closed ? "Basculer sur NC" : "Basculer sur NO"}</button>`;
  } else if (mod.spec.type === "ldr") {
    const rLdr = getLdrR(mod);
    extraCtrl =
      `<div class="insp-ctrl-inline">` +
      `<span id="inspLdrVal" class="ctrl-val-mono" style="font-size:12.5px">${Math.round(mod.light * 100)} % · ${formatResistance(rLdr)}</span>` +
      `<input type="range" id="inspLdrSlider" min="0" max="1" step="0.02" value="${mod.light}" aria-label="Éclairement LDR" />` +
      `</div>`;
  } else if (mod.spec.type === "photodiode") {
    const curL = Number.isFinite(mod.light) ? mod.light : 0.5;
    const iPhMa = fmtFr((getPhotodiodeCurrent(mod) * 1000).toFixed(2));
    extraCtrl =
      `<div class="insp-ctrl-inline">` +
      `<span id="inspPhotoVal" class="ctrl-val-mono" style="font-size:12.5px">${Math.round(curL * 100)} % · ${iPhMa} mA</span>` +
      `<input type="range" id="inspPhotoSlider" min="0" max="1" step="0.02" value="${curL}" aria-label="Éclairement photodiode" />` +
      `</div>`;
  } else if (mod.spec.type === "ntc" || mod.spec.type === "ptc") {
    const curT = Number.isFinite(mod.temp) ? mod.temp : 25;
    const rTh = mod.spec.type === "ntc" ? getNtcR(mod) : getPtcR(mod);
    extraCtrl =
      `<div class="insp-ctrl-inline">` +
      `<span id="inspTempVal" class="ctrl-val-mono" style="font-size:12.5px">${Math.round(curT)} °C · ${formatResistance(rTh)}</span>` +
      `<input type="range" id="inspTempSlider" min="-10" max="100" step="1" value="${curT}" aria-label="Température thermistance" />` +
      `</div>`;
  } else if (mod.spec.type === "buzzer") {
    toggleBtn = `<button id="inspBuzzerSoundBtn" type="button" class="mini-btn${_buzzerAudio.enabled ? " active" : ""}">${_buzzerAudio.enabled ? "Couper le son" : "Activer le son"}</button>`;
  } else if (mod.spec.type === "resistor") {
    const curR = Number.isFinite(mod.spec.value) && mod.spec.value > 0 ? mod.spec.value : 1000;
    const curUnit = curR >= 1e6 ? 1e6 : (curR >= 1e3 ? 1e3 : 1);
    const curDisp = formatDecimalFr(curR / curUnit, 2);
    const resPresets = [
      { v: 10, lbl: "10 Ω" },
      { v: 47, lbl: "47 Ω" },
      { v: 100, lbl: "100 Ω" },
      { v: 220, lbl: "220 Ω" },
      { v: 470, lbl: "470 Ω" },
      { v: 1000, lbl: "1 kΩ" },
      { v: 4700, lbl: "4,7 kΩ" },
      { v: 10000, lbl: "10 kΩ" },
      { v: 100000, lbl: "100 kΩ" }
    ];
    extraCtrl =
      `<div class="insp-editor" id="inspResEditor">` +
        `<div class="insp-editor-row">` +
          `<label class="insp-editor-label" for="inspResInput">Valeur :</label>` +
          `<input type="text" inputmode="decimal" id="inspResInput" class="insp-num-input" value="${curDisp}" aria-label="Valeur de la résistance" />` +
          `<select id="inspResUnit" class="insp-unit-select" aria-label="Unité de la résistance">` +
            `<option value="1"${curUnit === 1 ? " selected" : ""}>Ω</option>` +
            `<option value="1000"${curUnit === 1e3 ? " selected" : ""}>kΩ</option>` +
            `<option value="1000000"${curUnit === 1e6 ? " selected" : ""}>MΩ</option>` +
          `</select>` +
          `<button id="inspResApplyBtn" type="button" class="mini-btn active">Appliquer</button>` +
          `<span class="insp-derived-note">1 Ω à 10 MΩ · virgule acceptée</span>` +
        `</div>` +
        `<div class="insp-preset-row" role="group" aria-label="Raccourcis de résistance">` +
          resPresets.map(p => `<button type="button" class="insp-preset-chip${Math.abs(curR - p.v) < 0.01 ? " active" : ""}" data-res-preset="${p.v}">${p.lbl}</button>`).join("") +
        `</div>` +
        `<div id="inspEditError" class="insp-edit-error" role="alert" hidden></div>` +
      `</div>`;
  } else if (mod.spec.type === "lamp") {
    const vN = Number.isFinite(mod.spec.vNom) && mod.spec.vNom > 0 ? mod.spec.vNom : 6;
    const pN = Number.isFinite(mod.spec.power) && mod.spec.power > 0 ? mod.spec.power : 1.8;
    const d = buildLampDerived(vN, pN, true);
    const is6 = Math.abs(vN - 6) < 0.01 && Math.abs(pN - 1.8) < 0.01;
    const is12 = Math.abs(vN - 12) < 0.01 && Math.abs(pN - 1.2) < 0.01;
    extraCtrl =
      `<div class="insp-editor" id="inspLampEditor">` +
        `<div class="insp-editor-row">` +
          `<label class="insp-field-inline" for="inspLampVInput">U nom <input type="text" inputmode="decimal" id="inspLampVInput" class="insp-num-input is-short" value="${formatDecimalFr(vN, 2)}" aria-label="Tension nominale de la lampe en volts" /> V</label>` +
          `<label class="insp-field-inline" for="inspLampPInput">P nom <input type="text" inputmode="decimal" id="inspLampPInput" class="insp-num-input is-short" value="${formatDecimalFr(pN, 2)}" aria-label="Puissance nominale de la lampe en watts" /> W</label>` +
          `<button id="inspLampApplyBtn" type="button" class="mini-btn active">Appliquer</button>` +
          `<div class="insp-preset-row" role="group" aria-label="Préréglages de lampe">` +
            `<button type="button" class="insp-preset-chip${is6 ? " active" : ""}" data-lamp-v="6" data-lamp-p="1.8">6 V</button>` +
            `<button type="button" class="insp-preset-chip${is12 ? " active" : ""}" data-lamp-v="12" data-lamp-p="1.2">12 V</button>` +
          `</div>` +
        `</div>` +
        `<div id="inspLampDerived" class="insp-derived-note">R = U²/P = ${formatResistance(d.rHot)} · I nom = ${formatDecimalFr(d.iNom, 2)} A · Surcharge &gt; ${formatDecimalFr(d.power * 1.4, 2)} W</div>` +
        `<div id="inspEditError" class="insp-edit-error" role="alert" hidden></div>` +
      `</div>`;
  } else if (mod.spec.type === "fuse") {
    extraCtrl = mod.blown
      ? `<span class="badge-err">Fusible grillé</span> <button id="inspFuseBtn" type="button" class="mini-btn active">Remplacer</button>`
      : `<span style="color:var(--ok);font-family:var(--font-mono);font-size:12px;font-weight:700">Intact (${Math.round(mod.spec.iMax * 1000)} mA max)</span>`;
  }

  const vStr = fmtFr((mod.lastV || 0).toFixed(2)) + " V";
  const iStr = formatModuleCurrent(mod.lastI);
  const pStr = formatModulePower(mod.lastP);
  const rel = state.circuitAnalysis.relations[mod.id] || "";
  const isActive = isModuleActiveState(mod);
  const isFault = !!mod.blown || !!mod.overloaded;
  const stateLabel = mod.blown ? "Grillé" : (mod.overloaded ? "Surcharge" : (isActive ? "Actif" : "Repos"));
  const stateCls = isFault ? " is-fault" : (isActive ? " is-active" : "");
  const symSpec = { ...mod.spec, closed: mod.spec.type === "relay" ? !!mod.energized : mod.closed, glow: computeModuleGlow(mod), blown: !!mod.blown, overloaded: !!mod.overloaded };

  const pinRowHtml = isMultiPinSpec(mod.spec)
    ? `<div class="insp-pin-grid" id="inspPinGrid">${getModPinList(mod).map(p => {
        const pv = (mod.lastPinV && Number.isFinite(mod.lastPinV[p.name])) ? fmtFr(mod.lastPinV[p.name].toFixed(2)) + " V" : "0,00 V";
        const isAct = (mod.spec.type === "spdt" && (p.name === "COM" || p.name === (mod.closed ? "NO" : "NC")))
          || (mod.spec.type === "relay" && ((p.name === "C1" || p.name === "C2") ? Math.abs(mod.lastCoilV || 0) >= 0.5 : (p.name === "COM" || p.name === (mod.energized ? "NO" : "NC"))));
        return `<span class="insp-pin-chip${isAct ? " is-active" : ""}" data-pin="${p.name}">${p.name} : ${pv}</span>`;
      }).join("")}</div>`
    : "";

  inspectorBar.innerHTML =
    `<div class="insp-sheet-top">` +
      `<div class="insp-identity">` +
        `<div class="insp-symbol-box" id="inspSymbolBox">${getSymbolSvg(symSpec, false)}</div>` +
        `<div class="insp-title-block">` +
          `<div class="insp-name-row">` +
            `<strong class="insp-name">${getModuleFullName(mod)}</strong>` +
            `<span id="inspStateBadge" class="insp-state-chip${stateCls}">${stateLabel}</span>` +
          `</div>` +
          `<span id="inspValText" class="insp-value">${getModuleValueText(mod)}</span>` +
        `</div>` +
      `</div>` +
      `<div class="insp-actions">` +
        toggleBtn +
        `<button id="inspRotBtn" type="button" class="mini-btn">Pivoter</button>` +
        `<button id="inspFlipBtn" type="button" class="mini-btn">${(mod.spec.type === "spdt" || mod.spec.type === "relay") ? "Échanger NO/NC" : (mod.spec.type === "bridge" ? "Inverser +/−" : ((mod.spec.type === "npn" || mod.spec.type === "pnp") ? "Échanger C/E" : (mod.spec.type === "mosfet" ? "Échanger D/S" : (mod.spec.type === "transformer" ? "Inverser P/S" : (mod.spec.type === "opamp" ? "Inverser +/−" : "Inverser")))))}</button>` +
        `<button id="inspDelBtn" type="button" class="mini-btn btn-danger">Retirer</button>` +
      `</div>` +
    `</div>` +
    `<div class="insp-metric-grid">` +
      `<div class="insp-metric-card"><span class="insp-metric-label">Tension (U)</span><span id="inspVoltCell" class="insp-metric-val">${vStr}</span></div>` +
      `<div class="insp-metric-card"><span class="insp-metric-label">Courant (I)</span><span id="inspCurrCell" class="insp-metric-val">${iStr}</span></div>` +
      `<div id="inspPowCard" class="insp-metric-card${mod.overloaded ? " is-fault" : ""}"><span class="insp-metric-label">Puissance (P)</span><span id="inspPowCell" class="insp-metric-val">${pStr}</span></div>` +
    `</div>` +
    ((pinRowHtml || rel || extraCtrl)
      ? `<div class="insp-extra-row">${pinRowHtml}${rel ? `<span class="insp-rel">${rel}</span>` : ""}${extraCtrl}</div>`
      : "");

  document.getElementById("inspRotBtn").onclick = () => rotateModule(mod);
  document.getElementById("inspFlipBtn").onclick = () => invertPolarity(mod);
  document.getElementById("inspDelBtn").onclick = () => removeModule(mod.id);

  if (mod.spec.type === "motor") {
    const symBox = document.getElementById("inspSymbolBox");
    if (symBox) {
      const spin = getMotorSpinInfo(mod);
      symBox.classList.toggle("motor-fwd", spin.dir > 0);
      symBox.classList.toggle("motor-rev", spin.dir < 0);
      if (spin.dir !== 0) symBox.style.setProperty("--motor-dur", spin.dur + "s");
      else symBox.style.removeProperty("--motor-dur");
    }
  }

  const potSlider = document.getElementById("inspPotSlider");
  const potValEl = document.getElementById("inspPotVal");
  const valTextEl = document.getElementById("inspValText");
  if (potSlider) {
    potSlider.oninput = () => {
      mod.ratio = parseFloat(potSlider.value);
      if (potValEl) potValEl.textContent = formatResistance(Math.round(mod.ratio * mod.spec.maxR));
      if (valTextEl) valTextEl.textContent = getModuleValueText(mod);
      markSimDirty();
      if (window.STESchematic) window.STESchematic.render();
    };
    potSlider.onchange = () => commitHistory("régler potentiomètre");
  }
  const transfoSlider = document.getElementById("inspTransfoSlider");
  const transfoValEl = document.getElementById("inspTransfoVal");
  if (transfoSlider) {
    transfoSlider.oninput = () => {
      mod.ratio = parseFloat(transfoSlider.value);
      if (transfoValEl) transfoValEl.textContent = `N = ${fmtFr(mod.ratio.toFixed(2))}`;
      if (valTextEl) valTextEl.textContent = getModuleValueText(mod);
      markSimDirty();
      renderPlacedModules();
    };
    transfoSlider.onchange = () => commitHistory("régler transformateur");
  }
  const swBtn = document.getElementById("inspSwitchBtn");
  if (swBtn) {
    swBtn.onclick = () => {
      mod.closed = !mod.closed;
      markTopologyDirty();
      renderPlacedModules();
      renderInspector();
      if (window.STESfx) window.STESfx.play("switch", mod.closed);
      commitHistory(mod.closed ? "fermer interrupteur" : "ouvrir interrupteur");
    };
  }
  const ldrSlider = document.getElementById("inspLdrSlider");
  const ldrValEl = document.getElementById("inspLdrVal");
  if (ldrSlider) {
    ldrSlider.oninput = () => {
      mod.light = parseFloat(ldrSlider.value);
      if (ldrValEl) ldrValEl.textContent = `${Math.round(mod.light * 100)} % · ${formatResistance(getLdrR(mod))}`;
      if (valTextEl) valTextEl.textContent = getModuleValueText(mod);
      markSimDirty();
      if (window.STESchematic) window.STESchematic.render();
    };
    ldrSlider.onchange = () => commitHistory("régler LDR");
  }
  const photoSlider = document.getElementById("inspPhotoSlider");
  const photoValEl = document.getElementById("inspPhotoVal");
  if (photoSlider) {
    photoSlider.oninput = () => {
      mod.light = parseFloat(photoSlider.value);
      const iPhMa = fmtFr((getPhotodiodeCurrent(mod) * 1000).toFixed(2));
      if (photoValEl) photoValEl.textContent = `${Math.round(mod.light * 100)} % · ${iPhMa} mA`;
      if (valTextEl) valTextEl.textContent = getModuleValueText(mod);
      markSimDirty();
      if (window.STESchematic) window.STESchematic.render();
    };
    photoSlider.onchange = () => commitHistory("régler photodiode");
  }
  const tempSlider = document.getElementById("inspTempSlider");
  const tempValEl = document.getElementById("inspTempVal");
  if (tempSlider) {
    tempSlider.oninput = () => {
      mod.temp = parseFloat(tempSlider.value);
      const rNow = mod.spec.type === "ntc" ? getNtcR(mod) : getPtcR(mod);
      if (tempValEl) tempValEl.textContent = `${Math.round(mod.temp)} °C · ${formatResistance(rNow)}`;
      if (valTextEl) valTextEl.textContent = getModuleValueText(mod);
      const entry = moduleElMap.get(mod.id);
      if (entry) {
        const subEl = entry.root.querySelector(".ste-plate-sub");
        if (subEl) subEl.textContent = `${Math.round(mod.temp)} °C · ${formatResistance(rNow)}`;
      }
      markSimDirty();
      if (window.STESchematic) window.STESchematic.render();
    };
    tempSlider.onchange = () => commitHistory("régler température");
  }
  const buzzerBtn = document.getElementById("inspBuzzerSoundBtn");
  if (buzzerBtn) {
    buzzerBtn.onclick = () => {
      _buzzerAudio.enabled = !_buzzerAudio.enabled;
      if (window.STESfx) window.STESfx.play("switch", _buzzerAudio.enabled);
      syncBuzzerAudio();
      renderInspector();
    };
  }
  const resInput = document.getElementById("inspResInput");
  const resUnit = document.getElementById("inspResUnit");
  const resApplyBtn = document.getElementById("inspResApplyBtn");
  const editErrEl = document.getElementById("inspEditError");
  const showEditError = (msg) => {
    if (!editErrEl) return;
    editErrEl.textContent = msg;
    editErrEl.hidden = false;
  };
  const applyResistorValue = (ohms) => {
    if (!Number.isFinite(ohms) || ohms < 1 || ohms > 10000000) {
      showEditError("Valeur invalide : saisissez une résistance entre 1 Ω et 10 MΩ.");
      return false;
    }
    const cleanVal = Number(ohms.toFixed(2));
    const pNow = Number.isFinite(mod.spec.power) && mod.spec.power > 0 ? mod.spec.power : (cleanVal >= 22000 ? 0.5 : 2);
    mod.spec = {
      ...mod.spec,
      value: cleanVal,
      label: formatResistance(cleanVal),
      sub: formatDecimalFr(pNow, 2) + " W",
      power: pNow
    };
    markTopologyDirty();
    if (typeof stepSimulation === "function") stepSimulation(0);
    renderPlacedModules();
    renderInspector();
    if (window.STESfx) window.STESfx.play("click");
    commitHistory("modifier résistance");
    return true;
  };
  if (resInput && resUnit && resApplyBtn) {
    const submitRes = () => {
      const n = parseFrNumber(resInput.value);
      const mult = Number(resUnit.value) || 1;
      if (!Number.isFinite(n) || n <= 0) {
        showEditError("Valeur invalide : utilisez un nombre positif (virgule ou point accepté), entre 1 Ω et 10 MΩ.");
        return;
      }
      applyResistorValue(n * mult);
    };
    resApplyBtn.onclick = submitRes;
    resInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); submitRes(); }
    });
    resInput.addEventListener("input", () => { if (editErrEl) editErrEl.hidden = true; });
    const resPresetBtns = inspectorBar.querySelectorAll("[data-res-preset]");
    for (let i = 0; i < resPresetBtns.length; i++) {
      resPresetBtns[i].onclick = () => applyResistorValue(Number(resPresetBtns[i].dataset.resPreset));
    }
  }

  const lampVInput = document.getElementById("inspLampVInput");
  const lampPInput = document.getElementById("inspLampPInput");
  const lampApplyBtn = document.getElementById("inspLampApplyBtn");
  const applyLampValues = (vRaw, pRaw) => {
    if (!Number.isFinite(vRaw) || vRaw < 1.5 || vRaw > 24) {
      showEditError("Tension nominale invalide : saisissez une valeur entre 1,5 V et 24 V.");
      return false;
    }
    if (!Number.isFinite(pRaw) || pRaw < 0.1 || pRaw > 10) {
      showEditError("Puissance nominale invalide : saisissez une valeur entre 0,1 W et 10 W.");
      return false;
    }
    const d = buildLampDerived(vRaw, pRaw, true);
    mod.spec = {
      ...mod.spec,
      vNom: d.vNom,
      power: d.power,
      iNom: d.iNom,
      rHot: d.rHot,
      rCold: d.rCold,
      label: d.label,
      sub: d.sub
    };
    markTopologyDirty();
    if (typeof stepSimulation === "function") stepSimulation(0);
    renderPlacedModules();
    renderInspector();
    if (window.STESfx) window.STESfx.play("click");
    commitHistory("modifier lampe");
    return true;
  };
  if (lampVInput && lampPInput && lampApplyBtn) {
    const submitLamp = () => {
      const vN = parseFrNumber(lampVInput.value);
      const pN = parseFrNumber(lampPInput.value);
      applyLampValues(vN, pN);
    };
    const updateLampPreview = () => {
      const derEl = document.getElementById("inspLampDerived");
      if (!derEl) return;
      const vN = parseFrNumber(lampVInput.value);
      const pN = parseFrNumber(lampPInput.value);
      if (Number.isFinite(vN) && vN >= 1.5 && vN <= 24 && Number.isFinite(pN) && pN >= 0.1 && pN <= 10) {
        const d = buildLampDerived(vN, pN, true);
        derEl.textContent = `R = U²/P = ${formatResistance(d.rHot)} · I nom = ${formatDecimalFr(d.iNom, 2)} A · Surcharge > ${formatDecimalFr(d.power * 1.4, 2)} W`;
      }
    };
    lampApplyBtn.onclick = submitLamp;
    lampVInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); submitLamp(); }
    });
    lampPInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); submitLamp(); }
    });
    lampVInput.addEventListener("input", () => { if (editErrEl) editErrEl.hidden = true; updateLampPreview(); });
    lampPInput.addEventListener("input", () => { if (editErrEl) editErrEl.hidden = true; updateLampPreview(); });
    const lampPresetBtns = inspectorBar.querySelectorAll("[data-lamp-v]");
    for (let i = 0; i < lampPresetBtns.length; i++) {
      lampPresetBtns[i].onclick = () => applyLampValues(
        Number(lampPresetBtns[i].dataset.lampV),
        Number(lampPresetBtns[i].dataset.lampP)
      );
    }
  }

  const fuseBtn = document.getElementById("inspFuseBtn");
  if (fuseBtn) {
    fuseBtn.onclick = () => {
      mod.blown = false;
      mod.overloaded = false;
      if (window.STESfx) window.STESfx.play("place");
      markTopologyDirty();
      renderPlacedModules();
      renderInspector();
      commitHistory("remplacer fusible");
    };
  }
  const pinGridEl = document.getElementById("inspPinGrid");
  _inspRefs = {
    modId: mod.id,
    vEl: document.getElementById("inspVoltCell"),
    iEl: document.getElementById("inspCurrCell"),
    pEl: document.getElementById("inspPowCell"),
    pCard: document.getElementById("inspPowCard"),
    stEl: document.getElementById("inspStateBadge"),
    symEl: document.getElementById("inspSymbolBox"),
    valEl: document.getElementById("inspValText"),
    pinChips: pinGridEl ? Array.from(pinGridEl.querySelectorAll(".insp-pin-chip[data-pin]")) : null,
    lastV: "",
    lastI: "",
    lastP: "",
    lastVal: "",
    lastGlowQ: Math.round(computeModuleGlow(mod) * 10),
    lastOv: !!mod.overloaded
  };
  if (window.STESchematic) window.STESchematic.syncSelection();
}

/* Cable Modes (Hybrid "Fiches", "PCB", "Transparents") & Non-overlapping Badges */
function updateCableButtons() {
  for (let i = 0; i < cableModeBtns.length; i++) {
    const btn = cableModeBtns[i];
    btn.classList.toggle("active", btn.dataset.color === state.activeCableColor);
  }
}

function updateCableVisSeg() {
  for (let i = 0; i < cableVisModeBtns.length; i++) {
    const btn = cableVisModeBtns[i];
    btn.classList.toggle("active", btn.dataset.cableMode === state.cableDisplayMode);
  }
}

for (let i = 0; i < cableModeBtns.length; i++) {
  cableModeBtns[i].addEventListener("click", (e) => {
    const col = e.currentTarget.dataset.color;
    state.armedSpec = null;
    clearArmedLibHighlight();
    renderAvailableSlots();
    state.activeCableColor = state.activeCableColor === col ? null : col;
    if (window.STESfx) window.STESfx.play("click");
    state.pendingCableStart = null;
    state.highlightedCableId = null;
    clearCableStartHighlight();
    updateCableButtons();
    renderCables();
    if (state.activeCableColor) {
      if (window.__STE_IS_MOBILE) setMobileTab("board", false);
      showToast("Mode cordon actif : touchez deux douilles.");
    }
  });
}

for (let i = 0; i < cableVisModeBtns.length; i++) {
  cableVisModeBtns[i].addEventListener("click", (e) => {
    state.cableDisplayMode = e.currentTarget.dataset.cableMode;
    state.highlightedCableId = null;
    if (window.STESfx) window.STESfx.play("click");
    updateCableVisSeg();
    renderCables();
  });
}

for (const key in instJackMap) {
  instJackMap[key].addEventListener("click", (e) => {
    e.stopPropagation();
    const el = e.currentTarget;
    const jackId = "J:" + key;
    if (!state.activeCableColor) {
      if (el.classList.contains("black")) state.activeCableColor = "black";
      else if (el.classList.contains("cyan")) state.activeCableColor = "blue";
      else state.activeCableColor = "red";
      updateCableButtons();
    }
    handleCableEndpointClick(jackId);
  });
}

function handleCableEndpointClick(endpointId) {
  if (!state.pendingCableStart) {
    state.pendingCableStart = endpointId;
    highlightCableStart(endpointId);
  } else {
    if (state.pendingCableStart !== endpointId) {
      state.cables.push({
        id: "C" + state.nextId++,
        from: state.pendingCableStart,
        to: endpointId,
        color: state.activeCableColor || "red"
      });
      markTopologyDirty();
      state.pendingCableStart = null;
      clearCableStartHighlight();
      renderCables();
      if (window.STESfx) window.STESfx.play("cable");
      commitHistory("brancher cordon");
      return;
    }
    state.pendingCableStart = null;
    clearCableStartHighlight();
    renderCables();
  }
}

function highlightCableStart(id) {
  clearCableStartHighlight();
  const el = id.startsWith("S:") ? socketElMap.get(id) : instJackMap[id.slice(2)];
  if (el) {
    el.classList.add("cable-start");
    activeCableStartEl = el;
  }
}

function clearCableStartHighlight() {
  if (activeCableStartEl) {
    activeCableStartEl.classList.remove("cable-start");
    activeCableStartEl = null;
  }
}

function formatJackShort(ep) {
  if (!ep.startsWith("J:")) return "";
  const k = ep.slice(2);
  if (k === "PSU+") return "+V";
  if (k === "PSU-") return "GND";
  if (k === "DMM+") return "V/Ω";
  if (k === "DMM-") return "COM";
  if (k === "OSC_CH1") return "CH1";
  if (k === "OSC_CH2") return "CH2";
  if (k === "OSC_GND") return "GND";
  return k;
}

function getJackBadgeStyle(ep) {
  const k = ep.slice(2);
  if (k === "PSU+") return { bg: "#E5484D", border: "#1B1B1F", text: "#FFFEFB" };
  if (k === "PSU-") return { bg: "#1B1B1F", border: "#1B1B1F", text: "#FFFEFB" };
  if (k === "DMM+") return { bg: "#FFFEFB", border: "#E5484D", text: "#1B1B1F" };
  if (k === "DMM-") return { bg: "#1B1B1F", border: "#1B1B1F", text: "#FFFEFB" };
  if (k === "OSC_CH1") return { bg: "#FEF08A", border: "#B45309", text: "#1B1B1F" };
  if (k === "OSC_CH2") return { bg: "#BAE6FD", border: "#0E7490", text: "#1B1B1F" };
  return { bg: "#1B1B1F", border: "#1B1B1F", text: "#FFFEFB" };
}

function formatCableDescription(cable) {
  const fmt = (ep) => ep.startsWith("J:") ? formatJackShort(ep) : ("Bloc " + (parseInt(ep.split(":")[1], 10) + 1));
  return `${fmt(cable.from)} ↔ ${fmt(cable.to)}`;
}

/* Compute safe badge anchor outside any nearby module box so module names are never covered */
function placeBadgeAvoidingModules(pt, stackIdx, meta) {
  const w = 30, h = 15;
  const baseYOffset = meta.sr === 2 ? (14 + stackIdx * 13) : (-14 - stackIdx * 13);
  const candidates = [
    { x: pt.x, y: pt.y + baseYOffset },
    { x: pt.x, y: pt.y - baseYOffset },
    { x: pt.x - 18, y: pt.y },
    { x: pt.x + 18, y: pt.y }
  ];
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    let hit = false;
    for (let m = 0; m < _moduleBoxes.length; m++) {
      const mb = _moduleBoxes[m];
      if (c.x + w / 2 > mb.x1 && c.x - w / 2 < mb.x2 && c.y + h / 2 > mb.y1 && c.y - h / 2 < mb.y2) {
        hit = true;
        break;
      }
    }
    if (!hit) return c;
  }
  return candidates[0];
}

function buildRoundedPolyPath(pts, r = 5) {
  if (pts.length < 2) return "";
  const clean = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const prev = clean[clean.length - 1];
    if (Math.hypot(pts[i].x - prev.x, pts[i].y - prev.y) > 0.5) clean.push(pts[i]);
  }
  if (clean.length < 2) return "";
  let d = `M ${clean[0].x.toFixed(1)} ${clean[0].y.toFixed(1)}`;
  for (let i = 1; i < clean.length - 1; i++) {
    const p0 = clean[i - 1], p1 = clean[i], p2 = clean[i + 1];
    const dx1 = p1.x - p0.x, dy1 = p1.y - p0.y;
    const dx2 = p2.x - p1.x, dy2 = p2.y - p1.y;
    const l1 = Math.hypot(dx1, dy1), l2 = Math.hypot(dx2, dy2);
    const rad = Math.min(r, l1 / 2, l2 / 2);
    if (rad < 1) {
      d += ` L ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
    } else {
      const ax = p1.x - (dx1 / l1) * rad, ay = p1.y - (dy1 / l1) * rad;
      const bx = p1.x + (dx2 / l2) * rad, by = p1.y + (dy2 / l2) * rad;
      d += ` L ${ax.toFixed(1)} ${ay.toFixed(1)} Q ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} ${bx.toFixed(1)} ${by.toFixed(1)}`;
    }
  }
  const last = clean[clean.length - 1];
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
}

function getExitGutterForSocket(meta, lane) {
  const gX = state.guttersX;
  const gY = state.guttersY;
  if (!gX.length || !gY.length) return { gx: meta.x, gy: meta.y + 16 };
  const rowGutterIdx = meta.sr === 0 ? meta.row : meta.row + 1;
  const colGutterIdx = meta.sc === 0 ? meta.col : meta.col + 1;
  return {
    gx: (gX[colGutterIdx] ?? meta.x) + lane,
    gy: (gY[rowGutterIdx] ?? meta.y) + lane
  };
}

function routeBoardToBoardOrthogonal(a, b, idx) {
  const lane = ((idx % 5) - 2) * 2.2;
  const exA = getExitGutterForSocket(a, lane);
  const exB = getExitGutterForSocket(b, lane);
  if (Math.abs(exA.gy - exB.gy) < 12) {
    return [{ x: a.x, y: a.y }, { x: a.x, y: exA.gy }, { x: b.x, y: exA.gy }, { x: b.x, y: b.y }];
  }
  const midGx = state.guttersX[Math.min(state.guttersX.length - 1, Math.max(0, Math.round((a.col + b.col + 1) / 2)))] + lane;
  return [
    { x: a.x, y: a.y },
    { x: a.x, y: exA.gy },
    { x: midGx, y: exA.gy },
    { x: midGx, y: exB.gy },
    { x: b.x, y: exB.gy },
    { x: b.x, y: b.y }
  ];
}

function routeInstrumentToBoardOrthogonal(wsBoardPt, boardMeta, wsInstPt, idx) {
  const lane = ((idx % 5) - 2) * 2.4;
  const ex = getExitGutterForSocket(boardMeta, lane);
  const gyWs = ex.gy + state.wsSurfaceOffset.y;
  const exitX = state.wsBoardRight + 8 + (idx % 4) * 5;
  return [
    wsBoardPt,
    { x: wsBoardPt.x, y: gyWs },
    { x: exitX, y: gyWs },
    { x: exitX, y: wsInstPt.y },
    wsInstPt
  ];
}

function routeInstrumentToInstrumentOrthogonal(p1, p2, idx) {
  const laneX = Math.min(p1.x, p2.x) - 16 - (idx % 4) * 5;
  return [p1, { x: laneX, y: p1.y }, { x: laneX, y: p2.y }, p2];
}

const SVG_NS = "http://www.w3.org/2000/svg";

function createSvgEl(tag, attrs) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const k in attrs) el.setAttribute(k, attrs[k]);
  return el;
}

function createPlugBadgeGroup(x, y, label, style, cableId) {
  const w = Math.max(24, label.length * 6.4 + 9);
  const h = 14;
  const grp = createSvgEl("g", { class: "plug-badge-group plug-hit", "data-cable-id": cableId });
  grp.appendChild(createSvgEl("rect", {
    x: (x - w / 2).toFixed(1),
    y: (y - h / 2).toFixed(1),
    width: w.toFixed(1),
    height: h,
    rx: "7",
    fill: style.bg,
    stroke: style.border,
    class: "plug-badge-bg plug-hit",
    "data-cable-id": cableId
  }));
  const txt = createSvgEl("text", {
    x: x.toFixed(1),
    y: (y + 3).toFixed(1),
    "text-anchor": "middle",
    fill: style.text,
    class: "plug-badge-txt"
  });
  txt.textContent = label;
  grp.appendChild(txt);
  return grp;
}

function applyCableHoverClasses() {
  const hid = state.highlightedCableId;
  wsEl.classList.toggle("has-cable-hover", !!hid);
  const updateSvg = (svg) => {
    const groups = svg.querySelectorAll("[data-cable-id]");
    for (let i = 0; i < groups.length; i++) {
      groups[i].classList.toggle("is-hovered", groups[i].dataset.cableId === hid);
    }
  };
  updateSvg(boardCablesSvg);
  updateSvg(cablesSvg);
}

function getWireStrokeColor(cable) {
  if (cable.color === "red") return "#E5484D";
  if (cable.color === "blue") return "#2563EB";
  return "#1B1B1F";
}

function renderCables() {
  boardCablesSvg.innerHTML = "";
  cablesSvg.innerHTML = "";

  if (!state.cables.length) {
    wsEl.classList.remove("has-cable-hover");
    if (window.STESchematic) window.STESchematic.render();
    if (window.STEDiagnostics) window.STEDiagnostics.update();
    if (window.STELabs) window.STELabs.update();
    return;
  }

  const mode = state.cableDisplayMode;
  const isHybrid = mode === "hybrid";
  const wireOpacity = mode === "ghost" ? "0.24" : "0.96";
  const isDesktop = !window.__STE_IS_MOBILE && window.innerWidth > 820;

  const boardFrag = document.createDocumentFragment();
  const wsFrag = document.createDocumentFragment();

  const sockStackCount = {};
  const nextStackPos = (ep, pt) => {
    const count = sockStackCount[ep] || 0;
    sockStackCount[ep] = count + 1;
    return { x: pt.x + (count % 2) * 2, y: pt.y - count * 2, stackIdx: count };
  };

  for (let idx = 0; idx < state.cables.length; idx++) {
    const cable = state.cables[idx];
    const strokeCol = getWireStrokeColor(cable);
    const fromBoard = cable.from.startsWith("S:");
    const toBoard = cable.to.startsWith("S:");

    if (fromBoard && toBoard) {
      const a = state.socketCoords[cable.from];
      const b = state.socketCoords[cable.to];
      if (!a || !b) continue;

      const d = buildRoundedPolyPath(routeBoardToBoardOrthogonal(a, b, idx), 5);
      const wireGrp = createSvgEl("g", {
        class: "wire-group" + (isHybrid ? " hybrid-wire" : ""),
        "data-cable-id": cable.id
      });
      if (!isHybrid) wireGrp.style.opacity = wireOpacity;
      wireGrp.appendChild(createSvgEl("path", {
        d, fill: "none", stroke: "#FFFEFB", "stroke-width": "4.8", "stroke-linecap": "round"
      }));
      wireGrp.appendChild(createSvgEl("path", {
        d, fill: "none", stroke: strokeCol, "stroke-width": "2.6", "stroke-linecap": "round",
        class: "cable-hit wire-main", "data-cable-id": cable.id
      }));
      boardFrag.appendChild(wireGrp);

      [nextStackPos(cable.from, a), nextStackPos(cable.to, b)].forEach((pt) => {
        const plugGrp = createSvgEl("g", { class: "plug-node", "data-cable-id": cable.id });
        plugGrp.appendChild(createSvgEl("circle", {
          cx: pt.x.toFixed(1), cy: pt.y.toFixed(1), r: "5",
          fill: strokeCol, stroke: "#FFFEFB", "stroke-width": "1.6",
          class: "plug-hit", "data-cable-id": cable.id
        }));
        boardFrag.appendChild(plugGrp);
      });
      continue;
    }

    const boardEp = fromBoard ? cable.from : (toBoard ? cable.to : null);
    const instEp = !fromBoard ? cable.from : (!toBoard ? cable.to : null);

    if (boardEp && instEp) {
      const bMeta = state.socketCoords[boardEp];
      if (!bMeta) continue;
      const pBoard = nextStackPos(boardEp, bMeta);

      /* On mobile OR hybrid preview, also draw a clean gutter stub exiting toward the edge so tapping reveals the route */
      if (!isDesktop) {
        const ex = getExitGutterForSocket(bMeta, ((idx % 5) - 2) * 2);
        const edgeX = bMeta.col < 3 ? (state.guttersX[0] ?? 0) : (state.guttersX[state.guttersX.length - 1] ?? 300);
        const mobStubPts = [
          { x: bMeta.x, y: bMeta.y },
          { x: bMeta.x, y: ex.gy },
          { x: edgeX, y: ex.gy }
        ];
        const dStub = buildRoundedPolyPath(mobStubPts, 5);
        const wireGrp = createSvgEl("g", {
          class: "wire-group" + (isHybrid ? " hybrid-wire" : ""),
          "data-cable-id": cable.id
        });
        if (!isHybrid) wireGrp.style.opacity = wireOpacity;
        wireGrp.appendChild(createSvgEl("path", {
          d: dStub, fill: "none", stroke: "#FFFEFB", "stroke-width": "4.5", "stroke-linecap": "round"
        }));
        wireGrp.appendChild(createSvgEl("path", {
          d: dStub, fill: "none", stroke: strokeCol, "stroke-width": "2.6", "stroke-linecap": "round",
          class: "cable-hit wire-main", "data-cable-id": cable.id
        }));
        boardFrag.appendChild(wireGrp);
      } else {
        const wsB = state.wsSocketCoords[boardEp];
        const wsI = state.wsInstCoords[instEp];
        if (wsB && wsI) {
          const d = buildRoundedPolyPath(routeInstrumentToBoardOrthogonal(wsB, bMeta, wsI, idx), 6);
          const wireGrp = createSvgEl("g", {
            class: "wire-group" + (isHybrid ? " hybrid-wire" : ""),
            "data-cable-id": cable.id
          });
          if (!isHybrid) wireGrp.style.opacity = wireOpacity;
          wireGrp.appendChild(createSvgEl("path", {
            d, fill: "none", stroke: "#FFFEFB", "stroke-width": "4.8", "stroke-linecap": "round"
          }));
          wireGrp.appendChild(createSvgEl("path", {
            d, fill: "none", stroke: strokeCol, "stroke-width": "2.7", "stroke-linecap": "round",
            class: "cable-hit wire-main", "data-cable-id": cable.id
          }));
          wsFrag.appendChild(wireGrp);

          const instPlugGrp = createSvgEl("g", { class: "plug-node", "data-cable-id": cable.id });
          instPlugGrp.appendChild(createSvgEl("circle", {
            cx: wsI.x.toFixed(1), cy: wsI.y.toFixed(1), r: "5.2",
            fill: strokeCol, stroke: "#FFFEFB", "stroke-width": "1.6",
            class: "plug-hit", "data-cable-id": cable.id
          }));
          wsFrag.appendChild(instPlugGrp);
        }
      }

      const plugGrp = createSvgEl("g", { class: "plug-node", "data-cable-id": cable.id });
      plugGrp.appendChild(createSvgEl("circle", {
        cx: pBoard.x.toFixed(1), cy: pBoard.y.toFixed(1), r: isHybrid ? "4.6" : "4.2",
        fill: strokeCol, stroke: "#FFFEFB", "stroke-width": "1.4",
        class: "plug-hit", "data-cable-id": cable.id
      }));

      if (isHybrid) {
        const badgePos = placeBadgeAvoidingModules(pBoard, pBoard.stackIdx, bMeta);
        plugGrp.appendChild(createPlugBadgeGroup(badgePos.x, badgePos.y, formatJackShort(instEp), getJackBadgeStyle(instEp), cable.id));
      }
      boardFrag.appendChild(plugGrp);
    } else if (isDesktop) {
      const p1 = state.wsInstCoords[cable.from];
      const p2 = state.wsInstCoords[cable.to];
      if (!p1 || !p2) continue;

      const d = buildRoundedPolyPath(routeInstrumentToInstrumentOrthogonal(p1, p2, idx), 5);
      const wireGrp = createSvgEl("g", {
        class: "wire-group" + (isHybrid ? " hybrid-wire" : ""),
        "data-cable-id": cable.id
      });
      if (!isHybrid) wireGrp.style.opacity = wireOpacity;
      wireGrp.appendChild(createSvgEl("path", {
        d, fill: "none", stroke: "#FFFEFB", "stroke-width": "4.6", "stroke-linecap": "round"
      }));
      wireGrp.appendChild(createSvgEl("path", {
        d, fill: "none", stroke: strokeCol, "stroke-width": "2.6", "stroke-linecap": "round",
        class: "cable-hit wire-main", "data-cable-id": cable.id
      }));
      wsFrag.appendChild(wireGrp);

      [p1, p2].forEach((pt) => {
        const plugGrp = createSvgEl("g", { class: "plug-node", "data-cable-id": cable.id });
        plugGrp.appendChild(createSvgEl("circle", {
          cx: pt.x.toFixed(1), cy: pt.y.toFixed(1), r: "5",
          fill: strokeCol, stroke: "#FFFEFB", "stroke-width": "1.6",
          class: "plug-hit", "data-cable-id": cable.id
        }));
        wsFrag.appendChild(plugGrp);
      });
    }
  }

  boardCablesSvg.appendChild(boardFrag);
  cablesSvg.appendChild(wsFrag);
  applyCableHoverClasses();
  if (window.STESchematic) window.STESchematic.render();
  if (window.STEDiagnostics) window.STEDiagnostics.update();
  if (window.STELabs) window.STELabs.update();
}

function disconnectCableById(cableId) {
  const before = state.cables.length;
  state.cables = state.cables.filter(c => c.id !== cableId);
  if (state.cables.length !== before) {
    if (state.highlightedCableId === cableId) state.highlightedCableId = null;
    markTopologyDirty();
    renderCables();
    if (window.STESfx) window.STESfx.play("remove");
    commitHistory("débrancher cordon");
    showToast("Cordon débranché.");
  }
}

function attachCableSvgDelegation(svg) {
  svg.addEventListener("pointerover", (e) => {
    if (e.pointerType === "touch") return;
    const target = e.target.closest("[data-cable-id]");
    if (!target) return;
    const cid = target.dataset.cableId;
    if (state.highlightedCableId !== cid) {
      state.highlightedCableId = cid;
      applyCableHoverClasses();
    }
  });

  svg.addEventListener("pointerout", (e) => {
    if (e.pointerType === "touch") return;
    const target = e.target.closest("[data-cable-id]");
    if (!target) return;
    const rel = e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest("[data-cable-id]");
    if (rel && rel.dataset.cableId === target.dataset.cableId) return;
    state.highlightedCableId = null;
    applyCableHoverClasses();
  });

  svg.addEventListener("click", (e) => {
    const hit = e.target.closest("[data-cable-id]");
    if (!hit) return;
    e.stopPropagation();
    const cid = hit.dataset.cableId;
    const isPlug = hit.classList.contains("plug-hit");
    const isTouchOrMobileHybrid = isPlug && state.cableDisplayMode === "hybrid" && (window.__STE_IS_MOBILE || e.pointerType === "touch");

    if (isTouchOrMobileHybrid && state.highlightedCableId !== cid) {
      state.highlightedCableId = cid;
      applyCableHoverClasses();
      const cable = state.cables.find(c => c.id === cid);
      if (cable) showToast(`Cordon ${formatCableDescription(cable)} · touchez encore pour débrancher`);
      return;
    }
    disconnectCableById(cid);
  });

  svg.addEventListener("contextmenu", (e) => {
    const hit = e.target.closest("[data-cable-id]");
    if (!hit) return;
    e.preventDefault();
    e.stopPropagation();
    disconnectCableById(hit.dataset.cableId);
  });
}

attachCableSvgDelegation(boardCablesSvg);
attachCableSvgDelegation(cablesSvg);

wsEl.addEventListener("click", (e) => {
  if (state.highlightedCableId && !e.target.closest("[data-cable-id]")) {
    state.highlightedCableId = null;
    applyCableHoverClasses();
  }
});

/* Oscilloscope (délégué à js/scope.js — Cahier 4/5) */
function drawScope() {
  if (window.STEScope && typeof window.STEScope.draw === "function") {
    window.STEScope.draw();
  }
}

/* 60 FPS Simulation & Render Loop with DC Idle-Sleep */
let lastTickTs = 0;
let shouldKeepAnimating = false;

function tick(now = 0) {
  const minFrameMs = 15;
  if (!document.hidden && (now - lastTickTs >= minFrameMs)) {
    lastTickTs = now;
    const isDc = !state.psu.on || state.psu.wave === "dc";
    let hasReactive = false;
    for (let i = 0; i < state.modules.length; i++) {
      const t = state.modules[i].spec.type;
      if (t === "capacitor" || t === "capacitor_np" || t === "inductor") {
        hasReactive = true;
        break;
      }
    }
    const needSim = !isDc || hasReactive || state.topoDirty || state.simDirty || state.steadyFrames < 3;
    shouldKeepAnimating = needSim;

    if (needSim) {
      const SIM_DT = 0.0005; // pas physique fixe 0,5 ms (totalement découplé de timeMsDiv)
      const subSteps = window.__STE_IS_MOBILE ? 4 : 2;
      for (let s = 0; s < subSteps; s++) {
        state.simTime += SIM_DT;
        stepSimulation(SIM_DT);
      }
      state.simDirty = false;
      state.steadyFrames++;

      if (state.fuseBlownDirty) {
        state.fuseBlownDirty = false;
        if (window.STESfx) window.STESfx.play("fuse");
        renderPlacedModules();
        renderInspector();
      }

      const dmmFr = fmtFr(state.dmm.reading);
      if (dmmFr !== state.domCache.dmm) {
        state.domCache.dmm = dmmFr;
        dmmReadoutEl.textContent = dmmFr;
        if (mobDmmDisplayEl) mobDmmDisplayEl.textContent = dmmFr;
      }
      const dmmIdealFr = fmtFr(state.dmm.idealReading);
      if (dmmIdealFr !== state.domCache.dmmIdeal) {
        state.domCache.dmmIdeal = dmmIdealFr;
        dmmIdealReadoutEl.textContent = dmmIdealFr;
        if (mobDmmIdealDisplayEl) mobDmmIdealDisplayEl.textContent = dmmIdealFr;
      }
      if (dmmWarnEl) dmmWarnEl.hidden = !state.dmm.poweredWarn;

      const ma = state.psu.current * 1000;
      const psuTxt = Math.abs(ma) >= 1000
        ? fmtFr((ma / 1000).toFixed(2)) + " A"
        : fmtFr(ma.toFixed(1)) + " mA";
      if (psuTxt !== state.domCache.psuI) {
        state.domCache.psuI = psuTxt;
        psuCurrentVal.textContent = psuTxt;
      }

      const limLabel = formatCurrentLimit(state.psu.iLimit);
      const limTxt = state.psu.limiting ? `CC · Limite ${limLabel}` : `CV · ${limLabel} max`;
      if (limTxt !== state.domCache.psuLim) {
        state.domCache.psuLim = limTxt;
        psuLimitBadge.textContent = limTxt;
        psuLimitBadge.classList.toggle("is-cc", !!state.psu.limiting);
        syncPsuActiveVisibility();
      }

      /* Sync visual states (Repos / Actif / Défaut) on LEDs, Lamps and overloaded components */
      for (let i = 0; i < state.modules.length; i++) {
        const mod = state.modules[i];
        const entry = moduleElMap.get(mod.id);
        if (!entry) continue;
        const active = isModuleActiveState(mod);
        entry.root.classList.toggle("is-active", active);
        entry.root.classList.toggle("overloaded", !!mod.overloaded);
        if (mod.spec.type === "buzzer") entry.root.classList.toggle("buzzer-active", active);
        if (mod.spec.type === "motor") {
          const spin = getMotorSpinInfo(mod);
          entry.root.classList.toggle("motor-fwd", spin.dir > 0);
          entry.root.classList.toggle("motor-rev", spin.dir < 0);
          if (spin.dir !== 0) entry.root.style.setProperty("--motor-dur", spin.dur + "s");
          else entry.root.style.removeProperty("--motor-dur");
          if (spin.dir !== mod._lastMotorDir || spin.rpm !== mod._lastMotorRpm || active !== mod._lastActive) {
            mod._lastMotorDir = spin.dir;
            mod._lastMotorRpm = spin.rpm;
            mod._lastActive = active;
            entry.root.innerHTML = buildModuleVisualHtml(mod.spec, mod.rot, mod.closed, computeModuleGlow(mod), mod.blown, getModuleStateSubText(mod), !!mod.overloaded);
            entry.subEl = entry.root.querySelector(".ste-plate-sub");
          }
        } else if (mod.spec.type === "bridge" || mod.spec.type === "npn" || mod.spec.type === "pnp" || mod.spec.type === "relay" || mod.spec.type === "mosfet" || mod.spec.type === "transformer" || mod.spec.type === "opamp" || mod.spec.type === "ne555") {
          const isRel = mod.spec.type === "relay";
          const subEl = entry.subEl;
          const subInfo = getModuleStateSubText(mod);
          if (subEl && subEl.textContent !== subInfo.text) {
            subEl.textContent = subInfo.text;
            subEl.className = "ste-plate-sub " + subInfo.cls;
          }
          if (active !== mod._lastActive) {
            mod._lastActive = active;
            if (entry.svgEl) {
              entry.svgEl.outerHTML = getSymbolSvg({ ...mod.spec, closed: isRel ? !!mod.energized : mod.closed, glow: computeModuleGlow(mod), overloaded: !!mod.overloaded }, false);
              entry.svgEl = entry.root.querySelector("svg");
            }
          }
          const tags = entry.pinTags;
          if (tags) {
            for (let p = 0; p < tags.length; p++) {
              const pn = tags[p].dataset.pin;
              const isActPin = mod.spec.type === "bridge"
                ? (active && (pn === "+" || pn === "−" || (mod.lastPinI && Math.abs(mod.lastPinI[pn] || 0) > 1e-4)))
                : (isRel
                  ? ((pn === "C1" || pn === "C2") ? Math.abs(mod.lastCoilV || 0) >= 0.5 : (pn === "COM" || pn === (mod.energized ? "NO" : "NC")))
                  : (mod.spec.type === "opamp"
                    ? (active && (pn === "OUT" || pn === "V+" || pn === "V−"))
                    : (mod.spec.type === "ne555"
                      ? (mod.powered && (pn === "VCC" || pn === "GND" || (pn === "OUT" && mod.ffQ) || (pn === "DIS" && !mod.ffQ)))
                      : active)));
              tags[p].classList.toggle("is-active-pin", !!isActPin);
            }
          }
        } else if (mod.spec.type === "led" || mod.spec.type === "lamp" || mod.spec.type === "buzzer" || mod.spec.type === "photodiode") {
          const glow = computeModuleGlow(mod);
          const lit = glow > 0.08;
          const glowQ = Math.round(glow * 10);
          const subInfo = getModuleStateSubText(mod);
          const ov = !!mod.overloaded;
          if (lit !== mod._lastLit || active !== mod._lastActive || glowQ !== mod._lastGlowQ || subInfo.text !== mod._lastSubText || ov !== mod._lastOv) {
            mod._lastLit = lit;
            mod._lastActive = active;
            mod._lastGlowQ = glowQ;
            mod._lastSubText = subInfo.text;
            mod._lastOv = ov;
            entry.root.innerHTML = buildModuleVisualHtml(mod.spec, mod.rot, mod.closed, glow, mod.blown, subInfo, ov);
            entry.subEl = entry.root.querySelector(".ste-plate-sub");
          }
        }
      }
      syncBuzzerAudio();
      syncContinuityBeep();

      if (state.selectedModuleId && _inspRefs && _inspRefs.modId === state.selectedModuleId) {
        const mod = state.modules.find(m => m.id === state.selectedModuleId);
        if (mod) {
          const r = _inspRefs;
          const vStr = fmtFr((mod.lastV || 0).toFixed(2)) + " V";
          const iStr = formatModuleCurrent(mod.lastI);
          const pStr = formatModulePower(mod.lastP);
          if (r.vEl && vStr !== r.lastV) { r.lastV = vStr; r.vEl.textContent = vStr; }
          if (r.iEl && iStr !== r.lastI) { r.lastI = iStr; r.iEl.textContent = iStr; }
          if (r.pEl && pStr !== r.lastP) { r.lastP = pStr; r.pEl.textContent = pStr; }
          const ovNow = !!mod.overloaded;
          if (r.pCard && ovNow !== r.lastOv) { r.lastOv = ovNow; r.pCard.classList.toggle("is-fault", ovNow); }
          if (r.pinChips && mod.lastPinV) {
            const chips = r.pinChips;
            for (let c = 0; c < chips.length; c++) {
              const pn = chips[c].dataset.pin;
              if (Number.isFinite(mod.lastPinV[pn])) {
                const pTxt = `${pn} : ${fmtFr(mod.lastPinV[pn].toFixed(2))} V`;
                if (chips[c].textContent !== pTxt) chips[c].textContent = pTxt;
              }
              if (mod.spec.type === "relay") {
                const isAct = (pn === "C1" || pn === "C2") ? Math.abs(mod.lastCoilV || 0) >= 0.5 : (pn === "COM" || pn === (mod.energized ? "NO" : "NC"));
                chips[c].classList.toggle("is-active", !!isAct);
              }
            }
          }
          if ((mod.spec.type === "bridge" || mod.spec.type === "npn" || mod.spec.type === "pnp" || mod.spec.type === "relay" || mod.spec.type === "mosfet" || mod.spec.type === "transformer" || mod.spec.type === "opamp" || mod.spec.type === "ne555" || mod.spec.type === "motor") && r.valEl) {
            const nextVal = getModuleValueText(mod);
            if (nextVal !== r.lastVal) { r.lastVal = nextVal; r.valEl.textContent = nextVal; }
          }
          if (mod.spec.type === "motor" && r.symEl) {
            const spin = getMotorSpinInfo(mod);
            r.symEl.classList.toggle("motor-fwd", spin.dir > 0);
            r.symEl.classList.toggle("motor-rev", spin.dir < 0);
            if (spin.dir !== 0) r.symEl.style.setProperty("--motor-dur", spin.dur + "s");
            else r.symEl.style.removeProperty("--motor-dur");
          }
          if (r.stEl) {
            const isActive = isModuleActiveState(mod);
            const isFault = !!mod.blown || ovNow;
            const nextLabel = mod.blown ? "Grillé" : (ovNow ? "Surcharge" : (isActive ? "Actif" : "Repos"));
            const glowNow = computeModuleGlow(mod);
            const glowQ = Math.round(glowNow * 10);
            const stateChanged = r.stEl.textContent !== nextLabel;
            const glowChanged = (mod.spec.type === "lamp" || mod.spec.type === "led") && glowQ !== r.lastGlowQ;
            if (stateChanged) {
              r.stEl.textContent = nextLabel;
              r.stEl.className = "insp-state-chip" + (isFault ? " is-fault" : (isActive ? " is-active" : ""));
            }
            if ((stateChanged || glowChanged) && r.symEl && (mod.spec.type === "led" || mod.spec.type === "lamp" || mod.spec.type === "buzzer" || mod.spec.type === "photodiode" || mod.spec.type === "motor" || mod.spec.type === "fuse" || mod.spec.type === "bridge" || mod.spec.type === "npn" || mod.spec.type === "pnp" || mod.spec.type === "relay" || mod.spec.type === "mosfet" || mod.spec.type === "transformer" || mod.spec.type === "opamp" || mod.spec.type === "ne555")) {
              r.lastGlowQ = glowQ;
              r.symEl.innerHTML = getSymbolSvg({ ...mod.spec, closed: mod.spec.type === "relay" ? !!mod.energized : mod.closed, glow: glowNow, blown: !!mod.blown, overloaded: ovNow }, false);
            }
          }
        }
      }

      const scopeVisible = !window.__STE_IS_MOBILE || document.body.dataset.mobTab === "instruments";
      if (scopeVisible) {
        drawScope();
      }
      if (window.STESchematic) window.STESchematic.syncLive();
      if (window.STEDiagnostics) window.STEDiagnostics.update();
      if (window.STELabs) window.STELabs.update();
    }
  }

  if (document.hidden) {
    _sleepTimer = window.setTimeout(() => { _sleepTimer = 0; requestAnimationFrame(tick); }, 1000);
  } else if (shouldKeepAnimating) {
    _sleepTimer = 0;
    requestAnimationFrame(tick);
  } else {
    _sleepTimer = window.setTimeout(() => { _sleepTimer = 0; requestAnimationFrame(tick); }, window.__STE_IS_MOBILE ? 240 : 350);
  }
}

/* Instrument & Toolbar Event Handlers */
function resetInstrumentBuffers() {
  state.scope.tBuf = [];
  state.scope.ch1Buf = [];
  state.scope.ch2Buf = [];
  state.dmm.vBuf = [];
  state.dmm.tBuf = [];
  if (window.STEScope && typeof window.STEScope.resetHold === "function") {
    window.STEScope.resetHold();
  }
}

function clearDmmRmsBuffer() {
  state.dmm.vBuf = [];
  state.dmm.tBuf = [];
}

function syncPsuLimitUi() {
  const lim = Math.max(0.01, Math.min(1.0, Number.isFinite(state.psu.iLimit) ? state.psu.iLimit : 1.0));
  state.psu.iLimit = lim;
  if (psuLimitSlider) psuLimitSlider.value = Math.round(lim * 1000);
  if (psuLimitVal) psuLimitVal.textContent = formatCurrentLimit(lim);
  for (let i = 0; i < psuLimPresetBtns.length; i++) {
    const v = parseFloat(psuLimPresetBtns[i].dataset.psuLim);
    psuLimPresetBtns[i].classList.toggle("active", Math.abs(v - lim) < 0.002);
  }
}

function syncPsuPowerButtons() {
  psuPowerBtn.textContent = state.psu.on ? "ON" : "OFF";
  psuPowerBtn.classList.toggle("active", state.psu.on);
  if (mobPsuBtn) {
    mobPsuBtn.textContent = state.psu.on ? "Alim ON" : "Alim OFF";
    mobPsuBtn.classList.toggle("active", state.psu.on);
  }
}

psuPowerBtn.addEventListener("click", () => {
  state.psu.on = !state.psu.on;
  if (window.STESfx) window.STESfx.play("switch", state.psu.on);
  syncPsuPowerButtons();
  clearDmmRmsBuffer();
  markTopologyDirty();
  syncContinuityBeep();
  if (window.STESchematic) window.STESchematic.render();
  commitHistory(state.psu.on ? "allumer alimentation" : "couper alimentation");
});

if (mobPsuBtn) {
  mobPsuBtn.addEventListener("click", () => {
    state.psu.on = !state.psu.on;
    if (window.STESfx) window.STESfx.play("switch", state.psu.on);
    syncPsuPowerButtons();
    clearDmmRmsBuffer();
    markTopologyDirty();
    syncContinuityBeep();
    if (window.STESchematic) window.STESchematic.render();
    commitHistory(state.psu.on ? "allumer alimentation" : "couper alimentation");
  });
}

for (let i = 0; i < psuWaveBtns.length; i++) {
  psuWaveBtns[i].addEventListener("click", (e) => {
    const btn = e.currentTarget;
    for (let j = 0; j < psuWaveBtns.length; j++) psuWaveBtns[j].classList.remove("active");
    btn.classList.add("active");
    state.psu.wave = btn.dataset.wave;
    if (window.STESfx) window.STESfx.play("click");
    resetInstrumentBuffers();
    markSimDirty();
    psuFreqRow.style.display = state.psu.wave === "dc" ? "none" : "flex";
    psuVoltLabel.textContent = state.psu.wave === "dc" ? "Tension" : "Amplitude";
    syncPsuActiveVisibility();
    if (window.STESchematic) window.STESchematic.render();
    commitHistory("changer forme d'onde");
  });
}

psuVoltSlider.addEventListener("input", (e) => {
  state.psu.voltage = parseFloat(e.target.value);
  clearDmmRmsBuffer();
  markSimDirty();
  psuVoltVal.textContent = fmtFr(state.psu.voltage.toFixed(1)) + " V";
});
psuVoltSlider.addEventListener("change", () => commitHistory("régler tension"));

psuFreqSlider.addEventListener("input", (e) => {
  state.psu.freq = parseInt(e.target.value, 10);
  resetInstrumentBuffers();
  markSimDirty();
  psuFreqVal.textContent = state.psu.freq + " Hz";
});
psuFreqSlider.addEventListener("change", () => commitHistory("régler fréquence"));

if (psuLimitSlider) {
  psuLimitSlider.addEventListener("input", (e) => {
    state.psu.iLimit = Math.max(0.01, Math.min(1.0, parseInt(e.target.value, 10) / 1000));
    syncPsuLimitUi();
    markSimDirty();
  });
  psuLimitSlider.addEventListener("change", () => commitHistory("régler limite de courant"));
}

for (let i = 0; i < psuLimPresetBtns.length; i++) {
  psuLimPresetBtns[i].addEventListener("click", (e) => {
    const lim = parseFloat(e.currentTarget.dataset.psuLim);
    if (!Number.isFinite(lim)) return;
    state.psu.iLimit = Math.max(0.01, Math.min(1.0, lim));
    syncPsuLimitUi();
    markSimDirty();
    commitHistory("régler limite de courant");
  });
}

const subMap = {
  VDC: "Réel (10 MΩ)",
  VAC: "Réel AC RMS (10 MΩ)",
  mA: "Réel (0,1 Ω)",
  OHM: "Réel (Alim OFF)",
  DIODE: "Test diode (1 mA)",
  CONT: "Continuité (< 30 Ω)",
  CAP: "Capacimètre (Alim OFF)"
};
for (let i = 0; i < dmmModeBtns.length; i++) {
  dmmModeBtns[i].addEventListener("click", (e) => {
    const btn = e.currentTarget;
    for (let j = 0; j < dmmModeBtns.length; j++) dmmModeBtns[j].classList.remove("active");
    btn.classList.add("active");
    state.dmm.mode = btn.dataset.mode;
    if (window.STESfx) window.STESfx.play("click");
    dmmSubEl.textContent = subMap[state.dmm.mode] || "";
    clearDmmRmsBuffer();
    markTopologyDirty();
    syncContinuityBeep();
    commitHistory("changer mode multimètre");
  });
}

if (dmmBeepBtn) {
  dmmBeepBtn.addEventListener("click", () => {
    state.dmm.beepEnabled = !state.dmm.beepEnabled;
    if (window.STESfx) window.STESfx.play("switch", state.dmm.beepEnabled);
    dmmBeepBtn.textContent = state.dmm.beepEnabled ? "Bip ON" : "Bip OFF";
    dmmBeepBtn.classList.toggle("active", state.dmm.beepEnabled);
    dmmBeepBtn.setAttribute("aria-pressed", String(state.dmm.beepEnabled));
    syncContinuityBeep();
  });
}

scopeRunBtn.addEventListener("click", () => {
  state.scope.run = !state.scope.run;
  if (window.STESfx) window.STESfx.play("switch", state.scope.run);
  markSimDirty();
  scopeRunBtn.textContent = state.scope.run ? "RUN" : "PAUSE";
  scopeRunBtn.classList.toggle("active", state.scope.run);
  commitHistory(state.scope.run ? "lancer oscilloscope" : "pause oscilloscope");
});

scopeTimeSlider.addEventListener("input", (e) => {
  state.scope.timeMsDiv = parseInt(e.target.value, 10);
  scopeTimeVal.textContent = state.scope.timeMsDiv + " ms/d";
  if (!window.__STE_IS_MOBILE || document.body.dataset.mobTab === "instruments") drawScope();
});
scopeTimeSlider.addEventListener("change", () => commitHistory("régler base de temps"));

scopeGainSlider.addEventListener("input", (e) => {
  state.scope.gainVDiv = parseInt(e.target.value, 10);
  scopeGainVal.textContent = state.scope.gainVDiv + " V/div";
  if (!window.__STE_IS_MOBILE || document.body.dataset.mobTab === "instruments") drawScope();
});
scopeGainSlider.addEventListener("change", () => commitHistory("régler calibre"));

function doFlipBoard() {
  syncActiveBoardToStore();
  state.face = state.face === "squares" ? "cross" : "squares";
  loadBoardFromStore(state.face);
  state.selectedModuleId = null;
  state.highlightedCableId = null;
  state.pendingCableStart = null;
  state.armedSpec = null;
  clearArmedLibHighlight();
  clearCableStartHighlight();
  resetInstrumentBuffers();
  markTopologyDirty();
  if (window.STESfx) window.STESfx.play("flip");
  renderBoard();
  renderInspector();
  commitHistory("retourner platine");
  showToast(state.face === "squares" ? "Face A affichée (24 carrés)." : "Face B affichée (24 croix).");
}

flipBoardBtn.addEventListener("click", doFlipBoard);
if (mobHeaderFlipBtn) mobHeaderFlipBtn.addEventListener("click", doFlipBoard);

if (mobHeaderMenuBtn) {
  mobHeaderMenuBtn.addEventListener("click", () => {
    const next = document.body.dataset.mobTab === "tools" ? "board" : "tools";
    setMobileTab(next, true);
  });
}

if (undoBtn) undoBtn.addEventListener("click", undo);
if (redoBtn) redoBtn.addEventListener("click", redo);
if (mobUndoBtn) mobUndoBtn.addEventListener("click", undo);
if (mobRedoBtn) mobRedoBtn.addEventListener("click", redo);

clearBoardBtn.addEventListener("click", () => {
  if (!state.modules.length && !state.cables.length) return;
  state.modules = [];
  state.cables = [];
  state.boards[state.face] = { modules: [], cables: [] };
  state.selectedModuleId = null;
  state.highlightedCableId = null;
  if (window.STESfx) window.STESfx.play("remove");
  resetInstrumentBuffers();
  markTopologyDirty();
  renderPlacedModules();
  renderAvailableSlots();
  renderCables();
  renderInspector();
  commitHistory("vider platine");
  showToast(state.face === "squares" ? "Face A vidée." : "Face B vidée.");
});

/* Presets */
function loadPreset(name, recordHistory = true) {
  if (!name) return;
  syncActiveBoardToStore();
  state.face = "squares";
  state.modules = [];
  state.cables = [];
  state.selectedModuleId = null;
  state.highlightedCableId = null;
  resetInstrumentBuffers();

  const addMod = (spec, sockA, sockB, rot = 0) => {
    state.modules.push({
      id: "M" + state.nextId++,
      spec: { ...spec },
      sockA,
      sockB,
      rot,
      closed: spec.closed !== undefined ? spec.closed : true,
      ratio: spec.ratio !== undefined ? spec.ratio : 0.5,
      light: spec.light !== undefined ? spec.light : 0.5,
      temp: spec.temp !== undefined ? spec.temp : 25,
      blown: false,
      iL: 0,
      vCap: 0,
      lastI: 0,
      lastV: 0,
      lastP: 0,
      overloaded: false,
      _lastLit: false
    });
  };
  const addCable = (from, to, color) => state.cables.push({ id: "C" + state.nextId++, from, to, color });

  if (name === "divider") {
    state.psu.on = true; state.psu.wave = "dc"; state.psu.voltage = 10.0;
    addMod({ type: "resistor", label: "1 kΩ", sub: "2 W", value: 1000, power: 2 }, "S:7:1:2", "S:8:1:0", 0);
    addMod({ type: "resistor", label: "1 kΩ", sub: "2 W", value: 1000, power: 2 }, "S:8:1:2", "S:9:1:0", 0);
    addCable("J:PSU+", "S:7:0:1", "red");
    addCable("J:PSU-", "S:9:2:1", "black");
    addCable("J:DMM+", "S:8:0:1", "red");
    addCable("J:DMM-", "S:9:2:0", "black");
    addCable("J:OSC_CH1", "S:7:0:2", "blue");
    addCable("J:OSC_CH2", "S:8:2:1", "blue");
    addCable("J:OSC_GND", "J:PSU-", "black");
  } else if (name === "parallel") {
    state.psu.on = true; state.psu.wave = "dc"; state.psu.voltage = 9.0;
    addMod({ type: "resistor", label: "1 kΩ", sub: "2 W", value: 1000, power: 2 }, "S:7:1:2", "S:8:1:0", 0);
    addMod({ type: "resistor", label: "470 Ω", sub: "2 W", value: 470, power: 2 }, "S:7:2:2", "S:8:2:0", 0);
    addCable("J:PSU+", "S:7:0:1", "red");
    addCable("J:PSU-", "S:8:0:1", "black");
    addCable("J:DMM+", "S:7:0:2", "red");
    addCable("J:DMM-", "S:8:0:2", "black");
  } else if (name === "mixed_r_par") {
    state.psu.on = true; state.psu.wave = "dc"; state.psu.voltage = 9.0;
    addMod({ type: "resistor", label: "100 Ω", sub: "2 W", value: 100, power: 2 }, "S:7:1:2", "S:8:1:0", 0);
    addMod({ type: "resistor", label: "470 Ω", sub: "2 W", value: 470, power: 2 }, "S:8:1:2", "S:9:1:0", 0);
    addMod({ type: "resistor", label: "1 kΩ", sub: "2 W", value: 1000, power: 2 }, "S:8:2:2", "S:9:2:0", 0);
    addCable("J:PSU+", "S:7:0:1", "red");
    addCable("J:PSU-", "S:9:0:1", "black");
    addCable("J:DMM+", "S:8:0:1", "red");
    addCable("J:DMM-", "S:9:0:2", "black");
  } else if (name === "zener") {
    state.psu.on = true; state.psu.wave = "dc"; state.psu.voltage = 12.0;
    addMod({ type: "resistor", label: "470 Ω", sub: "2 W", value: 470, power: 2 }, "S:7:1:2", "S:8:1:0", 0);
    addMod({ type: "zener", label: "ZPD 6.2", sub: "Zener 6,2 V", vz: 6.2, vf: 0.7 }, "S:14:0:1", "S:8:2:1", 270);
    addMod({ type: "resistor", label: "3,3 kΩ", sub: "2 W", value: 3300, power: 2 }, "S:9:2:1", "S:15:0:1", 90);
    addMod({ type: "jumper", label: "Cavalier blanc", sub: "Pont R ≈ 0 Ω", value: 0.01 }, "S:8:1:2", "S:9:1:0", 0);
    addMod({ type: "jumper", label: "Cavalier blanc", sub: "Pont R ≈ 0 Ω", value: 0.01 }, "S:14:1:2", "S:15:1:0", 0);
    addCable("J:PSU+", "S:7:0:1", "red");
    addCable("J:PSU-", "S:14:2:1", "black");
    addCable("J:DMM+", "S:8:0:1", "red");
    addCable("J:DMM-", "S:14:2:0", "black");
  } else if (name === "rectifier") {
    state.psu.on = true; state.psu.wave = "sine"; state.psu.voltage = 10.0; state.psu.freq = 20;
    addMod({ type: "diode", label: "1N4007", sub: "Diode 0,7 V", vf: 0.7 }, "S:7:1:2", "S:8:1:0", 0);
    addMod({ type: "capacitor", label: "470 µF", sub: "16 V polarisé", value: 470e-6, maxV: 16 }, "S:8:2:1", "S:14:0:1", 90);
    addMod({ type: "resistor", label: "1 kΩ", sub: "2 W", value: 1000, power: 2 }, "S:9:2:1", "S:15:0:1", 90);
    addMod({ type: "jumper", label: "Cavalier blanc", sub: "Pont R ≈ 0 Ω", value: 0.01 }, "S:8:1:2", "S:9:1:0", 0);
    addMod({ type: "jumper", label: "Cavalier blanc", sub: "Pont R ≈ 0 Ω", value: 0.01 }, "S:14:1:2", "S:15:1:0", 0);
    addCable("J:PSU+", "S:7:0:1", "red");
    addCable("J:PSU-", "S:14:2:1", "black");
    addCable("J:OSC_CH1", "S:7:0:2", "blue");
    addCable("J:OSC_CH2", "S:8:0:1", "red");
    addCable("J:OSC_GND", "J:PSU-", "black");
    addCable("J:DMM+", "S:9:0:1", "red");
    addCable("J:DMM-", "S:15:2:1", "black");
  } else if (name === "led_pot") {
    state.psu.on = true; state.psu.wave = "dc"; state.psu.voltage = 9.0;
    addMod({ type: "resistor", label: "330 Ω", sub: "2 W", value: 330, power: 2 }, "S:7:1:2", "S:8:1:0", 0);
    addMod({ type: "pot", label: "Potentiomètre", sub: "1 kΩ réglable", maxR: 1000, ratio: 0.25 }, "S:8:1:2", "S:9:1:0", 0);
    addMod({ type: "led", label: "DEL Rouge", sub: "Vf ≈ 1,8 V", color: "red", vf: 1.8 }, "S:9:2:1", "S:15:0:1", 90);
    addMod({ type: "switch", label: "Interrupteur", sub: "À bascule", value: 0, closed: true }, "S:15:1:0", "S:14:1:2", 180);
    addCable("J:PSU+", "S:7:0:1", "red");
    addCable("J:PSU-", "S:14:2:1", "black");
    addCable("J:DMM+", "S:9:2:2", "red");
    addCable("J:DMM-", "S:15:0:2", "black");
  } else if (name === "lamp_switch") {
    state.psu.on = true; state.psu.wave = "dc"; state.psu.voltage = 6.0;
    addMod({ type: "switch", label: "Interrupteur", sub: "À bascule", value: 0, closed: true }, "S:7:1:2", "S:8:1:0", 0);
    addMod({ type: "lamp", label: "Lampe 6 V", sub: "0,3 A · 20 Ω", vNom: 6, iNom: 0.3, rCold: 4, rHot: 20, power: 1.8 }, "S:8:1:2", "S:9:1:0", 0);
    addCable("J:PSU+", "S:7:0:1", "red");
    addCable("J:PSU-", "S:9:2:1", "black");
    addCable("J:DMM+", "S:8:2:1", "red");
    addCable("J:DMM-", "S:9:2:0", "black");
  } else if (name === "rlc_serie") {
    state.psu.on = true; state.psu.wave = "sine"; state.psu.voltage = 10.0; state.psu.freq = 35;
    addMod({ type: "resistor", label: "100 Ω", sub: "2 W", value: 100, power: 2 }, "S:7:1:2", "S:8:1:0", 0);
    addMod({ type: "inductor", label: "100 mH", sub: "Bobine · 5 Ω", value: 100e-3, rSeries: 5.0 }, "S:8:1:2", "S:9:1:0", 0);
    addMod({ type: "capacitor_np", label: "10 µF", sub: "Non polarisé", value: 10e-6, maxV: 63 }, "S:9:2:1", "S:15:0:1", 90);
    addCable("J:PSU+", "S:7:0:1", "red");
    addCable("J:PSU-", "S:15:2:1", "black");
    addCable("J:OSC_CH1", "S:7:0:2", "blue");
    addCable("J:OSC_CH2", "S:9:2:2", "blue");
    addCable("J:OSC_GND", "J:PSU-", "black");
    addCable("J:DMM+", "S:9:2:0", "red");
    addCable("J:DMM-", "S:15:2:0", "black");
  }

  syncPsuPowerButtons();
  syncPsuLimitUi();
  psuVoltSlider.value = state.psu.voltage;
  psuVoltVal.textContent = fmtFr(state.psu.voltage.toFixed(1)) + " V";
  psuFreqSlider.value = state.psu.freq;
  psuFreqVal.textContent = state.psu.freq + " Hz";
  psuFreqRow.style.display = state.psu.wave === "dc" ? "none" : "flex";
  psuVoltLabel.textContent = state.psu.wave === "dc" ? "Tension" : "Amplitude";
  for (let i = 0; i < psuWaveBtns.length; i++) {
    psuWaveBtns[i].classList.toggle("active", psuWaveBtns[i].dataset.wave === state.psu.wave);
  }

  syncActiveBoardToStore();
  markTopologyDirty();
  renderBoard();
  renderInspector();
  if (recordHistory) commitHistory("charger montage");
}

presetSelect.addEventListener("change", (e) => {
  const val = e.target.value;
  loadPreset(val, true);
  if (val && window.STESfx) window.STESfx.play(val === "empty" ? "remove" : "place");
  if (window.__STE_IS_MOBILE && val) setMobileTab("board", false);
});

/* Resize, Orientation, Mobile Tabs & Stepped Zoom */
window.addEventListener("resize", () => {
  const shouldMob = window.innerWidth <= 820;
  if (shouldMob !== window.__STE_IS_MOBILE && !window.__STE_FORCED_VIEW) {
    window.__STE_IS_MOBILE = shouldMob;
    syncToolbarSlot();
  }
  syncHeaderOffset();
  scheduleGeometrySync(true);
}, { passive: true });
window.addEventListener("orientationchange", () => {
  syncHeaderOffset();
  scheduleGeometrySync(true);
}, { passive: true });

for (let i = 0; i < mobTabBtns.length; i++) {
  mobTabBtns[i].addEventListener("click", (e) => setMobileTab(e.currentTarget.dataset.tab, true));
}

function applyZoomState(fit) {
  if (!boardViewport) return;
  boardViewport.classList.toggle("fit-view", fit);
  if (fit) {
    boardViewport.scrollLeft = 0;
  } else {
    boardViewport.style.setProperty("--board-zoom-w", ZOOM_STEPS[state.zoomIdx] + "px");
  }
  if (mobZoomFitBtn) mobZoomFitBtn.classList.toggle("active", fit);
  scheduleGeometrySync(true);
}

if (mobZoomFitBtn) {
  mobZoomFitBtn.addEventListener("click", () => applyZoomState(true));
}
if (mobZoomInBtn) {
  mobZoomInBtn.addEventListener("click", () => {
    if (boardViewport.classList.contains("fit-view")) {
      state.zoomIdx = 1;
    } else {
      state.zoomIdx = Math.min(ZOOM_STEPS.length - 1, state.zoomIdx + 1);
    }
    applyZoomState(false);
  });
}
if (mobZoomOutBtn) {
  mobZoomOutBtn.addEventListener("click", () => {
    if (boardViewport.classList.contains("fit-view")) return;
    if (state.zoomIdx <= 0) {
      applyZoomState(true);
    } else {
      state.zoomIdx -= 1;
      applyZoomState(false);
    }
  });
}

function toggleViewMode() {
  window.__STE_FORCED_VIEW = true;
  const nextMobile = !window.__STE_IS_MOBILE;
  window.__STE_IS_MOBILE = nextMobile;
  document.documentElement.classList.toggle("ste-mobile", nextMobile);
  const deskSheet = document.getElementById("desktopStylesheet");
  const mobSheet = document.getElementById("mobileStylesheet");
  if (deskSheet) deskSheet.media = nextMobile ? "not all" : "all";
  if (mobSheet) mobSheet.media = nextMobile ? "all" : "not all";
  syncToolbarSlot();
  if (nextMobile) {
    setMobileTab("board", false);
    applyZoomState(true);
  } else {
    document.body.dataset.mobTab = "board";
  }
  if (window.STESfx) window.STESfx.play("click");
  if (viewModeBtn) viewModeBtn.textContent = nextMobile ? "Vue PC" : "Vue mobile";
  if (mobHeaderBackPcBtn) mobHeaderBackPcBtn.hidden = !(window.__STE_FORCED_VIEW && nextMobile);
  setTimeout(() => {
    syncHeaderOffset();
    scheduleGeometrySync(true);
  }, 60);
}

if (viewModeBtn) {
  viewModeBtn.textContent = window.__STE_IS_MOBILE ? "Vue PC" : "Vue mobile";
  viewModeBtn.addEventListener("click", toggleViewMode);
}
if (mobHeaderBackPcBtn) {
  mobHeaderBackPcBtn.addEventListener("click", toggleViewMode);
}

/* Boot */
initPaperGrainTile();
if (window.STEScope && typeof window.STEScope.init === "function") {
  window.STEScope.init(state.scope);
}
syncToolbarSlot();
updateCableVisSeg();
applyUiMode(state.uiMode, false);
renderQuickModules();
renderBoard();
const hashRes = window.STEShare ? window.STEShare.tryLoadFromHash() : { found: false, ok: false };
if (hashRes.found && hashRes.ok) {
  if (window.STEStorage && typeof window.STEStorage.preparePendingRestore === "function") {
    window.STEStorage.preparePendingRestore(false);
  }
  showToast("Montage chargé depuis le lien partagé.");
} else {
  if (hashRes.found && !hashRes.ok) {
    showToast(`Lien partagé invalide : ${hashRes.error}`);
  }
  state.boards.squares = { modules: [], cables: [] };
  state.boards.cross = { modules: [], cables: [] };
  loadPreset("empty", false);
  if (window.STEStorage && typeof window.STEStorage.preparePendingRestore === "function") {
    window.STEStorage.preparePendingRestore(true);
  }
}
syncPsuActiveVisibility();
syncHeaderOffset();
initHistory();
if (window.__STE_IS_MOBILE && mobZoomFitBtn) mobZoomFitBtn.classList.add("active");
if (window.STELoader && typeof window.STELoader.markReady === "function") {
  window.STELoader.markReady("board");
}
requestAnimationFrame(tick);
