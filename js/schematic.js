"use strict";

/* ==========================================================================
   STE-Lab — Schéma électrique automatique (IEC 60617, temps réel)
   Génère un schéma fidèle pour les montages en série et en dérivation.
   Si le réseau est trop complexe (mixte/pont/boucles multiples), un message
   explicite s'affiche à la place d'un schéma trompeur.
   ========================================================================== */

(function () {
  const SVG_NS = "http://www.w3.org/2000/svg";
  const _cache = { sig: "", voltages: {}, states: {}, psuLabel: "", flowDurs: {} };
  const _motionMq = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  let _reducedMotion = !!(_motionMq && _motionMq.matches);
  let _flowEnabled = false;
  let _parallelItems = [];
  let _lastKind = "";
  let _isRendering = false;
  let _renderPending = false;

  function computeFlowDuration(absI) {
    if (!state.psu.on || !Number.isFinite(absI) || absI < 1e-5) return 0;
    const tNorm = Math.max(0, Math.min(1, (Math.log10(absI) + 5) / 5));
    return Number((3.2 - tNorm * (3.2 - 0.35)).toFixed(2));
  }

  function buildArrow(x, y, dir, flowKey) {
    // dir: "right", "left", "down", "up"
    let pts = "";
    if (dir === "right") pts = `${x - 4},${y - 4.5} ${x + 5},${y} ${x - 4},${y + 4.5}`;
    else if (dir === "left") pts = `${x + 4},${y - 4.5} ${x - 5},${y} ${x + 4},${y + 4.5}`;
    else if (dir === "down") pts = `${x - 4.5},${y - 4} ${x},${y + 5} ${x + 4.5},${y - 4}`;
    else pts = `${x - 4.5},${y + 4} ${x},${y - 5} ${x + 4.5},${y + 4}`;
    const attrs = { points: pts, class: "sch-flow-arrow" };
    if (flowKey) attrs["data-flow-arrow"] = flowKey;
    return el("polygon", attrs);
  }

  function syncFlowButton() {
    const btn = document.getElementById("currentFlowBtn");
    const legend = document.getElementById("schFlowLegend");
    const svg = document.getElementById("schematicSvg");
    const isMultiPin = _lastKind === "multipin";
    const active = _flowEnabled && !_reducedMotion && !isMultiPin;
    if (btn) {
      btn.disabled = _reducedMotion || isMultiPin;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
      btn.title = _reducedMotion
        ? "Animation désactivée par le réglage système de réduction des animations."
        : (isMultiPin
          ? "Animation du courant disponible uniquement en schéma série ou dérivation."
          : (active ? "Masquer l’animation du courant" : "Afficher l’animation du sens conventionnel du courant"));
    }
    if (svg) svg.classList.toggle("flow-on", active);
    if (legend) {
      const visible = active && svg && svg.style.display !== "none";
      legend.hidden = !visible;
      if (visible) {
        legend.textContent = state.psu.wave === "dc"
          ? "→ Sens conventionnel (+ vers −) · vitesse liée à l’intensité (bornée)."
          : "⇄ Courant alternatif : sens périodiquement inversé · vitesse liée à l’intensité.";
      }
    }
  }

  function el(tag, attrs) {
    const node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      for (const k in attrs) node.setAttribute(k, attrs[k]);
    }
    return node;
  }

  function refPrefix(type) {
    if (type === "resistor") return "R";
    if (type === "pot" || type === "rheostat") return "RV";
    if (type === "ldr") return "LDR";
    if (type === "ntc") return "CTN";
    if (type === "ptc") return "CTP";
    if (type === "buzzer") return "BZ";
    if (type === "motor") return "M";
    if (type === "capacitor" || type === "capacitor_np") return "C";
    if (type === "inductor") return "L";
    if (type === "diode" || type === "schottky") return "D";
    if (type === "photodiode") return "PD";
    if (type === "zener") return "Z";
    if (type === "led") return "DEL";
    if (type === "lamp") return "H";
    if (type === "switch") return "S";
    if (type === "spdt") return "S";
    if (type === "relay") return "K";
    if (type === "pushbutton") return "BP";
    if (type === "fuse") return "F";
    if (type === "bridge") return "BR";
    if (type === "npn" || type === "pnp" || type === "mosfet") return "Q";
    if (type === "transformer") return "T";
    if (type === "opamp" || type === "ne555") return "U";
    return "M";
  }

  function shortModLabel(mod, designator) {
    const t = mod.spec.type;
    if (t === "switch") return `${designator} · ${mod.closed ? "Fermé" : "Ouvert"}`;
    if (t === "spdt") return `${designator} · ${mod.closed ? "COM→NO" : "COM→NC"}`;
    if (t === "relay") return `${designator} · ${mod.energized ? "Collé" : "Repos"}`;
    if (t === "pushbutton") return `${designator} · ${mod.closed ? "Appuyé" : "Relâché"}`;
    if (t === "fuse") return `${designator} · ${mod.blown ? "Grillé" : Math.round(mod.spec.iMax * 1000) + " mA"}`;
    if (t === "pot" || t === "rheostat") return `${designator} · ${formatResistance(Math.round(mod.ratio * mod.spec.maxR))}`;
    if (t === "ldr") return `${designator} · ${formatResistance(getLdrR(mod))}`;
    if (t === "ntc") return `${designator} · ${formatResistance(getNtcR(mod))}`;
    if (t === "ptc") return `${designator} · ${formatResistance(getPtcR(mod))}`;
    if (t === "buzzer") return `${designator} · ${mod.spec.vNom} V`;
    if (t === "motor") return `${designator} · ${mod.spec.vNom} V`;
    if (t === "photodiode") return `${designator} · ${Math.round((mod.light ?? 0.5) * 100)} %`;
    if (t === "bridge") return `${designator} · Pont diodes`;
    if (t === "npn") return `${designator} · NPN`;
    if (t === "pnp") return `${designator} · PNP`;
    if (t === "mosfet") return `${designator} · MOSFET N`;
    if (t === "transformer") {
      const r = Number.isFinite(mod.ratio) ? mod.ratio : (mod.spec.ratio || 0.5);
      return `${designator} · Transfo 1:${String(r.toFixed(1)).replace(".", ",")}`;
    }
    if (t === "opamp") return `${designator} · AOP`;
    if (t === "ne555") return `${designator} · NE555`;
    if (t === "lamp") return `${designator} · ${mod.spec.vNom} V`;
    if (t === "led") {
      const cName = mod.spec.color === "green" ? "Verte"
        : (mod.spec.color === "yellow" ? "Jaune"
        : (mod.spec.color === "blue" ? "Bleue" : "Rouge"));
      return `${designator} · ${cName}`;
    }
    return `${designator} · ${mod.spec.label}`;
  }

  function getMultiPinReadout(mod) {
    const t = mod.spec.type;
    if (t === "spdt") return mod.closed ? "NO actif" : "NC actif";
    if (t === "relay") return `${mod.energized ? "Collé" : "Repos"} · ${formatVolt(mod.lastVCoil ?? mod.lastV)}`;
    if (t === "bridge") return `U+− ${formatVolt(mod.lastV)}`;
    if (t === "npn" || t === "pnp") return `${mod.lastRegime || "Repos"} · Vce ${formatVolt(mod.lastVce ?? mod.lastV)}`;
    if (t === "mosfet") return `${mod.lastRegime || "Repos"} · Vds ${formatVolt(mod.lastVds ?? mod.lastV)}`;
    if (t === "transformer") return `S ${formatVolt(mod.lastVSec ?? mod.lastV)}${mod.lastIsAc ? " AC" : " (DC bloqué)"}`;
    if (t === "opamp") return `${mod.lastState || "Repos"} · OUT ${formatVolt(mod.lastVout ?? mod.lastV)}`;
    if (t === "ne555") {
      const vOut = mod.lastPinV && Number.isFinite(mod.lastPinV.OUT) ? mod.lastPinV.OUT : 0;
      return `${mod.powered ? (mod.ffQ ? "OUT Haut" : "OUT Bas") : "Non alim."} · ${formatVolt(vOut)}`;
    }
    return formatVolt(mod.lastV);
  }

  function assignDesignators(items) {
    const counts = {};
    const map = {};
    for (let i = 0; i < items.length; i++) {
      const m = items[i].mod;
      const p = refPrefix(m.spec.type);
      counts[p] = (counts[p] || 0) + 1;
      map[m.id] = p + counts[p];
    }
    return map;
  }

  function formatVolt(v) {
    const abs = Math.abs(v || 0);
    return String(abs.toFixed(2)).replace(".", ",") + " V";
  }

  function formatPsuLine() {
    if (!state.psu.on) return "Alim OFF";
    const v = String(state.psu.voltage.toFixed(1)).replace(".", ",") + " V";
    if (state.psu.wave === "dc") return v + " DC";
    return v + " · " + state.psu.freq + " Hz";
  }

  function getModStatus(mod) {
    if (mod.blown || mod.overloaded) return "fault";
    if (typeof isModuleActiveState === "function" && isModuleActiveState(mod)) return "active";
    return "idle";
  }

  /* Analyse topologique dédiée au schéma (conserve interrupteurs, poussoirs et fusibles) */
  function analyzeForSchematic() {
    if (typeof isMultiPinSpec === "function" && state.modules.some(m => isMultiPinSpec(m.spec))) {
      return analyzeMultiPinSchematic();
    }

    const parent = {};
    for (let i = 0; i < BASE_NODES.length; i++) parent[BASE_NODES[i]] = BASE_NODES[i];
    function find(x) { return parent[x] === x ? x : (parent[x] = find(parent[x])); }
    function union(a, b) { const ra = find(a), rb = find(b); if (ra !== rb) parent[rb] = ra; }

    for (let i = 0; i < state.cables.length; i++) {
      const c = state.cables[i];
      union(endpointToBase(c.from), endpointToBase(c.to));
    }
    // Les cavaliers blancs sont des fils directs (pont R ≈ 0 Ω)
    for (let i = 0; i < state.modules.length; i++) {
      const m = state.modules[i];
      if (m.spec.type === "jumper") union(endpointToBase(m.sockA), endpointToBase(m.sockB));
    }

    const pNode = find("J:PSU+");
    const nNode = find("J:PSU-");
    if (pNode === nNode) {
      return {
        kind: "short",
        message: "Court-circuit direct entre +V et GND : retirez la liaison qui relie directement les deux bornes de l’alimentation."
      };
    }

    if (!state.modules.length) {
      return { kind: "empty", message: "Aucun module sur la platine. Posez un composant relié à l’alimentation pour voir son schéma." };
    }

    const realEdges = [];
    for (let i = 0; i < state.modules.length; i++) {
      const m = state.modules[i];
      if (m.spec.type === "jumper") continue;
      const u = find(endpointToBase(m.sockA));
      const v = find(endpointToBase(m.sockB));
      if (u === v) continue;
      realEdges.push({ mod: m, u, v });
    }

    if (!realEdges.length) {
      return { kind: "empty", message: "Aucun dipôle actif entre deux blocs distincts." };
    }

    // Construire la liste d'adjacence et conserver les arêtes sur un chemin simple entre pNode et nNode
    const adj = {};
    for (let i = 0; i < realEdges.length; i++) {
      const e = realEdges[i];
      (adj[e.u] = adj[e.u] || []).push(e);
      (adj[e.v] = adj[e.v] || []).push(e);
    }

    const bfsDist = (start) => {
      const dist = {};
      dist[start] = 0;
      const q = [start];
      let head = 0;
      while (head < q.length) {
        const cur = q[head++];
        const list = adj[cur] || [];
        for (let i = 0; i < list.length; i++) {
          const e = list[i];
          const nxt = e.u === cur ? e.v : e.u;
          if (dist[nxt] === undefined) {
            dist[nxt] = dist[cur] + 1;
            q.push(nxt);
          }
        }
      }
      return dist;
    };

    const distP = bfsDist(pNode);
    if (distP[nNode] === undefined) {
      return {
        kind: "disconnected",
        message: "Circuit non raccordé entre +V et GND : reliez les deux bornes de l’alimentation à votre montage pour afficher le schéma."
      };
    }

    // Élagage itératif des branches mortes (nœuds de degré 1 autres que pNode et nNode)
    let active = realEdges.filter(e => distP[e.u] !== undefined && distP[e.v] !== undefined);
    let pruned = true;
    while (pruned) {
      pruned = false;
      const deg = {};
      for (let i = 0; i < active.length; i++) {
        deg[active[i].u] = (deg[active[i].u] || 0) + 1;
        deg[active[i].v] = (deg[active[i].v] || 0) + 1;
      }
      const next = active.filter(e => {
        const uDead = e.u !== pNode && e.u !== nNode && deg[e.u] <= 1;
        const vDead = e.v !== pNode && e.v !== nNode && deg[e.v] <= 1;
        return !uDead && !vDead;
      });
      if (next.length !== active.length) {
        active = next;
        pruned = true;
      }
    }

    const detachedCount = realEdges.length - active.length;

    // Vérification : Dérivation pure (toutes les branches relient directement pNode et nNode)
    const allDirect = active.length >= 2 && active.every(e =>
      (e.u === pNode && e.v === nNode) || (e.u === nNode && e.v === pNode)
    );
    if (allDirect) {
      const branches = active.map(e => ({
        mod: e.mod,
        flip: e.u !== pNode
      }));
      return { kind: "parallel", items: branches, detachedCount };
    }

    // Vérification : Série pure (chaîne simple unique de pNode à nNode)
    const deg = {};
    const activeAdj = {};
    for (let i = 0; i < active.length; i++) {
      const e = active[i];
      deg[e.u] = (deg[e.u] || 0) + 1;
      deg[e.v] = (deg[e.v] || 0) + 1;
      (activeAdj[e.u] = activeAdj[e.u] || []).push(e);
      (activeAdj[e.v] = activeAdj[e.v] || []).push(e);
    }

    const isPureSeries =
      active.length >= 1 &&
      deg[pNode] === 1 &&
      deg[nNode] === 1 &&
      Object.keys(deg).every(n => n === pNode || n === nNode || deg[n] === 2);

    if (isPureSeries) {
      const ordered = [];
      const used = new Set();
      let cur = pNode;
      while (cur !== nNode && ordered.length < active.length + 1) {
        const list = activeAdj[cur] || [];
        const edge = list.find(e => !used.has(e.mod.id));
        if (!edge) break;
        used.add(edge.mod.id);
        ordered.push({ mod: edge.mod, flip: edge.u !== cur });
        cur = edge.u === cur ? edge.v : edge.u;
      }
      if (cur === nNode && ordered.length === active.length) {
        return { kind: "series", items: ordered, detachedCount };
      }
    }

    return {
      kind: "complex",
      message: "Montage mixte ou complexe : pour éviter toute erreur, seuls les montages en série ou en dérivation sont tracés automatiquement pour le moment."
    };
  }

  function analyzeMultiPinSchematic() {
    const parent = {};
    for (let i = 0; i < BASE_NODES.length; i++) parent[BASE_NODES[i]] = BASE_NODES[i];
    function find(x) {
      if (parent[x] === undefined) parent[x] = x;
      return parent[x] === x ? x : (parent[x] = find(parent[x]));
    }
    function union(a, b) {
      const ra = find(a), rb = find(b);
      if (ra !== rb) parent[rb] = ra;
    }

    for (let i = 0; i < state.cables.length; i++) {
      const c = state.cables[i];
      union(endpointToBase(c.from), endpointToBase(c.to));
    }
    for (let i = 0; i < state.modules.length; i++) {
      const m = state.modules[i];
      if (m.spec.type === "jumper") union(endpointToBase(m.sockA), endpointToBase(m.sockB));
    }

    const pRoot = find("J:PSU+");
    const nRoot = find("J:PSU-");
    const shortCircuit = pRoot === nRoot;

    const rootCounts = {};
    const bump = (r) => { rootCounts[r] = (rootCounts[r] || 0) + 1; };
    const instJacks = [
      ["J:PSU+", "+V"], ["J:PSU-", "GND"],
      ["J:DMM+", "DMM+"], ["J:DMM-", "DMM−"],
      ["J:OSC_CH1", "CH1"], ["J:OSC_CH2", "CH2"], ["J:OSC_GND", "OSC"]
    ];
    for (let i = 0; i < instJacks.length; i++) {
      const jk = instJacks[i][0];
      if (BASE_NODES.includes(jk)) bump(find(jk));
    }

    const mods = state.modules.filter(m => m.spec.type !== "jumper");
    const orderedMods = mods.filter(m => isMultiPinSpec(m.spec)).concat(mods.filter(m => !isMultiPinSpec(m.spec)));
    const rawEntries = [];
    for (let i = 0; i < orderedMods.length; i++) {
      const m = orderedMods[i];
      const terminals = [];
      if (isMultiPinSpec(m.spec) && typeof getOrderedModPins === "function") {
        const pinList = getOrderedModPins(m);
        for (let p = 0; p < pinList.length; p++) {
          const r = find(endpointToBase(pinList[p].sock));
          bump(r);
          terminals.push({ name: pinList[p].name, root: r });
        }
      } else {
        const rA = find(endpointToBase(m.sockA));
        const rB = find(endpointToBase(m.sockB));
        bump(rA);
        bump(rB);
        terminals.push({ name: "A", root: rA }, { name: "B", root: rB });
      }
      rawEntries.push({ mod: m, terminals });
    }

    const rootLabels = {};
    if (shortCircuit) {
      rootLabels[pRoot] = "+V/GND";
    } else {
      rootLabels[pRoot] = "+V";
      rootLabels[nRoot] = "GND";
    }
    for (let i = 2; i < instJacks.length; i++) {
      const [jk, lbl] = instJacks[i];
      if (!BASE_NODES.includes(jk)) continue;
      const r = find(jk);
      if (!rootLabels[r] && rootCounts[r] >= 2) rootLabels[r] = lbl;
    }

    let netIdx = 1;
    const namedNets = [];
    const items = rawEntries.map(entry => {
      const terminals = entry.terminals.map(t => {
        const r = t.root;
        let net = rootLabels[r];
        let kind = "net";
        if (r === pRoot && !shortCircuit) kind = "pos";
        else if (r === nRoot && !shortCircuit) kind = "gnd";
        else if (shortCircuit && r === pRoot) kind = "short";
        if (!net) {
          if (rootCounts[r] >= 2) {
            net = "N" + (netIdx++);
            rootLabels[r] = net;
            namedNets.push({ name: net, root: r });
          } else {
            net = "libre";
            kind = "free";
          }
        }
        return { name: t.name, net, kind, root: r };
      });
      return { mod: entry.mod, terminals };
    });

    return {
      kind: "multipin",
      items,
      namedNets,
      shortCircuit,
      message: shortCircuit
        ? "Court-circuit direct entre +V et GND : retirez la liaison directe entre les deux bornes de l’alimentation."
        : "Schéma fonctionnel multi-bornes (nœuds équipotentiels : +V, GND, N1…)."
    };
  }

  function buildNestedSymbol(mod, cx, cy, angleDeg, mirrorX) {
    const glow = typeof computeModuleGlow === "function" ? computeModuleGlow(mod) : 0;
    const specCopy = { ...mod.spec, closed: mod.closed, glow, blown: !!mod.blown, overloaded: !!mod.overloaded };
    const raw = getSymbolSvg(specCopy, false);
    const match = raw.match(/<svg[^>]*>([\s\S]*)<\/svg>/i);
    if (!match) return el("g");

    const w = 64, h = 34;
    const inner = el("svg", {
      x: (cx - w / 2).toFixed(1),
      y: (cy - h / 2).toFixed(1),
      width: w,
      height: h,
      viewBox: "0 0 46 24",
      preserveAspectRatio: "xMidYMid meet",
      fill: "none",
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    });
    inner.innerHTML = match[1];

    if (!angleDeg && !mirrorX) return inner;
    const tParts = [];
    if (angleDeg) tParts.push(`rotate(${angleDeg} ${cx.toFixed(1)} ${cy.toFixed(1)})`);
    if (mirrorX) tParts.push(`translate(${(2 * cx).toFixed(1)} 0) scale(-1 1)`);
    const g = el("g", { transform: tParts.join(" ") });
    g.appendChild(inner);
    return g;
  }

  function buildPsuSymbol(x, yTop, yBot) {
    const g = el("g", { class: "sch-psu" });
    const midY = (yTop + yBot) / 2;
    const r = 19;

    // Fils verticaux haut et bas autour de la source
    g.appendChild(el("line", { x1: x, y1: yTop, x2: x, y2: midY - r, stroke: "#1B1B1F", "stroke-width": 2.4 }));
    g.appendChild(el("line", { x1: x, y1: midY + r, x2: x, y2: yBot, stroke: "#1B1B1F", "stroke-width": 2.4 }));

    // Cercle générateur IEC
    g.appendChild(el("circle", {
      cx: x, cy: midY, r,
      fill: state.psu.on ? "#FFFEFB" : "#E6E3D9",
      stroke: state.psu.on ? "#1B1B1F" : "#6B7280",
      "stroke-width": 2.4
    }));

    if (state.psu.wave === "dc") {
      // Polarités + / −
      const plus = el("text", { x: x, y: midY - 4, "text-anchor": "middle", class: "sch-psu-sym", fill: "#E5484D" });
      plus.textContent = "+";
      const minus = el("text", { x: x, y: midY + 13, "text-anchor": "middle", class: "sch-psu-sym", fill: "#1B1B1F" });
      minus.textContent = "−";
      g.appendChild(plus);
      g.appendChild(minus);
    } else {
      // Onde sinusoïdale AC
      g.appendChild(el("path", {
        d: `M ${x - 10} ${midY} C ${x - 5} ${midY - 9}, ${x} ${midY - 9}, ${x} ${midY} C ${x} ${midY + 9}, ${x + 5} ${midY + 9}, ${x + 10} ${midY}`,
        fill: "none",
        stroke: "#2563EB",
        "stroke-width": 2.2,
        "stroke-linecap": "round"
      }));
    }

    // Marqueurs + / − extérieurs
    const tagP = el("text", { x: x + 10, y: yTop - 6, class: "sch-rail-tag", fill: "#E5484D" });
    tagP.textContent = "+V";
    const tagN = el("text", { x: x + 10, y: yBot + 14, class: "sch-rail-tag", fill: "#1B1B1F" });
    tagN.textContent = "GND";
    g.appendChild(tagP);
    g.appendChild(tagN);

    // Valeur affichée
    const vTxt = el("text", { x: x, y: midY + r + 15, "text-anchor": "middle", class: "sch-psu-val", id: "schPsuVal" });
    vTxt.textContent = formatPsuLine();
    g.appendChild(vTxt);

    return g;
  }

  function renderSeriesSvg(analysis, svg) {
    const items = analysis.items;
    const designators = assignDesignators(items);
    const n = items.length;
    const stepW = n <= 3 ? 150 : 128;
    const leftX = 76;
    const rightX = Math.max(460, leftX + 70 + n * stepW + 36);
    const yTop = 64;
    const yBot = 166;
    const vbW = rightX + 36;
    const vbH = 198;

    svg.setAttribute("viewBox", `0 0 ${vbW} ${vbH}`);
    svg.appendChild(buildPsuSymbol(leftX, yTop, yBot));

    // Rail inférieur de retour et côté droit
    svg.appendChild(el("path", {
      d: `M ${rightX} ${yTop} L ${rightX} ${yBot} L ${leftX} ${yBot}`,
      fill: "none",
      stroke: "#1B1B1F",
      "stroke-width": 2.4,
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    }));

    // Couche d'animation du courant (série : boucle complète +V → GND)
    const flowLayer = el("g", { class: "sch-flow-layer", "aria-hidden": "true" });
    flowLayer.appendChild(el("path", {
      d: `M ${leftX} ${yTop} L ${rightX} ${yTop} L ${rightX} ${yBot} L ${leftX} ${yBot}`,
      class: "sch-flow-path",
      "data-flow-key": "series"
    }));
    const arrowTopX = leftX + 26;
    const arrowBotX = (leftX + rightX) / 2;
    flowLayer.appendChild(buildArrow(arrowTopX, yTop, "right", "series"));
    flowLayer.appendChild(buildArrow(rightX, (yTop + yBot) / 2, "down", "series"));
    flowLayer.appendChild(buildArrow(arrowBotX, yBot, "left", "series"));
    svg.appendChild(flowLayer);
    _parallelItems = [];

    const startX = leftX + 54;
    const endX = rightX - 24;
    const span = endX - startX;
    let prevX = leftX;

    for (let i = 0; i < n; i++) {
      const { mod, flip } = items[i];
      const cx = startX + ((i + 0.5) / n) * span;
      const symHalf = 29;

      // Fil depuis le point précédent jusqu'au symbole
      svg.appendChild(el("line", {
        x1: prevX.toFixed(1), y1: yTop, x2: (cx - symHalf).toFixed(1), y2: yTop,
        stroke: "#1B1B1F", "stroke-width": 2.4
      }));
      prevX = cx + symHalf;

      const status = getModStatus(mod);
      const grp = el("g", {
        class: "sch-comp"
          + (state.selectedModuleId === mod.id ? " is-selected" : "")
          + (status === "active" ? " is-active" : "")
          + (status === "fault" ? " is-fault" : ""),
        "data-mod-id": mod.id,
        role: "button",
        tabindex: "0",
        "aria-label": `${shortModLabel(mod, designators[mod.id])} ${formatVolt(mod.lastV)}`
      });

      // Zone tactile généreuse
      grp.appendChild(el("rect", {
        x: (cx - 46).toFixed(1), y: (yTop - 32).toFixed(1),
        width: 92, height: 84, rx: 10,
        class: "sch-hit-box"
      }));

      grp.appendChild(buildNestedSymbol(mod, cx, yTop, 0, flip));

      const lbl = el("text", { x: cx.toFixed(1), y: (yTop - 22).toFixed(1), "text-anchor": "middle", class: "sch-label" });
      lbl.textContent = shortModLabel(mod, designators[mod.id]);
      grp.appendChild(lbl);

      const val = el("text", {
        x: cx.toFixed(1), y: (yTop + 34).toFixed(1), "text-anchor": "middle",
        class: "sch-volt", "data-sch-volt": mod.id
      });
      val.textContent = ` ${formatVolt(mod.lastV)}`;
      grp.appendChild(val);

      svg.appendChild(grp);
    }

    // Dernier tronçon jusqu'au rail droit
    svg.appendChild(el("line", {
      x1: prevX.toFixed(1), y1: yTop, x2: rightX, y2: yTop,
      stroke: "#1B1B1F", "stroke-width": 2.4
    }));
  }

  function renderParallelSvg(analysis, svg) {
    const items = analysis.items;
    const designators = assignDesignators(items);
    const n = items.length;
    const leftX = 76;
    const spacing = n <= 3 ? 164 : 132;
    const firstBranchX = 216;
    const lastBranchX = firstBranchX + (n - 1) * spacing;
    const vbW = Math.max(500, lastBranchX + 104);
    const yTop = 44;
    const yBot = 186;
    const midY = (yTop + yBot) / 2;
    const vbH = 218;

    svg.setAttribute("viewBox", `0 0 ${vbW} ${vbH}`);
    svg.appendChild(buildPsuSymbol(leftX, yTop, yBot));

    // Bus +V (haut) et GND (bas)
    svg.appendChild(el("line", { x1: leftX, y1: yTop, x2: lastBranchX, y2: yTop, stroke: "#1B1B1F", "stroke-width": 2.4 }));
    svg.appendChild(el("line", { x1: leftX, y1: yBot, x2: lastBranchX, y2: yBot, stroke: "#1B1B1F", "stroke-width": 2.4 }));

    // Couche d'animation du courant (dérivation : bus segmentés + branches indépendantes)
    const flowLayer = el("g", { class: "sch-flow-layer", "aria-hidden": "true" });
    let prevBusX = leftX;
    for (let i = 0; i < n; i++) {
      const bx = firstBranchX + i * spacing;
      flowLayer.appendChild(el("path", {
        d: `M ${prevBusX} ${yTop} L ${bx} ${yTop}`,
        class: "sch-flow-path",
        "data-flow-key": `busTop_${i}`
      }));
      flowLayer.appendChild(el("path", {
        d: `M ${bx} ${yBot} L ${prevBusX} ${yBot}`,
        class: "sch-flow-path",
        "data-flow-key": `busBot_${i}`
      }));
      flowLayer.appendChild(buildArrow((prevBusX + bx) / 2, yTop, "right", `busTop_${i}`));
      flowLayer.appendChild(buildArrow((prevBusX + bx) / 2, yBot, "left", `busBot_${i}`));
      prevBusX = bx;
    }
    svg.appendChild(flowLayer);
    _parallelItems = items.slice();

    for (let i = 0; i < n; i++) {
      const { mod, flip } = items[i];
      const bx = firstBranchX + i * spacing;
      const symHalf = 29;

      // Points de dérivation (sauf sur le dernier coude)
      if (i < n - 1) {
        svg.appendChild(el("circle", { cx: bx, cy: yTop, r: 3.6, fill: "#1B1B1F" }));
        svg.appendChild(el("circle", { cx: bx, cy: yBot, r: 3.6, fill: "#1B1B1F" }));
      }

      // Fils verticaux au-dessus et en dessous du composant
      svg.appendChild(el("line", { x1: bx, y1: yTop, x2: bx, y2: midY - symHalf, stroke: "#1B1B1F", "stroke-width": 2.4 }));
      svg.appendChild(el("line", { x1: bx, y1: midY + symHalf, x2: bx, y2: yBot, stroke: "#1B1B1F", "stroke-width": 2.4 }));

      // Flux courant sur la branche verticale (vitesse propre à la branche)
      const brFlow = el("g", { class: "sch-flow-layer", "aria-hidden": "true" });
      brFlow.appendChild(el("path", {
        d: `M ${bx} ${yTop} L ${bx} ${yBot}`,
        class: "sch-flow-path",
        "data-flow-key": `br_${mod.id}`
      }));
      brFlow.appendChild(buildArrow(bx, yTop + 18, "down", `br_${mod.id}`));
      svg.appendChild(brFlow);

      const status = getModStatus(mod);
      const grp = el("g", {
        class: "sch-comp"
          + (state.selectedModuleId === mod.id ? " is-selected" : "")
          + (status === "active" ? " is-active" : "")
          + (status === "fault" ? " is-fault" : ""),
        "data-mod-id": mod.id,
        role: "button",
        tabindex: "0",
        "aria-label": `${shortModLabel(mod, designators[mod.id])} ${formatVolt(mod.lastV)}`
      });

      grp.appendChild(el("rect", {
        x: bx - 30, y: midY - 40,
        width: 118, height: 80, rx: 10,
        class: "sch-hit-box"
      }));

      // +90° place sockA en haut (+V), -90° place sockB en haut (+V)
      grp.appendChild(buildNestedSymbol(mod, bx, midY, flip ? -90 : 90, false));

      const lbl = el("text", { x: bx + 26, y: midY - 4, "text-anchor": "start", class: "sch-label" });
      lbl.textContent = shortModLabel(mod, designators[mod.id]);
      grp.appendChild(lbl);

      const val = el("text", {
        x: bx + 26, y: midY + 14, "text-anchor": "start",
        class: "sch-volt", "data-sch-volt": mod.id
      });
      val.textContent = ` ${formatVolt(mod.lastV)}`;
      grp.appendChild(val);

      svg.appendChild(grp);
    }
  }

  function renderMultiPinSvg(analysis, svg) {
    const items = analysis.items;
    const designators = assignDesignators(items);
    const cols = items.length <= 1 ? 1 : 2;
    const padX = 16;
    const gapX = 14;
    const gapY = 12;
    const cardW = cols === 1 ? 468 : 286;
    const vbW = padX * 2 + cols * cardW + (cols - 1) * gapX;
    const headerY = 14;
    const headerH = 38;

    const cardHeights = items.map(it => {
      const nPins = it.terminals.length;
      const rows = Math.ceil(nPins / 2);
      return 64 + rows * 20;
    });

    const rowY = [headerY + headerH + 14];
    const totalRows = Math.ceil(items.length / cols);
    for (let r = 0; r < totalRows; r++) {
      let maxH = 84;
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        if (idx < items.length) maxH = Math.max(maxH, cardHeights[idx]);
      }
      rowY.push(rowY[r] + maxH + gapY);
    }
    const vbH = rowY[totalRows] + 6;

    svg.setAttribute("viewBox", `0 0 ${vbW} ${vbH}`);
    _parallelItems = [];

    // Bandeau supérieur : alimentation & rappel des nœuds
    svg.appendChild(el("rect", {
      x: padX, y: headerY, width: vbW - padX * 2, height: headerH, rx: 8,
      class: "sch-mp-header"
    }));
    const psuTag = el("text", {
      x: padX + 12, y: headerY + 23, class: "sch-psu-val", id: "schPsuVal"
    });
    psuTag.textContent = formatPsuLine();
    svg.appendChild(psuTag);

    const legendX = vbW - padX - 12;
    const legendTxt = analysis.shortCircuit
      ? "⚠ Court-circuit +V / GND"
      : (analysis.namedNets.length
        ? `Nœuds : +V · GND · ${analysis.namedNets.slice(0, 6).map(n => n.name).join(" · ")}${analysis.namedNets.length > 6 ? "…" : ""}`
        : "Nœuds : +V · GND");
    const legEl = el("text", {
      x: legendX, y: headerY + 23, "text-anchor": "end",
      class: "sch-mp-legend" + (analysis.shortCircuit ? " is-warn" : "")
    });
    legEl.textContent = legendTxt;
    svg.appendChild(legEl);

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const mod = it.mod;
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = padX + col * (cardW + gapX);
      const y = rowY[row];
      const h = cardHeights[i];
      const status = getModStatus(mod);
      const titleTxt = shortModLabel(mod, designators[mod.id]);
      const readTxt = getMultiPinReadout(mod);

      const grp = el("g", {
        class: "sch-comp sch-mp-comp"
          + (state.selectedModuleId === mod.id ? " is-selected" : "")
          + (status === "active" ? " is-active" : "")
          + (status === "fault" ? " is-fault" : ""),
        "data-mod-id": mod.id,
        role: "button",
        tabindex: "0",
        "aria-label": `${titleTxt} ${readTxt}`
      });

      grp.appendChild(el("rect", {
        x, y, width: cardW, height: h, rx: 10,
        class: "sch-hit-box sch-mp-card"
      }));

      // Symbole IEC 60617 à gauche
      grp.appendChild(buildNestedSymbol(mod, x + 39, y + 26, 0, false));

      // Titre et mesure en direct
      const lbl = el("text", { x: x + 78, y: y + 22, class: "sch-label" });
      lbl.textContent = titleTxt;
      grp.appendChild(lbl);

      const val = el("text", {
        x: x + 78, y: y + 38, class: "sch-volt", "data-sch-volt": mod.id
      });
      val.textContent = readTxt;
      grp.appendChild(val);

      // Broches et nœuds équipotentiels
      const pinColW = (cardW - 22) / 2;
      for (let p = 0; p < it.terminals.length; p++) {
        const term = it.terminals[p];
        const pc = p % 2;
        const pr = Math.floor(p / 2);
        const px = x + 11 + pc * (pinColW + 4);
        const py = y + 50 + pr * 20;
        grp.appendChild(el("rect", {
          x: px, y: py, width: pinColW - 4, height: 16, rx: 4,
          class: `sch-mp-pin is-${term.kind}`
        }));
        const pTxt = el("text", {
          x: px + 6, y: py + 11.5, class: `sch-mp-pin-text is-${term.kind}`
        });
        pTxt.textContent = `${term.name} → ${term.net}`;
        grp.appendChild(pTxt);
      }

      svg.appendChild(grp);
    }
  }

  function render() {
    if (_isRendering) {
      _renderPending = true;
      return;
    }

    _isRendering = true;
    try {
      do {
        _renderPending = false;
        renderOnce();
      } while (_renderPending);
    } finally {
      _isRendering = false;
    }
  }

  function renderOnce() {
    const svg = document.getElementById("schematicSvg");
    const msgEl = document.getElementById("schematicMsg");
    const tagEl = document.getElementById("schematicKindTag");
    if (!svg || !msgEl) return;

    const analysis = analyzeForSchematic();
    _lastKind = analysis.kind;
    const sig = JSON.stringify({
      kind: analysis.kind,
      msg: analysis.message || "",
      detached: analysis.detachedCount || 0,
      items: (analysis.items || []).map(it => ({
        id: it.mod.id,
        t: it.mod.spec.type,
        lbl: it.mod.spec.label,
        fl: it.flip,
        cl: it.mod.closed,
        en: !!it.mod.energized,
        pw: !!it.mod.powered,
        ff: !!it.mod.ffQ,
        bl: it.mod.blown,
        rt: it.mod.ratio,
        li: it.mod.light,
        tp: it.mod.temp,
        pins: it.terminals ? it.terminals.map(t => `${t.name}:${t.net}`).join(",") : ""
      })),
      psuW: state.psu.wave,
      psuOn: state.psu.on
    });

    if (tagEl) {
      if (analysis.kind === "series") { tagEl.textContent = "Série"; tagEl.className = "topo-badge topo-series"; }
      else if (analysis.kind === "parallel") { tagEl.textContent = "Dérivation"; tagEl.className = "topo-badge topo-parallel"; }
      else if (analysis.kind === "multipin") { tagEl.textContent = "Multi-bornes"; tagEl.className = "topo-badge topo-mixed"; }
      else if (analysis.kind === "complex") { tagEl.textContent = "Mixte"; tagEl.className = "topo-badge topo-mixed"; }
      else if (analysis.kind === "short") { tagEl.textContent = "Court-circuit"; tagEl.className = "topo-badge badge-err"; }
      else { tagEl.textContent = "Non tracé"; tagEl.className = "topo-badge topo-open"; }
    }

    if (analysis.kind !== "series" && analysis.kind !== "parallel" && analysis.kind !== "multipin") {
      svg.style.display = "none";
      svg.innerHTML = "";
      msgEl.style.display = "block";
      msgEl.textContent = analysis.message || "";
      msgEl.className = "schematic-msg" + (analysis.kind === "short" ? " is-warn" : "");
      _cache.sig = sig;
      _cache.flowDurs = {};
      syncFlowButton();
      return;
    }

    if (sig !== _cache.sig) {
      _cache.sig = sig;
      _cache.voltages = {};
      _cache.states = {};
      _cache.psuLabel = "";
      _cache.flowDurs = {};
      svg.innerHTML = "";
      svg.style.display = "block";

      if (analysis.kind === "series") renderSeriesSvg(analysis, svg);
      else if (analysis.kind === "parallel") renderParallelSvg(analysis, svg);
      else renderMultiPinSvg(analysis, svg);
      for (const item of analysis.items) {
        _cache.states[item.mod.id] = getModStatus(item.mod);
      }

      if (analysis.kind === "multipin") {
        msgEl.style.display = "block";
        msgEl.className = "schematic-msg" + (analysis.shortCircuit ? " is-warn" : " subtle");
        msgEl.textContent = analysis.message;
      } else if (analysis.detachedCount > 0) {
        msgEl.style.display = "block";
        msgEl.className = "schematic-msg subtle";
        msgEl.textContent = `+ ${analysis.detachedCount} module${analysis.detachedCount > 1 ? "s" : ""} hors de la boucle principale non affiché${analysis.detachedCount > 1 ? "s" : ""}.`;
      } else {
        msgEl.style.display = "none";
        msgEl.textContent = "";
      }
    }

    syncSelection();
    syncFlowButton();
    syncLive();
  }

  function syncSelection() {
    const svg = document.getElementById("schematicSvg");
    if (!svg) return;
    const comps = svg.querySelectorAll(".sch-comp");
    for (let i = 0; i < comps.length; i++) {
      comps[i].classList.toggle("is-selected", comps[i].dataset.modId === state.selectedModuleId);
    }
  }

  function syncLive() {
    const svg = document.getElementById("schematicSvg");
    if (!svg || svg.style.display === "none") return;

    const psuTxt = formatPsuLine();
    if (psuTxt !== _cache.psuLabel) {
      _cache.psuLabel = psuTxt;
      const psuValEl = document.getElementById("schPsuVal");
      if (psuValEl) psuValEl.textContent = psuTxt;
    }

    const comps = svg.querySelectorAll(".sch-comp");
    for (let i = 0; i < comps.length; i++) {
      const grp = comps[i];
      const id = grp.dataset.modId;
      const mod = state.modules.find(m => m.id === id);
      if (!mod) continue;

      const vTxt = _lastKind === "multipin" ? getMultiPinReadout(mod) : formatVolt(mod.lastV);
      const labelEl = grp.querySelector(".sch-label");
      if (labelEl) grp.setAttribute("aria-label", `${labelEl.textContent} ${vTxt}`);
      if (_cache.voltages[id] !== vTxt) {
        _cache.voltages[id] = vTxt;
        const vEl = grp.querySelector(`[data-sch-volt="${id}"]`);
        if (vEl) vEl.textContent = _lastKind === "multipin" ? vTxt : ` ${vTxt}`;
      }

      const status = getModStatus(mod);
      if (_cache.states[id] !== status) {
        _cache.states[id] = status;
        grp.classList.toggle("is-active", status === "active");
        grp.classList.toggle("is-fault", status === "fault");
        // Si un composant visuel change d'état, on régénère le symbole
        const stType = mod.spec.type;
        if (stType === "led" || stType === "lamp" || stType === "buzzer" || stType === "photodiode" || stType === "motor"
          || stType === "relay" || stType === "bridge" || stType === "npn" || stType === "pnp"
          || stType === "mosfet" || stType === "transformer" || stType === "opamp" || stType === "ne555") {
          _cache.sig = "";
          render();
          return;
        }
      }

      if (mod.spec.type === "motor" && typeof getMotorSpinInfo === "function") {
        const spin = getMotorSpinInfo(mod);
        grp.classList.toggle("motor-fwd", spin.dir > 0);
        grp.classList.toggle("motor-rev", spin.dir < 0);
        if (spin.dir !== 0) grp.style.setProperty("--motor-dur", spin.dur + "s");
        else grp.style.removeProperty("--motor-dur");
      }
    }

    // Mise à jour de l'animation du courant (bornée, désactivée si reduced-motion ou multi-bornes)
    const flowActive = _flowEnabled && !_reducedMotion && _lastKind !== "multipin";
    if (flowActive) {
      const isAc = state.psu.wave !== "dc";
      svg.classList.toggle("flow-ac", isAc);
      const updatePath = (key, signedI) => {
        const pathEl = svg.querySelector(`.sch-flow-path[data-flow-key="${key}"]`);
        if (!pathEl) return;
        const absI = Math.abs(signedI || 0);
        const dur = computeFlowDuration(absI);
        const stateKey = dur === 0 ? "off" : `${dur}|${isAc ? "ac" : (signedI < 0 ? "rev" : "fwd")}`;
        if (_cache.flowDurs[key] === stateKey) return;
        _cache.flowDurs[key] = stateKey;
        const arrows = svg.querySelectorAll(`.sch-flow-arrow[data-flow-arrow="${key}"]`);
        if (dur === 0) {
          pathEl.classList.add("is-stopped");
          pathEl.classList.remove("is-ac", "is-rev");
          pathEl.style.animationDuration = "";
          for (let a = 0; a < arrows.length; a++) arrows[a].classList.add("is-hidden");
        } else {
          pathEl.classList.remove("is-stopped");
          pathEl.classList.toggle("is-ac", isAc);
          pathEl.classList.toggle("is-rev", !isAc && signedI < 0);
          pathEl.style.animationDuration = dur + "s";
          for (let a = 0; a < arrows.length; a++) arrows[a].classList.remove("is-hidden");
        }
      };

      if (_parallelItems.length) {
        const branchI = _parallelItems.map(it => {
          const cur = it.mod.lastI || 0;
          return it.flip ? -cur : cur;
        });
        for (let i = 0; i < _parallelItems.length; i++) {
          updatePath(`br_${_parallelItems[i].mod.id}`, branchI[i]);
          let downstream = 0;
          for (let j = i; j < branchI.length; j++) downstream += branchI[j];
          updatePath(`busTop_${i}`, downstream);
          updatePath(`busBot_${i}`, downstream);
        }
      } else {
        updatePath("series", state.psu.current || 0);
      }
      syncFlowButton();
    }
  }

  function bindEvents() {
    const svg = document.getElementById("schematicSvg");
    const toggleBtn = document.getElementById("schematicToggleBtn");
    const body = document.getElementById("schematicBody");

    if (svg) {
      const selectFromEvent = (e) => {
        const grp = e.target.closest(".sch-comp");
        if (!grp) return;
        const id = grp.dataset.modId;
        if (!id) return;
        state.selectedModuleId = id;
        renderPlacedModules();
        renderInspector();
        syncSelection();
      };
      svg.addEventListener("click", selectFromEvent);
      svg.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          selectFromEvent(e);
        }
      });
    }

    const flowBtn = document.getElementById("currentFlowBtn");
    if (flowBtn) {
      flowBtn.addEventListener("click", () => {
        if (_reducedMotion) return;
        _flowEnabled = !_flowEnabled;
        _cache.flowDurs = {};
        syncFlowButton();
        syncLive();
      });
    }

    if (_motionMq) {
      const onMotionChange = (ev) => {
        _reducedMotion = !!ev.matches;
        if (_reducedMotion) _flowEnabled = false;
        _cache.flowDurs = {};
        syncFlowButton();
      };
      if (typeof _motionMq.addEventListener === "function") _motionMq.addEventListener("change", onMotionChange);
      else if (typeof _motionMq.addListener === "function") _motionMq.addListener(onMotionChange);
    }

    syncFlowButton();

    if (toggleBtn && body) {
      toggleBtn.addEventListener("click", () => {
        const hidden = body.hidden;
        body.hidden = !hidden;
        toggleBtn.textContent = hidden ? "Replier" : "Afficher";
        toggleBtn.setAttribute("aria-expanded", String(hidden));
        if (hidden) render();
      });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindEvents);
  } else {
    bindEvents();
  }

  window.STESchematic = { render, syncLive, syncSelection };
})();
