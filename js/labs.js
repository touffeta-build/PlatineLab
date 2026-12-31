"use strict";

/* ==========================================================================
   STE-Lab — Moteur des Travaux pratiques guidés (Cahier 2/5 — #2)
   Évalue les étapes selon la topologie électrique (Union-Find sur BASE_NODES),
   indépendamment de la position des modules sur la platine.
   ========================================================================== */

(function () {
  const DEFAULT_LAB_ID = "ohm";
  let _open = false;
  let _collapsed = false;
  let _activeLabId = DEFAULT_LAB_ID;
  let _openHints = {};
  let _forceShowConclusion = false;
  let _lastSig = "";

  // Jalons de manipulation pour les étapes dynamiques (Ohm et RC)
  const _milestones = {
    ohmRefV: null,
    ohmVaried: false,
    rcSawOff: false,
    rcSawOnAfterOff: false,
    rcLastPsuOn: null
  };

  function getActiveLab() {
    const list = window.STE_LABS || [];
    return list.find(l => l.id === _activeLabId) || list[0] || null;
  }

  function buildWireUf() {
    if (state.topoCache && typeof state.topoCache.wireFind === "function") {
      return state.topoCache.wireFind;
    }
    const parent = {};
    for (let i = 0; i < BASE_NODES.length; i++) parent[BASE_NODES[i]] = BASE_NODES[i];
    function find(x) { return parent[x] === x ? x : (parent[x] = find(parent[x])); }
    function union(a, b) { const ra = find(a), rb = find(b); if (ra !== rb) parent[rb] = ra; }
    for (let i = 0; i < state.cables.length; i++) {
      const c = state.cables[i];
      union(endpointToBase(c.from), endpointToBase(c.to));
    }
    for (let i = 0; i < state.modules.length; i++) {
      const m = state.modules[i];
      const t = m.spec.type;
      if (t === "spdt" || t === "relay") {
        const pins = getModPins(m);
        const target = (t === "relay" ? m.energized : m.closed) ? pins.NO : pins.NC;
        if (pins.COM && target) union(endpointToBase(pins.COM), endpointToBase(target));
      } else if (t === "jumper" || ((t === "switch" || t === "pushbutton") && m.closed) || (t === "fuse" && !m.blown)) {
        union(endpointToBase(m.sockA), endpointToBase(m.sockB));
      }
    }
    return find;
  }

  function getModNodes(m, wf) {
    return {
      a: wf(endpointToBase(m.sockA)),
      b: wf(endpointToBase(m.sockB))
    };
  }

  function isCapType(t) {
    return t === "capacitor" || t === "capacitor_np";
  }

  function isNonWireLoad(m) {
    const t = m.spec.type;
    return t !== "jumper" && t !== "switch" && t !== "pushbutton" && t !== "fuse";
  }

  function findSeriesPair(modsA, modsB, wf, sameList) {
    const pW = wf("J:PSU+");
    const nW = wf("J:PSU-");
    for (let i = 0; i < modsA.length; i++) {
      for (let j = sameList ? i + 1 : 0; j < modsB.length; j++) {
        const m1 = modsA[i];
        const m2 = modsB[j];
        if (m1.id === m2.id) continue;
        const n1 = getModNodes(m1, wf);
        const n2 = getModNodes(m2, wf);
        if (n1.a === n1.b || n2.a === n2.b) continue;

        const pairs = [
          { mid: n1.b, e1: n1.a, e2: n2.b, match: n1.b === n2.a },
          { mid: n1.b, e1: n1.a, e2: n2.a, match: n1.b === n2.b },
          { mid: n1.a, e1: n1.b, e2: n2.b, match: n1.a === n2.a },
          { mid: n1.a, e1: n1.b, e2: n2.a, match: n1.a === n2.b }
        ];
        for (let k = 0; k < pairs.length; k++) {
          const p = pairs[k];
          if (!p.match) continue;
          if (p.e1 === p.e2 || p.mid === p.e1 || p.mid === p.e2) continue;
          const powered = (p.e1 === pW && p.e2 === nW) || (p.e1 === nW && p.e2 === pW);
          return { m1, m2, mid: p.mid, e1: p.e1, e2: p.e2, powered };
        }
      }
    }
    return null;
  }

  function findSeriesPairPowered(modsA, modsB, wf, sameList) {
    const pW = wf("J:PSU+");
    const nW = wf("J:PSU-");
    for (let i = 0; i < modsA.length; i++) {
      for (let j = sameList ? i + 1 : 0; j < modsB.length; j++) {
        const m1 = modsA[i];
        const m2 = modsB[j];
        if (m1.id === m2.id) continue;
        const n1 = getModNodes(m1, wf);
        const n2 = getModNodes(m2, wf);
        if (n1.a === n1.b || n2.a === n2.b) continue;

        const pairs = [
          { mid: n1.b, e1: n1.a, e2: n2.b, match: n1.b === n2.a },
          { mid: n1.b, e1: n1.a, e2: n2.a, match: n1.b === n2.b },
          { mid: n1.a, e1: n1.b, e2: n2.b, match: n1.a === n2.a },
          { mid: n1.a, e1: n1.b, e2: n2.a, match: n1.a === n2.b }
        ];
        for (let k = 0; k < pairs.length; k++) {
          const p = pairs[k];
          if (!p.match) continue;
          if ((p.e1 === pW && p.e2 === nW) || (p.e1 === nW && p.e2 === pW)) {
            return { m1, m2, mid: p.mid, e1: p.e1, e2: p.e2, powered: true };
          }
        }
      }
    }
    return null;
  }

  function getConnectedScopeProbes(wf) {
    const gnd = wf("J:OSC_GND");
    const hasGnd = state.cables.some(c => c.from === "J:OSC_GND" || c.to === "J:OSC_GND");
    const probes = [];
    if (state.cables.some(c => c.from === "J:OSC_CH1" || c.to === "J:OSC_CH1")) probes.push(wf("J:OSC_CH1"));
    if (state.cables.some(c => c.from === "J:OSC_CH2" || c.to === "J:OSC_CH2")) probes.push(wf("J:OSC_CH2"));
    return { hasGnd, gnd, probes };
  }

  function scopeMeasuresAcross(nodeA, nodeB, wf) {
    const s = getConnectedScopeProbes(wf);
    if (!s.hasGnd || !s.probes.length) return false;
    for (let i = 0; i < s.probes.length; i++) {
      const ch = s.probes[i];
      if ((ch === nodeA && s.gnd === nodeB) || (ch === nodeB && s.gnd === nodeA)) return true;
    }
    return false;
  }

  function dmmMeasuresAcross(nodeA, nodeB, wf, modes) {
    if (modes && modes.length && modes.indexOf(state.dmm.mode) === -1) return false;
    const hasP = state.cables.some(c => c.from === "J:DMM+" || c.to === "J:DMM+");
    const hasN = state.cables.some(c => c.from === "J:DMM-" || c.to === "J:DMM-");
    if (!hasP || !hasN) return false;
    const dP = wf("J:DMM+");
    const dN = wf("J:DMM-");
    return (dP === nodeA && dN === nodeB) || (dP === nodeB && dN === nodeA);
  }

  function isResistorInClosedLoop(m, wf) {
    const pW = wf("J:PSU+");
    const nW = wf("J:PSU-");
    if (pW === nW) return false;
    const n = getModNodes(m, wf);
    if (n.a === n.b) return false;
    return (n.a === pW && n.b === nW) || (n.a === nW && n.b === pW);
  }

  function findDiodeLoadPair(wf) {
    const diodes = state.modules.filter(m => m.spec.type === "diode");
    const loads = state.modules.filter(m => m.spec.type === "resistor" || m.spec.type === "lamp");
    return findSeriesPairPowered(diodes, loads, wf, false);
  }

  function updateMilestones(wf) {
    // TP 1 — Mémorise la tension de référence lorsque les étapes 1..4 sont réunies
    const resistors = state.modules.filter(m => m.spec.type === "resistor");
    const activeOhmR = resistors.find(m => isResistorInClosedLoop(m, wf) && dmmMeasuresAcross(wf(endpointToBase(m.sockA)), wf(endpointToBase(m.sockB)), wf, ["VDC"]));
    if (activeOhmR && state.psu.on && state.psu.wave === "dc" && state.psu.voltage >= 3) {
      if (_milestones.ohmRefV === null) {
        _milestones.ohmRefV = state.psu.voltage;
      } else if (Math.abs(state.psu.voltage - _milestones.ohmRefV) >= 2) {
        _milestones.ohmVaried = true;
      }
    }

    // TP 3 — Détecte un cycle OFF → ON lorsque le circuit RC est câblé
    const caps = state.modules.filter(m => isCapType(m.spec.type));
    const rcPair = findSeriesPairPowered(resistors, caps, wf, false);
    if (rcPair) {
      if (_milestones.rcLastPsuOn !== null && _milestones.rcLastPsuOn !== state.psu.on) {
        if (!state.psu.on) _milestones.rcSawOff = true;
        else if (_milestones.rcSawOff) _milestones.rcSawOnAfterOff = true;
      }
      _milestones.rcLastPsuOn = state.psu.on;
    } else {
      _milestones.rcLastPsuOn = state.psu.on;
    }
  }

  function evalRule(rule, wf) {
    if (!rule) return false;
    const mods = state.modules;
    const resistors = mods.filter(m => m.spec.type === "resistor");
    const caps = mods.filter(m => isCapType(m.spec.type));

    switch (rule.type) {
      case "has_module":
        return mods.some(m => m.spec.type === rule.moduleType);

      case "has_any_capacitor":
        return caps.length > 0;

      case "module_in_psu_loop": {
        const list = mods.filter(m => m.spec.type === rule.moduleType);
        return list.some(m => isResistorInClosedLoop(m, wf));
      }

      case "psu_dc_min":
        return state.psu.on && state.psu.wave === "dc" && state.psu.voltage >= (rule.minV || 0);

      case "psu_wave_on":
        return state.psu.on && state.psu.wave === rule.wave;

      case "dmm_across_module": {
        const list = mods.filter(m => m.spec.type === rule.moduleType);
        return list.some(m => {
          const n = getModNodes(m, wf);
          return n.a !== n.b && dmmMeasuresAcross(n.a, n.b, wf, rule.modes);
        });
      }

      case "ohm_voltage_varied":
        return _milestones.ohmVaried && state.psu.on && state.psu.wave === "dc" && resistors.some(m => isResistorInClosedLoop(m, wf));

      case "series_two_resistors":
        return !!findSeriesPair(resistors, resistors, wf, true);

      case "series_divider_powered":
        return state.psu.on && state.psu.wave === "dc" && !!findSeriesPairPowered(resistors, resistors, wf, true);

      case "dmm_across_series_branch": {
        const pair = findSeriesPairPowered(resistors, resistors, wf, true);
        if (!pair) return false;
        const n1 = getModNodes(pair.m1, wf);
        const n2 = getModNodes(pair.m2, wf);
        return dmmMeasuresAcross(n1.a, n1.b, wf, rule.modes) || dmmMeasuresAcross(n2.a, n2.b, wf, rule.modes);
      }

      case "divider_equal_target": {
        const pair = findSeriesPairPowered(resistors, resistors, wf, true);
        if (!pair || !state.psu.on || state.psu.wave !== "dc") return false;
        const r1 = pair.m1.spec.value || 0;
        const r2 = pair.m2.spec.value || 0;
        if (r1 <= 0 || r2 <= 0) return false;
        const eq = Math.abs(r1 - r2) / Math.max(r1, r2) <= 0.02;
        const vOk = Math.abs(state.psu.voltage - (rule.targetV || 9)) <= (rule.tolV || 0.4);
        const n1 = getModNodes(pair.m1, wf);
        const n2 = getModNodes(pair.m2, wf);
        const measured = dmmMeasuresAcross(n1.a, n1.b, wf, ["VDC"]) || dmmMeasuresAcross(n2.a, n2.b, wf, ["VDC"]);
        return eq && vOk && measured;
      }

      case "rc_series_powered":
        return state.psu.on && !!findSeriesPairPowered(resistors, caps, wf, false);

      case "scope_on_capacitor": {
        const pair = findSeriesPairPowered(resistors, caps, wf, false);
        if (pair) {
          const nc = getModNodes(pair.m2, wf);
          if (scopeMeasuresAcross(nc.a, nc.b, wf)) return true;
        }
        return caps.some(c => {
          const nc = getModNodes(c, wf);
          return nc.a !== nc.b && scopeMeasuresAcross(nc.a, nc.b, wf);
        });
      }

      case "rc_charge_discharge_mode": {
        const pair = findSeriesPairPowered(resistors, caps, wf, false);
        if (!pair) return false;
        if (state.psu.on && state.psu.wave === "square") return true;
        return _milestones.rcSawOnAfterOff;
      }

      case "diode_load_series":
        return !!findDiodeLoadPair(wf);

      case "scope_on_rectified_output": {
        const pair = findDiodeLoadPair(wf);
        if (!pair) return false;
        const nLoad = getModNodes(pair.m2, wf);
        return scopeMeasuresAcross(nLoad.a, nLoad.b, wf);
      }

      case "capacitor_parallel_with_load": {
        const pair = findDiodeLoadPair(wf);
        if (!pair) return false;
        const nLoad = getModNodes(pair.m2, wf);
        return caps.some(c => {
          const nc = getModNodes(c, wf);
          return (nc.a === nLoad.a && nc.b === nLoad.b) || (nc.a === nLoad.b && nc.b === nLoad.a);
        });
      }

      default:
        return false;
    }
  }

  function evaluateLab(lab) {
    const wf = buildWireUf();
    updateMilestones(wf);
    const results = lab.steps.map(st => !!evalRule(st.rule, wf));
    const doneCount = results.filter(Boolean).length;
    return {
      results,
      doneCount,
      total: lab.steps.length,
      completed: doneCount === lab.steps.length && lab.steps.length > 0
    };
  }

  function getOhmLiveNote(wf) {
    const r = state.modules.find(m => m.spec.type === "resistor" && isResistorInClosedLoop(m, wf));
    if (!r) return "";
    const u = Math.abs(r.lastV || 0);
    const i = Math.abs(r.lastI || 0);
    if (i < 1e-6) return "";
    const ratio = u / i;
    const rTxt = ratio >= 1000 ? fmtFr((ratio / 1000).toFixed(2)) + " kΩ" : fmtFr(ratio.toFixed(0)) + " Ω";
    return `Mesure en direct : U = ${fmtFr(u.toFixed(2))} V · I = ${fmtFr((i * 1000).toFixed(2))} mA · U / I ≈ ${rTxt}`;
  }

  function render() {
    const card = document.getElementById("labsCard");
    if (!card) return;
    card.hidden = !_open;
    const topBtn = document.getElementById("labsBtn");
    if (topBtn) topBtn.classList.toggle("active", _open);
    if (!_open) return;

    const lab = getActiveLab();
    if (!lab) return;
    const ev = evaluateLab(lab);

    const body = document.getElementById("labsBody");
    const toggleBtn = document.getElementById("labsToggleBtn");
    const progBadge = document.getElementById("labsProgressBadge");
    if (body) body.style.display = _collapsed ? "none" : "flex";
    if (toggleBtn) {
      toggleBtn.textContent = _collapsed ? "Déplier" : "Replier";
      toggleBtn.setAttribute("aria-expanded", String(!_collapsed));
    }
    if (progBadge) {
      progBadge.textContent = `${ev.doneCount} / ${ev.total} validées`;
      progBadge.className = "topo-badge " + (ev.completed ? "topo-series" : (ev.doneCount > 0 ? "topo-parallel" : "topo-open"));
    }

    const tabsEl = document.getElementById("labsTabs");
    if (tabsEl) {
      tabsEl.innerHTML = "";
      (window.STE_LABS || []).forEach(item => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "mini-btn labs-tab-btn" + (item.id === lab.id ? " active" : "");
        b.textContent = item.shortTitle;
        b.addEventListener("click", () => selectLab(item.id));
        tabsEl.appendChild(b);
      });
    }

    const titleEl = document.getElementById("labsTitle");
    const objEl = document.getElementById("labsObjective");
    const matEl = document.getElementById("labsMaterials");
    const liveNoteEl = document.getElementById("labsLiveNote");
    const stepsEl = document.getElementById("labsSteps");
    const concEl = document.getElementById("labsConclusion");
    const concToggleBtn = document.getElementById("labsConclusionBtn");

    if (titleEl) titleEl.textContent = lab.title;
    if (objEl) objEl.textContent = lab.objective;

    if (matEl) {
      matEl.innerHTML = "";
      lab.materials.forEach(mat => {
        const chip = document.createElement("span");
        chip.className = "labs-mat-chip";
        chip.textContent = mat;
        matEl.appendChild(chip);
      });
    }

    if (liveNoteEl) {
      const note = lab.id === "ohm" ? getOhmLiveNote(buildWireUf()) : "";
      liveNoteEl.textContent = note;
      liveNoteEl.hidden = !note;
    }

    if (stepsEl) {
      stepsEl.innerHTML = "";
      lab.steps.forEach((step, idx) => {
        const ok = ev.results[idx];
        const li = document.createElement("li");
        li.className = "labs-step" + (ok ? " is-done" : "");

        const row = document.createElement("div");
        row.className = "labs-step-row";

        const mark = document.createElement("span");
        mark.className = "labs-step-mark";
        mark.setAttribute("aria-label", ok ? "Validée" : "À faire");
        mark.textContent = ok ? "✓" : String(idx + 1);

        const text = document.createElement("span");
        text.className = "labs-step-text";
        text.textContent = step.text;

        const hintBtn = document.createElement("button");
        hintBtn.type = "button";
        hintBtn.className = "mini-btn labs-hint-btn";
        const hintOpen = !!_openHints[step.id];
        hintBtn.textContent = hintOpen ? "Masquer" : "Indice";
        hintBtn.setAttribute("aria-expanded", String(hintOpen));
        hintBtn.addEventListener("click", () => {
          _openHints[step.id] = !_openHints[step.id];
          _lastSig = "";
          render();
        });

        row.appendChild(mark);
        row.appendChild(text);
        row.appendChild(hintBtn);
        li.appendChild(row);

        if (hintOpen) {
          const hintBox = document.createElement("div");
          hintBox.className = "labs-hint-box";
          hintBox.textContent = step.hint;
          li.appendChild(hintBox);
        }

        stepsEl.appendChild(li);
      });
    }

    if (concEl && concToggleBtn) {
      const showConc = ev.completed || _forceShowConclusion;
      concEl.hidden = !showConc;
      concEl.textContent = (ev.completed ? "Bravo, TP validé ! " : "Conclusion : ") + lab.conclusion;
      concEl.className = "labs-conclusion" + (ev.completed ? " is-done" : "");
      concToggleBtn.hidden = ev.completed;
      concToggleBtn.textContent = _forceShowConclusion ? "Masquer la conclusion" : "Voir la conclusion";
    }
  }

  function update() {
    if (!_open) return;
    const lab = getActiveLab();
    if (!lab) return;
    const ev = evaluateLab(lab);
    const liveNote = lab.id === "ohm" ? getOhmLiveNote(buildWireUf()) : "";
    const sig = lab.id + "|" + ev.results.map(x => (x ? "1" : "0")).join("") + "|" + (_collapsed ? "1" : "0") + "|" + liveNote;
    if (sig === _lastSig) return;
    _lastSig = sig;
    render();
  }

  function selectLab(id) {
    _activeLabId = id;
    _forceShowConclusion = false;
    _milestones.ohmRefV = null;
    _milestones.ohmVaried = false;
    _milestones.rcSawOff = false;
    _milestones.rcSawOnAfterOff = false;
    _lastSig = "";
    render();
  }

  function toggleOpen(force) {
    _open = typeof force === "boolean" ? force : !_open;
    if (_open) {
      _collapsed = false;
      _lastSig = "";
      render();
      if (window.__STE_IS_MOBILE && typeof setMobileTab === "function") {
        setMobileTab("board");
      }
      const card = document.getElementById("labsCard");
      if (card) {
        window.setTimeout(() => {
          card.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }, 60);
      }
    } else {
      render();
    }
  }

  function resetCurrentLab() {
    _milestones.ohmRefV = null;
    _milestones.ohmVaried = false;
    _milestones.rcSawOff = false;
    _milestones.rcSawOnAfterOff = false;
    _openHints = {};
    _forceShowConclusion = false;
    _lastSig = "";
    render();
  }

  function bindEvents() {
    const topBtn = document.getElementById("labsBtn");
    const toggleBtn = document.getElementById("labsToggleBtn");
    const closeBtn = document.getElementById("labsCloseBtn");
    const resetBtn = document.getElementById("labsResetBtn");
    const concBtn = document.getElementById("labsConclusionBtn");

    if (topBtn) topBtn.addEventListener("click", () => toggleOpen());
    if (toggleBtn) {
      toggleBtn.addEventListener("click", () => {
        _collapsed = !_collapsed;
        _lastSig = "";
        render();
      });
    }
    if (closeBtn) closeBtn.addEventListener("click", () => toggleOpen(false));
    if (resetBtn) resetBtn.addEventListener("click", resetCurrentLab);
    if (concBtn) {
      concBtn.addEventListener("click", () => {
        _forceShowConclusion = !_forceShowConclusion;
        _lastSig = "";
        render();
      });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindEvents);
  } else {
    bindEvents();
  }

  window.STELabs = { update, render, toggleOpen, selectLab, isOpen: () => _open };
})();
