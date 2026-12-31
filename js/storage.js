"use strict";

/* ==========================================================================
   STE-Lab — Sauvegarde locale (auto-save versionné + montages nommés)
   Ne stocke jamais les tampons de l'oscilloscope ni les caches de calcul.
   Aucun dialog natif (alert/confirm/prompt) : tout passe par la modale inline.
   ========================================================================== */

(function () {
  const SCHEMA_VERSION = 2;
  const AUTO_KEY = "ste-lab:autosave:v1";
  const SAVED_KEY = "ste-lab:saved:v1";

  let _autoTimer = 0;
  let _editingId = null;
  let _confirmDeleteId = null;
  let _pendingRestore = null;
  let _resumeBtnVisible = false;

  function safeGet(key) {
    try {
      return window.localStorage ? window.localStorage.getItem(key) : null;
    } catch (_err) {
      return null;
    }
  }

  function safeSet(key, val) {
    try {
      if (!window.localStorage) return false;
      window.localStorage.setItem(key, val);
      return true;
    } catch (_err) {
      return false;
    }
  }

  function sanitizeModules(rawModules) {
    if (!Array.isArray(rawModules)) return [];
    const cleanMods = [];
    for (let i = 0; i < rawModules.length; i++) {
      const m = rawModules[i];
      if (!m || typeof m !== "object" || typeof m.id !== "string" || !m.spec || typeof m.spec !== "object") continue;
      const hasPins = m.pins && typeof m.pins === "object" && !Array.isArray(m.pins);
      let cleanPins = null;
      if (hasPins) {
        cleanPins = {};
        for (const k in m.pins) {
          if (typeof m.pins[k] === "string") cleanPins[k] = m.pins[k];
        }
      }
      const cleanSockA = typeof m.sockA === "string" ? m.sockA : (cleanPins ? Object.values(cleanPins)[0] : null);
      const cleanSockB = typeof m.sockB === "string" ? m.sockB : (cleanPins ? Object.values(cleanPins)[1] : null);
      if (!cleanSockA || !cleanSockB) continue;
      const entry = {
        id: m.id,
        spec: { ...m.spec },
        sockA: cleanSockA,
        sockB: cleanSockB,
        rot: Number.isFinite(m.rot) ? m.rot : 0,
        closed: m.closed !== false,
        ratio: Number.isFinite(m.ratio)
          ? (m.spec.type === "transformer" ? Math.min(2, Math.max(0.2, m.ratio)) : Math.min(1, Math.max(0.01, m.ratio)))
          : (m.spec.type === "transformer" ? 0.5 : 0.5),
        light: Number.isFinite(m.light) ? Math.min(1, Math.max(0, m.light)) : 0.5,
        temp: Number.isFinite(m.temp) ? Math.min(100, Math.max(-10, m.temp)) : 25,
        blown: !!m.blown
      };
      if (cleanPins && Object.keys(cleanPins).length >= 3) {
        entry.pins = cleanPins;
        if (Number.isFinite(m.anchorBr)) entry.anchorBr = m.anchorBr;
        if (Number.isFinite(m.anchorBc)) entry.anchorBc = m.anchorBc;
      }
      cleanMods.push(entry);
    }
    return cleanMods;
  }

  function sanitizeCables(rawCables) {
    if (!Array.isArray(rawCables)) return [];
    const cleanCables = [];
    for (let i = 0; i < rawCables.length; i++) {
      const c = rawCables[i];
      if (!c || typeof c !== "object" || typeof c.from !== "string" || typeof c.to !== "string") continue;
      cleanCables.push({
        id: typeof c.id === "string" ? c.id : ("C" + (i + 1)),
        from: c.from,
        to: c.to,
        color: (c.color === "red" || c.color === "blue" || c.color === "black") ? c.color : "red"
      });
    }
    return cleanCables;
  }

  function sanitizeData(raw) {
    if (!raw || typeof raw !== "object") return null;
    if (raw.face !== "squares" && raw.face !== "cross") return null;
    if (!Array.isArray(raw.modules) || !Array.isArray(raw.cables)) return null;

    const otherFace = raw.face === "squares" ? "cross" : "squares";
    const boards = {
      squares: { modules: [], cables: [] },
      cross: { modules: [], cables: [] }
    };

    if (raw.boards && typeof raw.boards === "object") {
      const sq = raw.boards.squares && typeof raw.boards.squares === "object" ? raw.boards.squares : null;
      const cr = raw.boards.cross && typeof raw.boards.cross === "object" ? raw.boards.cross : null;
      boards.squares = sq ? { modules: sanitizeModules(sq.modules), cables: sanitizeCables(sq.cables) } : { modules: [], cables: [] };
      boards.cross = cr ? { modules: sanitizeModules(cr.modules), cables: sanitizeCables(cr.cables) } : { modules: [], cables: [] };
      if (!raw.boards[raw.face]) {
        boards[raw.face] = { modules: sanitizeModules(raw.modules), cables: sanitizeCables(raw.cables) };
      }
    } else {
      boards[raw.face] = { modules: sanitizeModules(raw.modules), cables: sanitizeCables(raw.cables) };
      boards[otherFace] = { modules: [], cables: [] };
    }

    const active = boards[raw.face];
    const psu = raw.psu && typeof raw.psu === "object" ? raw.psu : {};
    const validWaves = ["dc", "sine", "square", "triangle"];
    const validDmm = ["VDC", "VAC", "mA", "OHM", "DIODE", "CONT", "CAP"];
    const sc = raw.scope && typeof raw.scope === "object" ? raw.scope : {};

    return {
      face: raw.face,
      selectedModuleId: null,
      nextId: Number.isFinite(raw.nextId) && raw.nextId > 0 ? Math.floor(raw.nextId) : 100,
      modules: active.modules,
      cables: active.cables,
      boards,
      psu: {
        on: psu.on !== false,
        wave: validWaves.includes(psu.wave) ? psu.wave : "dc",
        voltage: Number.isFinite(psu.voltage) ? Math.min(15, Math.max(0, psu.voltage)) : 9.0,
        freq: Number.isFinite(psu.freq) ? Math.min(200, Math.max(1, Math.round(psu.freq))) : 25,
        iLimit: Number.isFinite(psu.iLimit) ? Math.min(1.0, Math.max(0.01, psu.iLimit)) : 1.0
      },
      dmmMode: validDmm.includes(raw.dmmMode) ? raw.dmmMode : "VDC",
      scope: {
        run: sc.run !== false,
        timeMsDiv: Number.isFinite(sc.timeMsDiv) ? Math.min(50, Math.max(1, Math.round(sc.timeMsDiv))) : 10,
        gainVDiv: Number.isFinite(sc.gainVDiv) ? Math.min(10, Math.max(1, Math.round(sc.gainVDiv))) : 5
      }
    };
  }

  function hasAnyContent(data) {
    if (!data || typeof data !== "object") return false;
    if (Array.isArray(data.modules) && data.modules.length > 0) return true;
    if (Array.isArray(data.cables) && data.cables.length > 0) return true;
    if (data.boards && typeof data.boards === "object") {
      const sq = data.boards.squares;
      const cr = data.boards.cross;
      if (sq && ((Array.isArray(sq.modules) && sq.modules.length > 0) || (Array.isArray(sq.cables) && sq.cables.length > 0))) return true;
      if (cr && ((Array.isArray(cr.modules) && cr.modules.length > 0) || (Array.isArray(cr.cables) && cr.cables.length > 0))) return true;
    }
    return false;
  }

  function updateResumeButton() {
    const btn = document.getElementById("resumeAutoBtn");
    if (!btn) return;
    btn.hidden = !(_pendingRestore && _resumeBtnVisible);
  }

  function archivePendingRestore() {
    if (!_pendingRestore || !hasAnyContent(_pendingRestore.data)) {
      _pendingRestore = null;
      _resumeBtnVisible = false;
      updateResumeButton();
      return false;
    }
    const prev = _pendingRestore;
    _pendingRestore = null;
    _resumeBtnVisible = false;
    updateResumeButton();

    const list = loadSavedList();
    const prevSig = JSON.stringify(prev.data);
    const alreadyExists = list.some(it => JSON.stringify(it.data) === prevSig);
    if (!alreadyExists) {
      const stamp = formatDateShort(prev.savedAt);
      const name = stamp ? `Dernier montage (${stamp})` : "Dernier montage";
      const id = "A" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      list.unshift({
        id,
        name: name.slice(0, 60),
        savedAt: prev.savedAt,
        data: prev.data
      });
      writeSavedList(list);
    }
    if (typeof showToast === "function") {
      showToast("Ancien montage conservé dans « Montages ».");
    }
    return true;
  }

  function buildPersistableSnap() {
    const full = captureSnapshot();
    return sanitizeData(full);
  }

  function onContentEdited() {
    if (!_pendingRestore) return false;
    const data = buildPersistableSnap();
    if (!hasAnyContent(data)) return false;
    return archivePendingRestore();
  }

  function writeAutoSave() {
    const data = buildPersistableSnap();
    if (!data) return;
    if (_pendingRestore) {
      if (!hasAnyContent(data)) return;
      archivePendingRestore();
    }
    safeSet(AUTO_KEY, JSON.stringify({
      version: SCHEMA_VERSION,
      savedAt: Date.now(),
      data
    }));
  }

  function scheduleAutoSave() {
    clearTimeout(_autoTimer);
    _autoTimer = setTimeout(() => {
      _autoTimer = 0;
      writeAutoSave();
    }, 220);
  }

  function readAutoSaveEntry() {
    const raw = safeGet(AUTO_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || (parsed.version !== 1 && parsed.version !== SCHEMA_VERSION)) return null;
      const data = sanitizeData(parsed.data);
      if (!data) return null;
      return {
        savedAt: Number.isFinite(parsed.savedAt) ? parsed.savedAt : Date.now(),
        data
      };
    } catch (_err) {
      return null;
    }
  }

  function readAutoSave() {
    const entry = readAutoSaveEntry();
    return entry ? entry.data : null;
  }

  function loadSavedList() {
    const raw = safeGet(SAVED_KEY);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || (parsed.version !== 1 && parsed.version !== SCHEMA_VERSION) || !Array.isArray(parsed.items)) return [];
      const out = [];
      for (let i = 0; i < parsed.items.length; i++) {
        const it = parsed.items[i];
        if (!it || typeof it.id !== "string" || typeof it.name !== "string") continue;
        const cleanData = sanitizeData(it.data);
        if (!cleanData) continue;
        out.push({
          id: it.id,
          name: it.name.slice(0, 60),
          savedAt: Number.isFinite(it.savedAt) ? it.savedAt : Date.now(),
          data: cleanData
        });
      }
      return out;
    } catch (_err) {
      return [];
    }
  }

  function writeSavedList(items) {
    return safeSet(SAVED_KEY, JSON.stringify({
      version: SCHEMA_VERSION,
      items
    }));
  }

  function formatDateShort(ts) {
    try {
      const d = new Date(ts);
      const dd = String(d.getDate()).padStart(2, "0");
      const mm = String(d.getMonth() + 1).padStart(2, "0");
      const hh = String(d.getHours()).padStart(2, "0");
      const mi = String(d.getMinutes()).padStart(2, "0");
      return `${dd}/${mm} ${hh}:${mi}`;
    } catch (_err) {
      return "";
    }
  }

  function setFeedback(text, isErr) {
    const el = document.getElementById("saveFeedback");
    if (!el) return;
    el.textContent = text || "";
    el.className = "save-feedback" + (isErr ? " is-err" : (text ? " is-ok" : ""));
    el.hidden = !text;
  }

  function renderSavedList() {
    const listEl = document.getElementById("savedListContainer");
    if (!listEl) return;
    listEl.innerHTML = "";

    const items = loadSavedList();
    if (!items.length) {
      const empty = document.createElement("div");
      empty.className = "saved-empty";
      empty.textContent = "Aucun montage enregistré pour le moment.";
      listEl.appendChild(empty);
      return;
    }

    const frag = document.createDocumentFragment();
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const row = document.createElement("div");
      row.className = "saved-item";

      if (_editingId === item.id) {
        const editWrap = document.createElement("div");
        editWrap.className = "saved-inline-edit";

        const input = document.createElement("input");
        input.type = "text";
        input.maxLength = 60;
        input.className = "save-text-input";
        input.value = item.name;
        input.setAttribute("aria-label", "Nouveau nom du montage");

        const okBtn = document.createElement("button");
        okBtn.type = "button";
        okBtn.className = "mini-btn active";
        okBtn.textContent = "Valider";
        okBtn.onclick = () => {
          const nextName = input.value.trim();
          if (!nextName) {
            setFeedback("Entrez un nom valide pour renommer ce montage.", true);
            input.focus();
            return;
          }
          const list = loadSavedList();
          const target = list.find(x => x.id === item.id);
          if (target) {
            target.name = nextName.slice(0, 60);
            writeSavedList(list);
          }
          _editingId = null;
          setFeedback(`Montage renommé en « ${nextName.slice(0, 60)} ».`, false);
          renderSavedList();
        };

        const cancelBtn = document.createElement("button");
        cancelBtn.type = "button";
        cancelBtn.className = "mini-btn";
        cancelBtn.textContent = "Annuler";
        cancelBtn.onclick = () => {
          _editingId = null;
          renderSavedList();
        };

        input.addEventListener("keydown", (e) => {
          if (e.key === "Enter") { e.preventDefault(); okBtn.click(); }
          else if (e.key === "Escape") { e.preventDefault(); cancelBtn.click(); }
        });

        editWrap.appendChild(input);
        const btns = document.createElement("div");
        btns.className = "saved-item-actions";
        btns.appendChild(okBtn);
        btns.appendChild(cancelBtn);
        editWrap.appendChild(btns);
        row.appendChild(editWrap);
        frag.appendChild(row);
        setTimeout(() => { input.focus(); input.select(); }, 0);
        continue;
      }

      if (_confirmDeleteId === item.id) {
        const confirmWrap = document.createElement("div");
        confirmWrap.className = "saved-inline-confirm";

        const msg = document.createElement("span");
        msg.className = "saved-confirm-text";
        msg.textContent = `Supprimer « ${item.name} » ?`;

        const yesBtn = document.createElement("button");
        yesBtn.type = "button";
        yesBtn.className = "mini-btn btn-danger";
        yesBtn.textContent = "Confirmer";
        yesBtn.onclick = () => {
          const next = loadSavedList().filter(x => x.id !== item.id);
          writeSavedList(next);
          _confirmDeleteId = null;
          setFeedback(`Montage « ${item.name} » supprimé.`, false);
          renderSavedList();
        };

        const noBtn = document.createElement("button");
        noBtn.type = "button";
        noBtn.className = "mini-btn";
        noBtn.textContent = "Annuler";
        noBtn.onclick = () => {
          _confirmDeleteId = null;
          renderSavedList();
        };

        const btns = document.createElement("div");
        btns.className = "saved-item-actions";
        btns.appendChild(yesBtn);
        btns.appendChild(noBtn);
        confirmWrap.appendChild(msg);
        confirmWrap.appendChild(btns);
        row.appendChild(confirmWrap);
        frag.appendChild(row);
        continue;
      }

      const info = document.createElement("div");
      info.className = "saved-item-info";

      const title = document.createElement("div");
      title.className = "saved-item-name";
      title.textContent = item.name;

      const meta = document.createElement("div");
      meta.className = "saved-item-meta";
      const faceTxt = item.data.face === "squares" ? "Face A" : "Face B";
      const otherKey = item.data.face === "squares" ? "cross" : "squares";
      const otherBoard = item.data.boards && item.data.boards[otherKey];
      const nbM = item.data.modules.length;
      const nbC = item.data.cables.length;
      const extraTxt = (otherBoard && (otherBoard.modules.length || otherBoard.cables.length))
        ? ` (+${otherKey === "squares" ? "A" : "B"} : ${otherBoard.modules.length} mod.)`
        : "";
      meta.textContent = `${faceTxt} · ${nbM} mod. · ${nbC} cord.${extraTxt} · ${formatDateShort(item.savedAt)}`;

      info.appendChild(title);
      info.appendChild(meta);

      const actions = document.createElement("div");
      actions.className = "saved-item-actions";

      const openBtn = document.createElement("button");
      openBtn.type = "button";
      openBtn.className = "mini-btn active";
      openBtn.textContent = "Ouvrir";
      openBtn.onclick = () => {
        applySnapshot(item.data);
        commitHistory(`ouvrir « ${item.name} »`);
        writeAutoSave();
        closeModal();
        if (window.__STE_IS_MOBILE) setMobileTab("board");
        showToast(`Montage « ${item.name} » ouvert.`);
      };

      const renBtn = document.createElement("button");
      renBtn.type = "button";
      renBtn.className = "mini-btn";
      renBtn.textContent = "Renommer";
      renBtn.onclick = () => {
        _confirmDeleteId = null;
        _editingId = item.id;
        renderSavedList();
      };

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "mini-btn btn-danger";
      delBtn.textContent = "Supprimer";
      delBtn.onclick = () => {
        _editingId = null;
        _confirmDeleteId = item.id;
        renderSavedList();
      };

      actions.appendChild(openBtn);
      actions.appendChild(renBtn);
      actions.appendChild(delBtn);

      row.appendChild(info);
      row.appendChild(actions);
      frag.appendChild(row);
    }

    listEl.appendChild(frag);
  }

  function openModal() {
    const modal = document.getElementById("saveModal");
    if (!modal) return;
    _editingId = null;
    _confirmDeleteId = null;
    setFeedback("", false);
    renderSavedList();
    modal.hidden = false;
    const input = document.getElementById("saveNameInput");
    if (input && !window.__STE_IS_MOBILE) {
      setTimeout(() => input.focus(), 0);
    }
  }

  function closeModal() {
    const modal = document.getElementById("saveModal");
    if (!modal) return;
    modal.hidden = true;
    _editingId = null;
    _confirmDeleteId = null;
  }

  function saveCurrentNamed() {
    const input = document.getElementById("saveNameInput");
    if (!input) return;
    const name = input.value.trim();
    if (!name) {
      setFeedback("Donnez un nom à votre montage avant d’enregistrer.", true);
      input.focus();
      return;
    }

    const data = buildPersistableSnap();
    if (!data) {
      setFeedback("Impossible de lire le montage actuel.", true);
      return;
    }

    const list = loadSavedList();
    const id = "S" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    list.unshift({
      id,
      name: name.slice(0, 60),
      savedAt: Date.now(),
      data
    });

    if (!writeSavedList(list)) {
      setFeedback("Stockage local indisponible ou plein dans ce navigateur.", true);
      return;
    }

    writeAutoSave();
    input.value = "";
    setFeedback(`Montage « ${name.slice(0, 60)} » enregistré.`, false);
    renderSavedList();
  }

  function preparePendingRestore(showButton = true) {
    const entry = readAutoSaveEntry();
    if (entry && hasAnyContent(entry.data)) {
      _pendingRestore = entry;
      _resumeBtnVisible = showButton !== false;
    } else {
      _pendingRestore = null;
      _resumeBtnVisible = false;
    }
    updateResumeButton();
    return !!_pendingRestore;
  }

  function resumePendingAuto() {
    if (!_pendingRestore) return false;
    const entry = _pendingRestore;
    _pendingRestore = null;
    _resumeBtnVisible = false;
    updateResumeButton();
    applySnapshot(entry.data);
    commitHistory("reprendre dernier montage");
    writeAutoSave();
    if (typeof showToast === "function") showToast("Dernier montage repris.");
    return true;
  }

  function tryRestoreAuto() {
    const auto = readAutoSave();
    if (!auto) return false;
    applySnapshot(auto);
    return true;
  }

  function bindEvents() {
    const openBtn = document.getElementById("savedBtn");
    const closeBtn = document.getElementById("saveModalClose");
    const modal = document.getElementById("saveModal");
    const saveNewBtn = document.getElementById("saveNewBtn");
    const nameInput = document.getElementById("saveNameInput");
    const resumeBtn = document.getElementById("resumeAutoBtn");

    if (openBtn) openBtn.addEventListener("click", openModal);
    if (closeBtn) closeBtn.addEventListener("click", closeModal);
    if (saveNewBtn) saveNewBtn.addEventListener("click", saveCurrentNamed);
    if (resumeBtn) resumeBtn.addEventListener("click", resumePendingAuto);
    updateResumeButton();
    if (nameInput) {
      nameInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          saveCurrentNamed();
        }
      });
    }
    if (modal) {
      modal.addEventListener("click", (e) => {
        if (e.target === modal) closeModal();
      });
    }
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && modal && !modal.hidden) {
        closeModal();
      }
    });
    window.addEventListener("pagehide", () => {
      if (_autoTimer) {
        clearTimeout(_autoTimer);
        _autoTimer = 0;
        writeAutoSave();
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindEvents);
  } else {
    bindEvents();
  }

  window.STEStorage = {
    SCHEMA_VERSION,
    hasAnyContent,
    preparePendingRestore,
    resumePendingAuto,
    onContentEdited,
    scheduleAutoSave,
    writeAutoSave,
    tryRestoreAuto,
    openModal,
    closeModal
  };
})();
