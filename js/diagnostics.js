"use strict";

/* ==========================================================================
   STE-Lab — Diagnostic en clair (phrase explicite + composant surligné)
   Détecte : ampèremètre en dérivation, ohmmètre sous tension, court-circuit,
   fusible grillé, surpuissance, surtension / polarité condensateur, DEL ou
   diode à l'envers, et circuit ouvert (en précisant où).
   ========================================================================== */

(function () {
  let _lastSig = "";
  let _highlightedIds = [];
  let _primaryTargetId = null;

  function buildCableUnionFind() {
    const parent = {};
    for (let i = 0; i < BASE_NODES.length; i++) parent[BASE_NODES[i]] = BASE_NODES[i];
    function find(x) { return parent[x] === x ? x : (parent[x] = find(parent[x])); }
    function union(a, b) { const ra = find(a), rb = find(b); if (ra !== rb) parent[rb] = ra; }
    for (let i = 0; i < state.cables.length; i++) {
      const c = state.cables[i];
      union(endpointToBase(c.from), endpointToBase(c.to));
    }
    return { find, union };
  }

  function analyzeDiagnostics() {
    const issues = [];
    const mods = state.modules;
    if (!mods.length && !state.cables.length) {
      return {
        level: "idle",
        message: "Platine vide — posez des composants et reliez-les à l’alimentation.",
        targetId: null,
        ids: [],
        count: 0
      };
    }

    const cUf = buildCableUnionFind();
    const wireFind = state.topoCache ? state.topoCache.wireFind : cUf.find;
    const pW = wireFind("J:PSU+");
    const nW = wireFind("J:PSU-");
    const pC = cUf.find("J:PSU+");
    const nC = cUf.find("J:PSU-");
    const dPW = wireFind("J:DMM+");
    const dNW = wireFind("J:DMM-");
    const dPC = cUf.find("J:DMM+");
    const dNC = cUf.find("J:DMM-");

    // 1. Instrument mal branché : ampèremètre en dérivation (mA)
    if (state.dmm.mode === "mA" && state.psu.on) {
      const dmmConnectedP = state.cables.some(c => c.from === "J:DMM+" || c.to === "J:DMM+");
      const dmmConnectedN = state.cables.some(c => c.from === "J:DMM-" || c.to === "J:DMM-");
      if (dmmConnectedP && dmmConnectedN && dPW !== dNW) {
        if ((dPW === pW && dNW === nW) || (dPW === nW && dNW === pW)) {
          issues.push({
            level: "error",
            message: "Instrument mal branché : l’ampèremètre (mA) est relié directement aux bornes +V et GND de l’alimentation. Placez-le en série dans la boucle.",
            targetId: null,
            ids: []
          });
        } else {
          for (let i = 0; i < mods.length; i++) {
            const m = mods[i];
            const t = m.spec.type;
            if (t === "jumper" || t === "switch" || t === "pushbutton" || t === "fuse") continue;
            const mA = wireFind(endpointToBase(m.sockA));
            const mB = wireFind(endpointToBase(m.sockB));
            if (mA !== mB && ((dPW === mA && dNW === mB) || (dPW === mB && dNW === mA))) {
              issues.push({
                level: "error",
                message: `Instrument mal branché : l’ampèremètre (mA) est en dérivation aux bornes de « ${m.spec.label} ». Insérez-le en série dans le circuit.`,
                targetId: m.id,
                ids: [m.id]
              });
              break;
            }
          }
        }
      }
    }

    // 1b. Instrument mal branché : ohmmètre sous tension
    if (state.dmm.mode === "OHM" && state.psu.on && dPC !== dNC) {
      const dmmUsed = state.cables.some(c => c.from === "J:DMM+" || c.to === "J:DMM+" || c.from === "J:DMM-" || c.to === "J:DMM-");
      if (dmmUsed) {
        issues.push({
          level: "warn",
          message: "Instrument mal branché : coupez l’alimentation avant de mesurer une résistance à l’ohmmètre (Ω).",
          targetId: null,
          ids: []
        });
      }
    }

    // 2. Fusible grillé
    for (let i = 0; i < mods.length; i++) {
      const m = mods[i];
      if (m.spec.type === "fuse" && m.blown) {
        issues.push({
          level: "error",
          message: `Fusible grillé (${Math.round((m.spec.iMax || 0.25) * 1000)} mA max dépassé) : corrigez le défaut puis cliquez sur « Remplacer ».`,
          targetId: m.id,
          ids: [m.id]
        });
      }
    }

    // 3. Court-circuit franc +V ↔ GND
    if (state.psu.on && pW === nW) {
      const culprits = [];
      for (let i = 0; i < mods.length; i++) {
        const m = mods[i];
        const t = m.spec.type;
        if (t === "spdt" || t === "relay") {
          const pins = getModPins(m);
          const target = (t === "relay" ? m.energized : m.closed) ? pins.NO : pins.NC;
          if (pins.COM && target) {
            const u = cUf.find(endpointToBase(pins.COM));
            const v = cUf.find(endpointToBase(target));
            if ((u === pC && v === nC) || (u === nC && v === pC)) culprits.push(m.id);
          }
        } else if (t === "jumper" || ((t === "switch" || t === "pushbutton") && m.closed) || (t === "fuse" && !m.blown)) {
          const u = cUf.find(endpointToBase(m.sockA));
          const v = cUf.find(endpointToBase(m.sockB));
          if ((u === pC && v === nC) || (u === nC && v === pC)) culprits.push(m.id);
        }
      }
      issues.push({
        level: "error",
        message: culprits.length
          ? "Court-circuit direct entre +V et GND causé par le cavalier ou l’interrupteur surligné. Ajoutez une charge en série."
          : "Court-circuit direct entre +V et GND : retirez la liaison qui relie directement les deux bornes de l’alimentation.",
        targetId: culprits[0] || null,
        ids: culprits
      });
    } else if (state.psu.on && state.psu.limiting) {
      // Limitation de courant (1 A) sans court-circuit filaire franc
      const heavy = mods.find(m => m.overloaded || Math.abs(m.lastI || 0) > 0.5);
      issues.push({
        level: "error",
        message: "Surchauffe / quasi court-circuit : l’alimentation est limitée à 1 A. Augmentez la résistance du montage ou baissez la tension.",
        targetId: heavy ? heavy.id : null,
        ids: heavy ? [heavy.id] : []
      });
    }

    // 4. Puissance maximale dépassée (résistance, lampe) ou courant excessif DEL
    for (let i = 0; i < mods.length; i++) {
      const m = mods[i];
      const t = m.spec.type;
      if (t === "resistor" && m.spec.power && m.lastP > m.spec.power * 1.1) {
        const pTxt = m.lastP >= 1 ? fmtFr(m.lastP.toFixed(2)) + " W" : fmtFr((m.lastP * 1000).toFixed(0)) + " mW";
        issues.push({
          level: "error",
          message: `Puissance maximale dépassée sur « ${m.spec.label} » (${pTxt} pour ${fmtFr(String(m.spec.power))} W max). Baissez la tension ou augmentez la résistance.`,
          targetId: m.id,
          ids: [m.id]
        });
      } else if (t === "lamp" && m.spec.power && m.lastP > m.spec.power * 1.4) {
        const pTxt = fmtFr(m.lastP.toFixed(2)) + " W";
        issues.push({
          level: "error",
          message: `Puissance maximale dépassée sur « ${m.spec.label} » (${pTxt} pour ${fmtFr(String(m.spec.power))} W max). Réduisez la tension d’alimentation.`,
          targetId: m.id,
          ids: [m.id]
        });
      } else if (t === "led" && m.lastI > 0.035) {
        const iTxt = fmtFr((m.lastI * 1000).toFixed(0)) + " mA";
        issues.push({
          level: "error",
          message: `Courant excessif dans la ${m.spec.label} (${iTxt}, max ~35 mA). Ajoutez ou augmentez la résistance de limitation en série.`,
          targetId: m.id,
          ids: [m.id]
        });
      } else if (t === "buzzer" && m.spec.maxV && Math.abs(m.lastV || 0) > m.spec.maxV) {
        issues.push({
          level: "error",
          message: `Tension maximale dépassée sur le ${m.spec.label} (${fmtFr(Math.abs(m.lastV).toFixed(1))} V pour ${m.spec.maxV} V max).`,
          targetId: m.id,
          ids: [m.id]
        });
      } else if (t === "motor" && m.spec.maxV && Math.abs(m.lastV || 0) > m.spec.maxV) {
        issues.push({
          level: "error",
          message: `Tension maximale dépassée sur le ${m.spec.label} (${fmtFr(Math.abs(m.lastV).toFixed(1))} V pour ${m.spec.maxV} V max).`,
          targetId: m.id,
          ids: [m.id]
        });
      }
    }

    // 5. Tension maximale dépassée ou polarité inversée sur condensateur
    for (let i = 0; i < mods.length; i++) {
      const m = mods[i];
      const t = m.spec.type;
      if ((t === "capacitor" || t === "capacitor_np") && m.spec.maxV && Math.abs(m.lastV || 0) > m.spec.maxV) {
        issues.push({
          level: "error",
          message: `Tension maximale dépassée sur le condensateur ${m.spec.label} (${fmtFr(Math.abs(m.lastV).toFixed(1))} V pour ${m.spec.maxV} V max).`,
          targetId: m.id,
          ids: [m.id]
        });
      } else if (t === "capacitor" && state.psu.on && state.psu.wave === "dc" && (m.lastV || 0) < -1.5) {
        issues.push({
          level: "warn",
          message: `Condensateur polarisé ${m.spec.label} branché à l’envers (${fmtFr(m.lastV.toFixed(1))} V). Inversez sa polarité.`,
          targetId: m.id,
          ids: [m.id]
        });
      }
    }

    // 6. DEL ou diode branchée à l'envers (en régime DC)
    if (state.psu.on && state.psu.wave === "dc") {
      for (let i = 0; i < mods.length; i++) {
        const m = mods[i];
        const t = m.spec.type;
        if ((t === "led" || t === "diode" || t === "schottky") && (m.lastV || 0) < -0.5 && Math.abs(m.lastI || 0) < 0.001) {
          issues.push({
            level: "warn",
            message: `${t === "led" ? "DEL" : (t === "schottky" ? "Diode Schottky" : "Diode")} « ${m.spec.label} » branchée à l’envers : elle bloque le courant. Cliquez sur « Inverser » dans sa fiche.`,
            targetId: m.id,
            ids: [m.id]
          });
        }
      }
    }

    // 7. Circuit ouvert (et où)
    if (state.circuitAnalysis.label === "Circuit ouvert") {
      const hasPsuP = state.cables.some(c => c.from === "J:PSU+" || c.to === "J:PSU+");
      const hasPsuN = state.cables.some(c => c.from === "J:PSU-" || c.to === "J:PSU-");

      if (!hasPsuP) {
        issues.push({
          level: "warn",
          message: "Circuit ouvert : la borne +V de l’alimentation n’est reliée à aucun point de la platine.",
          targetId: null,
          ids: []
        });
      } else if (!hasPsuN) {
        issues.push({
          level: "warn",
          message: "Circuit ouvert : la borne GND de l’alimentation n’est reliée à aucun point de la platine.",
          targetId: null,
          ids: []
        });
      } else {
        // Cherche un interrupteur / poussoir ouvert qui coupe une boucle possible entre +V et GND
        const openSw = findBlockingOpenSwitch(mods, cUf);
        if (openSw) {
          const swName = openSw.spec.type === "pushbutton" ? "bouton poussoir" : "interrupteur";
          issues.push({
            level: "warn",
            message: `Circuit ouvert au niveau du ${swName} surligné : fermez-le pour laisser passer le courant.`,
            targetId: openSw.id,
            ids: [openSw.id]
          });
        } else {
          // Repère un éventuel module dont une borne n'est pas reliée au réseau +V/GND
          const hanging = findHangingModule(mods, cUf);
          if (hanging) {
            issues.push({
              level: "warn",
              message: `Circuit ouvert au niveau de « ${hanging.spec.label} » : vérifiez ses cordons de raccordement.`,
              targetId: hanging.id,
              ids: [hanging.id]
            });
          } else {
            issues.push({
              level: "warn",
              message: "Circuit ouvert : la boucle entre +V et GND est interrompue. Vérifiez le câblage entre les blocs.",
              targetId: null,
              ids: []
            });
          }
        }
      }
    }

    if (!issues.length) {
      return {
        level: "ok",
        message: "Circuit conforme — aucune anomalie détectée.",
        targetId: null,
        ids: [],
        count: 0
      };
    }

    // Priorise les erreurs critiques avant les avertissements
    issues.sort((a, b) => (a.level === "error" ? 0 : 1) - (b.level === "error" ? 0 : 1));
    const top = issues[0];
    return {
      level: top.level,
      message: top.message,
      targetId: top.targetId,
      ids: top.ids,
      count: issues.length
    };
  }

  function findBlockingOpenSwitch(mods, cUf) {
    const pC = cUf.find("J:PSU+");
    const nC = cUf.find("J:PSU-");
    const adj = {};
    for (let i = 0; i < mods.length; i++) {
      const m = mods[i];
      if (m.spec.type === "fuse" && m.blown) continue;
      if (isMultiPinSpec(m.spec)) continue;
      const u = cUf.find(endpointToBase(m.sockA));
      const v = cUf.find(endpointToBase(m.sockB));
      if (u === v) continue;
      (adj[u] = adj[u] || []).push({ m, nxt: v });
      (adj[v] = adj[v] || []).push({ m, nxt: u });
    }
    const vis = new Set([pC]);
    const prev = {};
    const q = [pC];
    let head = 0;
    while (head < q.length) {
      const cur = q[head++];
      if (cur === nC) break;
      const list = adj[cur] || [];
      for (let i = 0; i < list.length; i++) {
        const step = list[i];
        if (!vis.has(step.nxt)) {
          vis.add(step.nxt);
          prev[step.nxt] = { from: cur, mod: step.m };
          q.push(step.nxt);
        }
      }
    }
    if (!vis.has(nC)) return null;
    let cur = nC;
    while (cur !== pC && prev[cur]) {
      const m = prev[cur].mod;
      if ((m.spec.type === "switch" || m.spec.type === "pushbutton") && !m.closed) return m;
      cur = prev[cur].from;
    }
    return null;
  }

  function findHangingModule(mods, cUf) {
    const touched = {};
    for (let i = 0; i < state.cables.length; i++) {
      const c = state.cables[i];
      touched[cUf.find(endpointToBase(c.from))] = true;
      touched[cUf.find(endpointToBase(c.to))] = true;
    }
    const deg = {};
    for (let i = 0; i < mods.length; i++) {
      const socks = getModPinSockets(mods[i]);
      for (let s = 0; s < socks.length; s++) {
        const r = cUf.find(endpointToBase(socks[s]));
        deg[r] = (deg[r] || 0) + 1;
      }
    }
    for (let i = 0; i < mods.length; i++) {
      const m = mods[i];
      const socks = getModPinSockets(m);
      for (let s = 0; s < socks.length; s++) {
        const r = cUf.find(endpointToBase(socks[s]));
        if (!touched[r] && deg[r] <= 1) return m;
      }
    }
    return null;
  }

  function applyHighlights(ids) {
    for (let i = 0; i < _highlightedIds.length; i++) {
      const oldId = _highlightedIds[i];
      const entry = moduleElMap.get(oldId);
      if (entry) entry.root.classList.remove("diag-highlight");
    }
    const schSvg = document.getElementById("schematicSvg");
    if (schSvg) {
      const prev = schSvg.querySelectorAll(".sch-comp.is-diag");
      for (let i = 0; i < prev.length; i++) prev[i].classList.remove("is-diag");
    }

    _highlightedIds = ids.slice();
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      const entry = moduleElMap.get(id);
      if (entry) entry.root.classList.add("diag-highlight");
      if (schSvg) {
        const grp = schSvg.querySelector(`.sch-comp[data-mod-id="${id}"]`);
        if (grp) grp.classList.add("is-diag");
      }
    }
  }

  function update() {
    const banner = document.getElementById("diagBanner");
    const textEl = document.getElementById("diagText");
    const focusBtn = document.getElementById("diagFocusBtn");
    if (!banner || !textEl) return;

    const res = analyzeDiagnostics();
    const sig = res.level + "|" + res.message + "|" + res.ids.join(",") + "|" + res.count;
    if (sig === _lastSig) {
      // Réapplique quand même les classes après un re-render complet de la platine/schéma
      applyHighlights(res.ids);
      return;
    }
    _lastSig = sig;
    _primaryTargetId = res.targetId;

    banner.className = "diag-banner is-" + res.level;
    const suffix = res.count > 1 ? ` (+${res.count - 1} autre${res.count > 2 ? "s" : ""})` : "";
    textEl.textContent = res.message + suffix;

    if (focusBtn) {
      focusBtn.hidden = !res.targetId;
    }

    applyHighlights(res.ids);
  }

  function bindEvents() {
    const focusBtn = document.getElementById("diagFocusBtn");
    if (focusBtn) {
      focusBtn.addEventListener("click", () => {
        if (!_primaryTargetId) return;
        const exists = state.modules.some(m => m.id === _primaryTargetId);
        if (!exists) return;
        state.selectedModuleId = _primaryTargetId;
        renderPlacedModules();
        renderInspector();
      });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindEvents);
  } else {
    bindEvents();
  }

  window.STEDiagnostics = { update, analyze: analyzeDiagnostics };
})();
