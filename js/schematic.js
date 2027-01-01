"use strict";

/* ==========================================================================
   PlatineLab — Schéma électrique automatique (IEC 60617, temps réel)
   - Construit à partir des nœuds électriques réels (indépendant de la position)
   - Décomposition récursive série / parallèle (profondeur illimitée)
   - Repli réseau par nœuds et branches pour circuits non réductibles
     (pont de Wheatstone, pont de diodes, etc.)
   - Symboles IEC, repères (R1, R2…), valeurs, polarité, points de dérivation
   - Défilement et zoom confortables sur PC et téléphone
   ========================================================================== */

(function () {
  const SVG_NS = "http://www.w3.org/2000/svg";
  const _cache = { sig: "", voltages: {}, states: {}, psuLabel: "", flowDurs: {} };
  const _motionMq = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  let _reducedMotion = !!(_motionMq && _motionMq.matches);
  let _flowEnabled = false;
  let _flowItems = [];
  let _lastKind = "";
  let _isRendering = false;
  let _renderPending = false;
  let _zoom = 1;
  let _lastVbW = 0;

  const ZOOM_STEPS = [0.75, 1, 1.25, 1.5, 1.85, 2.25];

  function computeFlowDuration(absI) {
    if (!state.psu.on || !Number.isFinite(absI) || absI < 1e-5) return 0;
    const tNorm = Math.max(0, Math.min(1, (Math.log10(absI) + 5) / 5));
    return Number((3.2 - tNorm * (3.2 - 0.35)).toFixed(2));
  }

  function buildArrow(x, y, dir, flowKey) {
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
    const unsupported = _lastKind === "multipin" || _lastKind === "graph";
    const active = _flowEnabled && !_reducedMotion && !unsupported;
    if (btn) {
      btn.disabled = _reducedMotion || unsupported;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
      btn.title = _reducedMotion
        ? "Animation désactivée par le réglage système de réduction des animations."
        : (unsupported
          ? "Animation du courant disponible sur les schémas série, dérivation et mixtes."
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

  function applyZoomToSvg() {
    const svg = document.getElementById("schematicSvg");
    const resetBtn = document.getElementById("schZoomResetBtn");
    if (resetBtn) resetBtn.textContent = Math.round(_zoom * 100) + " %";
    if (!svg || !_lastVbW) return;
    const isMob = !!window.__STE_IS_MOBILE;
    if (Math.abs(_zoom - 1) < 0.01 && !isMob) {
      svg.style.width = "100%";
      svg.style.minWidth = "";
    } else {
      const baseW = isMob ? Math.max(_lastVbW * 0.88, 360) : Math.max(_lastVbW, 460);
      svg.style.width = Math.round(baseW * _zoom) + "px";
      svg.style.minWidth = Math.round(baseW * _zoom) + "px";
    }
  }

  function el(tag, attrs) {
    const node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      for (const k in attrs) node.setAttribute(k, String(attrs[k]));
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
    if (type === "switch" || type === "spdt") return "S";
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
    if (t === "lamp") {
      const vTxt = (typeof formatDecimalFr === "function" ? formatDecimalFr(mod.spec.vNom || 6, 2) : String(mod.spec.vNom || 6).replace(".", ","));
      const pTxt = Number.isFinite(mod.spec.power)
        ? " · " + (typeof formatDecimalFr === "function" ? formatDecimalFr(mod.spec.power, 2) : String(mod.spec.power).replace(".", ",")) + " W"
        : "";
      return `${designator} · ${vTxt} V${pTxt}`;
    }
    if (t === "buzzer" || t === "motor") return `${designator} · ${mod.spec.vNom} V`;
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
    if (t === "led") {
      const cName = mod.spec.color === "green" ? "Verte"
        : (mod.spec.color === "yellow" ? "Jaune"
        : (mod.spec.color === "blue" ? "Bleue" : "Rouge"));
      return `${designator} · ${cName}`;
    }
    return `${designator} · ${mod.spec.label}`;
  }

  function isPolarizedType(type) {
    return type === "diode" || type === "schottky" || type === "zener" ||
      type === "led" || type === "photodiode" || type === "capacitor" || type === "buzzer";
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
      const m = items[i].mod || items[i];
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

  /* ========================================================================
     Extraction topologique depuis les nœuds électriques réels
     (entièrement indépendante de la position géométrique des modules)
     ======================================================================== */
  function pairKey(a, b) {
    return a < b ? `${a}|${b}` : `${b}|${a}`;
  }

  function reverseSpNode(node) {
    if (node.kind === "edge") {
      return { kind: "edge", u: node.v, v: node.u, mod: node.mod, flip: !node.flip };
    }
    if (node.kind === "series") {
      return {
        kind: "series",
        u: node.v,
        v: node.u,
        children: node.children.slice().reverse().map(reverseSpNode)
      };
    }
    if (node.kind === "parallel") {
      return {
        kind: "parallel",
        u: node.v,
        v: node.u,
        children: node.children.map(reverseSpNode)
      };
    }
    return node;
  }

  function orientSpNode(node, wantU) {
    return node.u === wantU ? node : reverseSpNode(node);
  }

  function canonicalSpKey(node) {
    if (node.kind === "edge") {
      const m = node.mod;
      const val = m.spec.type === "lamp"
        ? `${m.spec.vNom || 6}V_${m.spec.power || 1.8}W`
        : (Number.isFinite(m.spec.value) ? m.spec.value : (Number.isFinite(m.spec.vNom) ? m.spec.vNom : 0));
      const valStr = String(val).padStart(12, "0");
      return `E:${m.spec.type}:${valStr}:${m.spec.label || ""}:${node.flip ? 1 : 0}`;
    }
    if (node.kind === "series") {
      return `S:(${node.children.map(canonicalSpKey).join("+")})`;
    }
    if (node.kind === "parallel") {
      return `P:(${node.children.map(canonicalSpKey).sort().join("//")})`;
    }
    return "";
  }

  function sortSpCanonical(node) {
    if (node.kind === "parallel") {
      const children = node.children.map(sortSpCanonical);
      children.sort((a, b) => canonicalSpKey(a).localeCompare(canonicalSpKey(b), "fr"));
      return { ...node, children };
    }
    if (node.kind === "series") {
      return { ...node, children: node.children.map(sortSpCanonical) };
    }
    return node;
  }

  function collectSpLeaves(node, out) {
    if (node.kind === "edge") {
      out.push(node);
      return out;
    }
    for (let i = 0; i < node.children.length; i++) {
      collectSpLeaves(node.children[i], out);
    }
    return out;
  }

  function spDepth(node) {
    if (node.kind === "edge") return 1;
    let d = 0;
    for (let i = 0; i < node.children.length; i++) {
      d = Math.max(d, spDepth(node.children[i]));
    }
    return d + 1;
  }

  function reduceSeriesParallel(activeEdges, pNode, nNode) {
    let edges = activeEdges.map(e => ({
      kind: "edge",
      u: e.u,
      v: e.v,
      mod: e.mod,
      flip: false
    }));

    let changed = true;
    let guard = 0;
    while (changed && guard < 200) {
      changed = false;
      guard++;

      // 1. Retirer les boucles locales u === v créées par erreur
      const noLoops = edges.filter(e => e.u !== e.v);
      if (noLoops.length !== edges.length) {
        edges = noLoops;
        changed = true;
      }

      // 2. Élaguer les impasses (nœuds de degré 1 autres que pNode / nNode)
      const degP = {};
      for (let i = 0; i < edges.length; i++) {
        degP[edges[i].u] = (degP[edges[i].u] || 0) + 1;
        degP[edges[i].v] = (degP[edges[i].v] || 0) + 1;
      }
      const pruned = edges.filter(e => {
        const uDead = e.u !== pNode && e.u !== nNode && degP[e.u] <= 1;
        const vDead = e.v !== pNode && e.v !== nNode && degP[e.v] <= 1;
        return !uDead && !vDead;
      });
      if (pruned.length !== edges.length) {
        edges = pruned;
        changed = true;
        continue;
      }

      // 3. Réduction parallèle (regrouper les arêtes entre la même paire {u, v})
      const groups = new Map();
      for (let i = 0; i < edges.length; i++) {
        const e = edges[i];
        const k = pairKey(e.u, e.v);
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push(e);
      }
      const nextPar = [];
      for (const grp of groups.values()) {
        if (grp.length >= 2) {
          const a = grp[0].u < grp[0].v ? grp[0].u : grp[0].v;
          const b = grp[0].u < grp[0].v ? grp[0].v : grp[0].u;
          const children = [];
          for (let j = 0; j < grp.length; j++) {
            const norm = orientSpNode(grp[j], a);
            if (norm.kind === "parallel") {
              for (let c = 0; c < norm.children.length; c++) children.push(norm.children[c]);
            } else {
              children.push(norm);
            }
          }
          nextPar.push({ kind: "parallel", u: a, v: b, children });
          changed = true;
        } else {
          nextPar.push(grp[0]);
        }
      }
      edges = nextPar;
      if (changed) continue;

      // 4. Réduction série (nœud interne w de degré exactement 2)
      const adj = {};
      for (let i = 0; i < edges.length; i++) {
        const e = edges[i];
        (adj[e.u] = adj[e.u] || []).push(i);
        (adj[e.v] = adj[e.v] || []).push(i);
      }
      const nodes = Object.keys(adj);
      for (let i = 0; i < nodes.length; i++) {
        const w = nodes[i];
        if (w === pNode || w === nNode) continue;
        const inc = adj[w];
        if (inc.length !== 2) continue;
        const i1 = inc[0], i2 = inc[1];
        if (i1 === i2) continue;
        const e1 = edges[i1];
        const e2 = edges[i2];
        const a = e1.u === w ? e1.v : e1.u;
        const b = e2.u === w ? e2.v : e2.u;
        if (a === b) continue;

        const o1 = orientSpNode(e1, a); // a -> w
        const o2 = orientSpNode(e2, w); // w -> b
        const children = [];
        if (o1.kind === "series") children.push(...o1.children); else children.push(o1);
        if (o2.kind === "series") children.push(...o2.children); else children.push(o2);
        const merged = { kind: "series", u: a, v: b, children };

        const nextSer = [];
        for (let k = 0; k < edges.length; k++) {
          if (k === i1 || k === i2) continue;
          nextSer.push(edges[k]);
        }
        nextSer.push(merged);
        edges = nextSer;
        changed = true;
        break;
      }
    }

    if (edges.length === 1) {
      const e = edges[0];
      if ((e.u === pNode && e.v === nNode) || (e.u === nNode && e.v === pNode)) {
        return { reduced: true, tree: sortSpCanonical(orientSpNode(e, pNode)) };
      }
    }
    return { reduced: false, remaining: edges };
  }

  function analyzeForSchematic() {
    if (typeof isMultiPinSpec === "function" && state.modules.some(m => isMultiPinSpec(m.spec))) {
      return analyzeMultiPinSchematic();
    }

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

    // Les cordons et cavaliers blancs définissent les nœuds équipotentiels réels.
    // Les bornes d'appareils de mesure (DMM, OSC) ne créent aucune branche électrique :
    // un voltmètre ou un oscilloscope ne change donc jamais le type du montage.
    for (let i = 0; i < state.cables.length; i++) {
      const c = state.cables[i];
      union(endpointToBase(c.from), endpointToBase(c.to));
    }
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
      return { kind: "empty", message: "Aucun dipôle actif entre deux nœuds distincts." };
    }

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
          const nxt = list[i].u === cur ? list[i].v : list[i].u;
          if (dist[nxt] === undefined) {
            dist[nxt] = dist[cur] + 1;
            q.push(nxt);
          }
        }
      }
      return dist;
    };

    const distP = bfsDist(pNode);
    const distN = bfsDist(nNode);
    if (distP[nNode] === undefined) {
      return {
        kind: "disconnected",
        message: "Circuit non raccordé entre +V et GND : reliez les deux bornes de l’alimentation à votre montage pour afficher le schéma."
      };
    }

    // Ne conserver que la composante connectée à +V et GND, puis élaguer les branches mortes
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
    if (!active.length) {
      return {
        kind: "disconnected",
        message: "Circuit ouvert : aucun chemin fermé entre +V et GND."
      };
    }

    const spRes = reduceSeriesParallel(active, pNode, nNode);
    if (spRes.reduced) {
      const root = spRes.tree;
      const items = collectSpLeaves(root, []);
      if (root.kind === "edge") {
        return { kind: "series", items, tree: { kind: "series", u: pNode, v: nNode, children: [root] }, detachedCount };
      }
      if (root.kind === "parallel" && root.children.every(c => c.kind === "edge")) {
        return { kind: "parallel", items: root.children, tree: root, detachedCount };
      }
      if (root.kind === "series" && root.children.every(c => c.kind === "edge")) {
        return { kind: "series", items: root.children, tree: root, detachedCount };
      }
      return { kind: "mixed", items, tree: root, detachedCount };
    }

    // Réseau non réductible (ex. pont de Wheatstone, pont de diodes câblé en dipôles)
    // Orienter chaque branche dans le sens du potentiel topologique (distP croissant)
    const graphEdges = active.slice().sort((a, b) => {
      const ka = `${a.mod.spec.type}:${a.mod.spec.value || 0}:${a.mod.spec.label || ""}`;
      const kb = `${b.mod.spec.type}:${b.mod.spec.value || 0}:${b.mod.spec.label || ""}`;
      return ka.localeCompare(kb, "fr");
    });

    const nodeSet = new Set([pNode, nNode]);
    for (let i = 0; i < graphEdges.length; i++) {
      nodeSet.add(graphEdges[i].u);
      nodeSet.add(graphEdges[i].v);
    }

    const items = graphEdges.map(e => {
      const dU = distP[e.u] !== undefined ? distP[e.u] : 99;
      const dV = distP[e.v] !== undefined ? distP[e.v] : 99;
      const nU = distN[e.u] !== undefined ? distN[e.u] : 99;
      const nV = distN[e.v] !== undefined ? distN[e.v] : 99;
      const flip = dU > dV || (dU === dV && nU < nV);
      return { mod: e.mod, u: e.u, v: e.v, flip };
    });

    return {
      kind: "graph",
      pNode,
      nNode,
      nodes: Array.from(nodeSet),
      items,
      distP,
      distN,
      detachedCount,
      message: "Réseau maillé tracé par nœuds et branches (+V, GND, N1…)."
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

  /* ========================================================================
     Primitives SVG : symboles IEC, source PSU, composant cliquable
     ======================================================================== */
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

    g.appendChild(el("line", { x1: x, y1: yTop, x2: x, y2: midY - r, stroke: "#1B1B1F", "stroke-width": 2.4 }));
    g.appendChild(el("line", { x1: x, y1: midY + r, x2: x, y2: yBot, stroke: "#1B1B1F", "stroke-width": 2.4 }));

    g.appendChild(el("circle", {
      cx: x, cy: midY, r,
      fill: state.psu.on ? "#FFFEFB" : "#E6E3D9",
      stroke: state.psu.on ? "#1B1B1F" : "#6B7280",
      "stroke-width": 2.4
    }));

    if (state.psu.wave === "dc") {
      const plus = el("text", { x: x, y: midY - 4, "text-anchor": "middle", class: "sch-psu-sym", fill: "#E5484D" });
      plus.textContent = "+";
      const minus = el("text", { x: x, y: midY + 13, "text-anchor": "middle", class: "sch-psu-sym", fill: "#1B1B1F" });
      minus.textContent = "−";
      g.appendChild(plus);
      g.appendChild(minus);
    } else {
      g.appendChild(el("path", {
        d: `M ${x - 10} ${midY} C ${x - 5} ${midY - 9}, ${x} ${midY - 9}, ${x} ${midY} C ${x} ${midY + 9}, ${x + 5} ${midY + 9}, ${x + 10} ${midY}`,
        fill: "none",
        stroke: "#2563EB",
        "stroke-width": 2.2,
        "stroke-linecap": "round"
      }));
    }

    const tagP = el("text", { x: x + 10, y: yTop - 6, class: "sch-rail-tag", fill: "#E5484D" });
    tagP.textContent = "+V";
    const tagN = el("text", { x: x + 10, y: yBot + 14, class: "sch-rail-tag", fill: "#1B1B1F" });
    tagN.textContent = "GND";
    g.appendChild(tagP);
    g.appendChild(tagN);

    const vTxt = el("text", { x: x, y: midY + r + 15, "text-anchor": "middle", class: "sch-psu-val", id: "schPsuVal" });
    vTxt.textContent = formatPsuLine();
    g.appendChild(vTxt);

    return g;
  }

  function buildComponentGroup(mod, designator, cx, cy, angleDeg, flip, labelMode) {
    const status = getModStatus(mod);
    const labelTxt = shortModLabel(mod, designator);
    const grp = el("g", {
      class: "sch-comp"
        + (state.selectedModuleId === mod.id ? " is-selected" : "")
        + (status === "active" ? " is-active" : "")
        + (status === "fault" ? " is-fault" : ""),
      "data-mod-id": mod.id,
      role: "button",
      tabindex: "0",
      "aria-label": `${labelTxt} ${formatVolt(mod.lastV)}`
    });

    if (labelMode === "right") {
      grp.appendChild(el("rect", {
        x: (cx - 28).toFixed(1), y: (cy - 38).toFixed(1),
        width: 118, height: 76, rx: 10,
        class: "sch-hit-box"
      }));
      grp.appendChild(buildNestedSymbol(mod, cx, cy, angleDeg, false));
      const lbl = el("text", { x: (cx + 26).toFixed(1), y: (cy - 4).toFixed(1), "text-anchor": "start", class: "sch-label" });
      lbl.textContent = labelTxt;
      grp.appendChild(lbl);
      const val = el("text", {
        x: (cx + 26).toFixed(1), y: (cy + 14).toFixed(1), "text-anchor": "start",
        class: "sch-volt", "data-sch-volt": mod.id
      });
      val.textContent = ` ${formatVolt(mod.lastV)}`;
      grp.appendChild(val);
    } else {
      grp.appendChild(el("rect", {
        x: (cx - 48).toFixed(1), y: (cy - 34).toFixed(1),
        width: 96, height: 80, rx: 10,
        class: "sch-hit-box"
      }));
      grp.appendChild(buildNestedSymbol(mod, cx, cy, angleDeg, flip));

      if (isPolarizedType(mod.spec.type)) {
        const pX = flip ? cx + 31 : cx - 31;
        const nX = flip ? cx - 31 : cx + 31;
        const pDot = el("text", { x: pX.toFixed(1), y: (cy - 7).toFixed(1), "text-anchor": "middle", class: "sch-pol-tag is-pos" });
        pDot.textContent = "+";
        const nDot = el("text", { x: nX.toFixed(1), y: (cy - 7).toFixed(1), "text-anchor": "middle", class: "sch-pol-tag is-neg" });
        nDot.textContent = "−";
        grp.appendChild(pDot);
        grp.appendChild(nDot);
      }

      const lbl = el("text", { x: cx.toFixed(1), y: (cy - 21).toFixed(1), "text-anchor": "middle", class: "sch-label" });
      lbl.textContent = labelTxt;
      grp.appendChild(lbl);

      const val = el("text", {
        x: cx.toFixed(1), y: (cy + 31).toFixed(1), "text-anchor": "middle",
        class: "sch-volt", "data-sch-volt": mod.id
      });
      val.textContent = ` ${formatVolt(mod.lastV)}`;
      grp.appendChild(val);
    }

    return grp;
  }

  /* ========================================================================
     Rendu 1 : Série pure (fidèle au style classique + animation courant)
     ======================================================================== */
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

    _lastVbW = vbW;
    svg.setAttribute("viewBox", `0 0 ${vbW} ${vbH}`);
    svg.appendChild(buildPsuSymbol(leftX, yTop, yBot));

    svg.appendChild(el("path", {
      d: `M ${rightX} ${yTop} L ${rightX} ${yBot} L ${leftX} ${yBot}`,
      fill: "none", stroke: "#1B1B1F", "stroke-width": 2.4,
      "stroke-linecap": "round", "stroke-linejoin": "round"
    }));

    const flowLayer = el("g", { class: "sch-flow-layer", "aria-hidden": "true" });
    flowLayer.appendChild(el("path", {
      d: `M ${leftX} ${yTop} L ${rightX} ${yTop} L ${rightX} ${yBot} L ${leftX} ${yBot}`,
      class: "sch-flow-path",
      "data-flow-key": "series"
    }));
    flowLayer.appendChild(buildArrow(leftX + 26, yTop, "right", "series"));
    flowLayer.appendChild(buildArrow(rightX, (yTop + yBot) / 2, "down", "series"));
    flowLayer.appendChild(buildArrow((leftX + rightX) / 2, yBot, "left", "series"));
    svg.appendChild(flowLayer);
    _flowItems = [{ key: "series", kind: "psu" }];

    const startX = leftX + 54;
    const endX = rightX - 24;
    const span = endX - startX;
    let prevX = leftX;

    for (let i = 0; i < n; i++) {
      const { mod, flip } = items[i];
      const cx = startX + ((i + 0.5) / n) * span;
      const symHalf = 29;
      svg.appendChild(el("line", {
        x1: prevX.toFixed(1), y1: yTop, x2: (cx - symHalf).toFixed(1), y2: yTop,
        stroke: "#1B1B1F", "stroke-width": 2.4
      }));
      prevX = cx + symHalf;
      svg.appendChild(buildComponentGroup(mod, designators[mod.id], cx, yTop, 0, flip, "stack"));
    }

    svg.appendChild(el("line", {
      x1: prevX.toFixed(1), y1: yTop, x2: rightX, y2: yTop,
      stroke: "#1B1B1F", "stroke-width": 2.4
    }));
  }

  /* ========================================================================
     Rendu 2 : Dérivation pure (bus +V / GND + branches verticales)
     ======================================================================== */
  function renderParallelSvg(analysis, svg) {
    const items = analysis.items;
    const designators = assignDesignators(items);
    const n = items.length;
    const leftX = 76;
    const spacing = n <= 3 ? 164 : 138;
    const firstBranchX = 216;
    const lastBranchX = firstBranchX + (n - 1) * spacing;
    const vbW = Math.max(500, lastBranchX + 114);
    const yTop = 44;
    const yBot = 186;
    const midY = (yTop + yBot) / 2;
    const vbH = 218;

    _lastVbW = vbW;
    svg.setAttribute("viewBox", `0 0 ${vbW} ${vbH}`);
    svg.appendChild(buildPsuSymbol(leftX, yTop, yBot));

    svg.appendChild(el("line", { x1: leftX, y1: yTop, x2: lastBranchX, y2: yTop, stroke: "#1B1B1F", "stroke-width": 2.4 }));
    svg.appendChild(el("line", { x1: leftX, y1: yBot, x2: lastBranchX, y2: yBot, stroke: "#1B1B1F", "stroke-width": 2.4 }));

    const flowLayer = el("g", { class: "sch-flow-layer", "aria-hidden": "true" });
    let prevBusX = leftX;
    _flowItems = [];
    for (let i = 0; i < n; i++) {
      const bx = firstBranchX + i * spacing;
      flowLayer.appendChild(el("path", { d: `M ${prevBusX} ${yTop} L ${bx} ${yTop}`, class: "sch-flow-path", "data-flow-key": `busTop_${i}` }));
      flowLayer.appendChild(el("path", { d: `M ${bx} ${yBot} L ${prevBusX} ${yBot}`, class: "sch-flow-path", "data-flow-key": `busBot_${i}` }));
      flowLayer.appendChild(buildArrow((prevBusX + bx) / 2, yTop, "right", `busTop_${i}`));
      flowLayer.appendChild(buildArrow((prevBusX + bx) / 2, yBot, "left", `busBot_${i}`));
      prevBusX = bx;
    }
    svg.appendChild(flowLayer);

    for (let i = 0; i < n; i++) {
      const { mod, flip } = items[i];
      const bx = firstBranchX + i * spacing;
      const symHalf = 29;
      if (i < n - 1) {
        svg.appendChild(el("circle", { cx: bx, cy: yTop, r: 3.8, fill: "#1B1B1F" }));
        svg.appendChild(el("circle", { cx: bx, cy: yBot, r: 3.8, fill: "#1B1B1F" }));
      }
      svg.appendChild(el("line", { x1: bx, y1: yTop, x2: bx, y2: midY - symHalf, stroke: "#1B1B1F", "stroke-width": 2.4 }));
      svg.appendChild(el("line", { x1: bx, y1: midY + symHalf, x2: bx, y2: yBot, stroke: "#1B1B1F", "stroke-width": 2.4 }));

      const brFlow = el("g", { class: "sch-flow-layer", "aria-hidden": "true" });
      brFlow.appendChild(el("path", { d: `M ${bx} ${yTop} L ${bx} ${yBot}`, class: "sch-flow-path", "data-flow-key": `br_${mod.id}` }));
      brFlow.appendChild(buildArrow(bx, yTop + 18, "down", `br_${mod.id}`));
      svg.appendChild(brFlow);
      _flowItems.push({ key: `br_${mod.id}`, busIdx: i, mod, flip });

      svg.appendChild(buildComponentGroup(mod, designators[mod.id], bx, midY, flip ? -90 : 90, flip, "right"));
    }
  }

  /* ========================================================================
     Rendu 3 : Schéma mixte récursif série / parallèle (zéro chevauchement)
     ======================================================================== */
  const LEAF_W = 128;
  const LEAF_H = 82;
  const SER_GAP = 16;
  const PAR_PAD_X = 28;
  const PAR_GAP_Y = 18;

  function measureSpNode(node) {
    if (node.kind === "edge") {
      return { w: LEAF_W, h: LEAF_H };
    }
    if (node.kind === "series") {
      let w = 0;
      let h = 0;
      node._childSizes = node.children.map(c => measureSpNode(c));
      for (let i = 0; i < node._childSizes.length; i++) {
        w += node._childSizes[i].w;
        if (i > 0) w += SER_GAP;
        h = Math.max(h, node._childSizes[i].h);
      }
      return { w, h };
    }
    if (node.kind === "parallel") {
      let maxW = 0;
      let totalH = 0;
      node._childSizes = node.children.map(c => measureSpNode(c));
      for (let i = 0; i < node._childSizes.length; i++) {
        maxW = Math.max(maxW, node._childSizes[i].w);
        totalH += node._childSizes[i].h;
        if (i > 0) totalH += PAR_GAP_Y;
      }
      return { w: maxW + PAR_PAD_X * 2, h: totalH };
    }
    return { w: LEAF_W, h: LEAF_H };
  }

  function spNodeSignedCurrent(node) {
    if (node.kind === "edge") {
      const cur = node.mod.lastI || 0;
      return node.flip ? -cur : cur;
    }
    if (node.kind === "parallel") {
      let sum = 0;
      for (let i = 0; i < node.children.length; i++) sum += spNodeSignedCurrent(node.children[i]);
      return sum;
    }
    if (node.kind === "series" && node.children.length) {
      return spNodeSignedCurrent(node.children[0]);
    }
    return 0;
  }

  function drawSpNode(node, xLeft, cy, size, ctx) {
    const { svg, flowLayer, designators, flowList } = ctx;
    const xRight = xLeft + size.w;

    if (node.kind === "edge") {
      const cx = (xLeft + xRight) / 2;
      const symHalf = 29;
      svg.appendChild(el("line", { x1: xLeft.toFixed(1), y1: cy.toFixed(1), x2: (cx - symHalf).toFixed(1), y2: cy.toFixed(1), stroke: "#1B1B1F", "stroke-width": 2.4 }));
      svg.appendChild(el("line", { x1: (cx + symHalf).toFixed(1), y1: cy.toFixed(1), x2: xRight.toFixed(1), y2: cy.toFixed(1), stroke: "#1B1B1F", "stroke-width": 2.4 }));

      const fk = `sp_${node.mod.id}`;
      flowLayer.appendChild(el("path", { d: `M ${xLeft.toFixed(1)} ${cy.toFixed(1)} L ${xRight.toFixed(1)} ${cy.toFixed(1)}`, class: "sch-flow-path", "data-flow-key": fk }));
      flowLayer.appendChild(buildArrow(xLeft + 16, cy, "right", fk));
      flowList.push({ key: fk, node });

      svg.appendChild(buildComponentGroup(node.mod, designators[node.mod.id], cx, cy, 0, node.flip, "stack"));
      return;
    }

    if (node.kind === "series") {
      let curX = xLeft;
      for (let i = 0; i < node.children.length; i++) {
        const cSize = node._childSizes[i];
        drawSpNode(node.children[i], curX, cy, cSize, ctx);
        if (i < node.children.length - 1) {
          const xGapEnd = curX + cSize.w + SER_GAP;
          svg.appendChild(el("line", {
            x1: (curX + cSize.w).toFixed(1), y1: cy.toFixed(1),
            x2: xGapEnd.toFixed(1), y2: cy.toFixed(1),
            stroke: "#1B1B1F", "stroke-width": 2.4
          }));
        }
        curX += cSize.w + SER_GAP;
      }
      return;
    }

    if (node.kind === "parallel") {
      const innerLeft = xLeft + PAR_PAD_X;
      const innerRight = xRight - PAR_PAD_X;
      const innerW = innerRight - innerLeft;
      const jLeftX = xLeft + 8;
      const jRightX = xRight - 8;

      // Amorces horizontales jusqu'aux points de dérivation
      svg.appendChild(el("line", { x1: xLeft.toFixed(1), y1: cy.toFixed(1), x2: jLeftX.toFixed(1), y2: cy.toFixed(1), stroke: "#1B1B1F", "stroke-width": 2.4 }));
      svg.appendChild(el("line", { x1: jRightX.toFixed(1), y1: cy.toFixed(1), x2: xRight.toFixed(1), y2: cy.toFixed(1), stroke: "#1B1B1F", "stroke-width": 2.4 }));

      let curTop = cy - size.h / 2;
      let minCy = Infinity;
      let maxCy = -Infinity;

      for (let i = 0; i < node.children.length; i++) {
        const c = node.children[i];
        const cSize = node._childSizes[i];
        const cCy = curTop + cSize.h / 2;
        minCy = Math.min(minCy, cCy);
        maxCy = Math.max(maxCy, cCy);
        const childX = innerLeft + (innerW - cSize.w) / 2;

        svg.appendChild(el("line", { x1: jLeftX.toFixed(1), y1: cCy.toFixed(1), x2: childX.toFixed(1), y2: cCy.toFixed(1), stroke: "#1B1B1F", "stroke-width": 2.4 }));
        svg.appendChild(el("line", { x1: (childX + cSize.w).toFixed(1), y1: cCy.toFixed(1), x2: jRightX.toFixed(1), y2: cCy.toFixed(1), stroke: "#1B1B1F", "stroke-width": 2.4 }));

        const fk = `sp_br_${ctx.branchSeq++}`;
        flowLayer.appendChild(el("path", { d: `M ${jLeftX.toFixed(1)} ${cCy.toFixed(1)} L ${childX.toFixed(1)} ${cCy.toFixed(1)}`, class: "sch-flow-path", "data-flow-key": fk }));
        flowList.push({ key: fk, node: c });

        drawSpNode(c, childX, cCy, cSize, ctx);
        curTop += cSize.h + PAR_GAP_Y;
      }

      // Bus verticaux gauche et droit + points de dérivation
      svg.appendChild(el("line", { x1: jLeftX.toFixed(1), y1: minCy.toFixed(1), x2: jLeftX.toFixed(1), y2: maxCy.toFixed(1), stroke: "#1B1B1F", "stroke-width": 2.4, "stroke-linecap": "round" }));
      svg.appendChild(el("line", { x1: jRightX.toFixed(1), y1: minCy.toFixed(1), x2: jRightX.toFixed(1), y2: maxCy.toFixed(1), stroke: "#1B1B1F", "stroke-width": 2.4, "stroke-linecap": "round" }));
      svg.appendChild(el("circle", { cx: jLeftX.toFixed(1), cy: cy.toFixed(1), r: 4, fill: "#1B1B1F" }));
      svg.appendChild(el("circle", { cx: jRightX.toFixed(1), cy: cy.toFixed(1), r: 4, fill: "#1B1B1F" }));
    }
  }

  function renderMixedSvg(analysis, svg) {
    const root = analysis.tree;
    const designators = assignDesignators(analysis.items);
    const rootSize = measureSpNode(root);

    const leftX = 76;
    const treeX = leftX + 44;
    const rightX = treeX + rootSize.w + 34;
    const padTop = 26;
    const cy = Math.round(padTop + rootSize.h / 2);
    const yReturn = Math.max(cy + 92, Math.round(padTop + rootSize.h + 28));
    const vbW = rightX + 36;
    const vbH = yReturn + 28;

    _lastVbW = vbW;
    svg.setAttribute("viewBox", `0 0 ${vbW} ${vbH}`);
    svg.appendChild(buildPsuSymbol(leftX, cy, yReturn));

    // Alimentation -> arbre -> rail de retour GND
    svg.appendChild(el("line", { x1: leftX, y1: cy, x2: treeX, y2: cy, stroke: "#1B1B1F", "stroke-width": 2.4 }));
    svg.appendChild(el("path", {
      d: `M ${treeX + rootSize.w} ${cy} L ${rightX} ${cy} L ${rightX} ${yReturn} L ${leftX} ${yReturn}`,
      fill: "none", stroke: "#1B1B1F", "stroke-width": 2.4,
      "stroke-linecap": "round", "stroke-linejoin": "round"
    }));

    const flowLayer = el("g", { class: "sch-flow-layer", "aria-hidden": "true" });
    const flowList = [];

    flowLayer.appendChild(el("path", { d: `M ${leftX} ${cy} L ${treeX} ${cy}`, class: "sch-flow-path", "data-flow-key": "sp_main_in" }));
    flowLayer.appendChild(buildArrow(leftX + 20, cy, "right", "sp_main_in"));
    flowLayer.appendChild(el("path", { d: `M ${treeX + rootSize.w} ${cy} L ${rightX} ${cy} L ${rightX} ${yReturn} L ${leftX} ${yReturn}`, class: "sch-flow-path", "data-flow-key": "sp_main_out" }));
    flowLayer.appendChild(buildArrow(rightX, (cy + yReturn) / 2, "down", "sp_main_out"));
    flowLayer.appendChild(buildArrow((leftX + rightX) / 2, yReturn, "left", "sp_main_out"));
    flowList.push({ key: "sp_main_in", kind: "psu" }, { key: "sp_main_out", kind: "psu" });

    drawSpNode(root, treeX, cy, rootSize, { svg, flowLayer, designators, flowList, branchSeq: 0 });
    svg.appendChild(flowLayer);
    _flowItems = flowList;
  }

  /* ========================================================================
     Rendu 4 : Réseau non réductible par nœuds et branches
     (pont de Wheatstone, pont de diodes, réseaux maillés)
     ======================================================================== */
  function renderGraphSvg(analysis, svg) {
    const { pNode, nNode, nodes, items, distP } = analysis;
    const designators = assignDesignators(items);

    const layers = {};
    let maxDist = 1;
    for (let i = 0; i < nodes.length; i++) {
      const id = nodes[i];
      if (id === pNode || id === nNode) continue;
      const d = Number.isFinite(distP[id]) ? Math.max(1, distP[id]) : 1;
      maxDist = Math.max(maxDist, d);
      (layers[d] = layers[d] || []).push(id);
    }
    const maxLayer = Math.max(2, maxDist + 1);
    layers[0] = [pNode];
    layers[maxLayer] = [nNode];

    let maxPerCol = 1;
    for (let l = 0; l <= maxLayer; l++) {
      if (layers[l]) {
        layers[l].sort((a, b) => a.localeCompare(b, "fr"));
        maxPerCol = Math.max(maxPerCol, layers[l].length);
      }
    }

    const colW = 190;
    const rowH = 138;
    const padX = 76;
    const padY = 66;
    const midY = padY + Math.max(1, maxPerCol - 1) * (rowH / 2);
    const vbW = padX * 2 + maxLayer * colW;
    const vbH = Math.max(260, padY * 2 + Math.max(1, maxPerCol - 1) * rowH + 40);

    _lastVbW = vbW;
    _flowItems = [];
    svg.setAttribute("viewBox", `0 0 ${vbW} ${vbH}`);

    const coords = {};
    const nodeNames = {};
    let netIdx = 1;
    for (let l = 0; l <= maxLayer; l++) {
      const list = layers[l] || [];
      const x = padX + l * colW;
      const totalH = (list.length - 1) * rowH;
      const startY = midY - totalH / 2;
      for (let i = 0; i < list.length; i++) {
        const id = list[i];
        coords[id] = { x, y: startY + i * rowH };
        if (id === pNode) nodeNames[id] = "+V";
        else if (id === nNode) nodeNames[id] = "GND";
        else nodeNames[id] = "N" + (netIdx++);
      }
    }

    // Symbole alimentation reliant +V et GND le long du bas
    const yBus = vbH - 28;
    const pC = coords[pNode];
    const nC = coords[nNode];
    svg.appendChild(el("path", {
      d: `M ${pC.x} ${pC.y} L ${pC.x - 42} ${pC.y} L ${pC.x - 42} ${yBus} L ${nC.x} ${yBus} L ${nC.x} ${nC.y}`,
      fill: "none", stroke: "#1B1B1F", "stroke-width": 2.2,
      "stroke-linecap": "round", "stroke-linejoin": "round", "stroke-dasharray": "6 4"
    }));
    const psuBadge = el("g", { class: "sch-psu" });
    psuBadge.appendChild(el("rect", {
      x: (vbW / 2 - 64).toFixed(1), y: (yBus - 13).toFixed(1), width: 128, height: 24, rx: 12,
      fill: state.psu.on ? "#FFFEFB" : "#E6E3D9", stroke: "#1B1B1F", "stroke-width": 2
    }));
    const psuTxt = el("text", { x: (vbW / 2).toFixed(1), y: (yBus + 3).toFixed(1), "text-anchor": "middle", class: "sch-psu-val", id: "schPsuVal" });
    psuTxt.textContent = formatPsuLine();
    psuBadge.appendChild(psuTxt);
    svg.appendChild(psuBadge);

    // Grouper les arêtes parallèles entre la même paire pour décaler proprement
    const pairBuckets = {};
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const k = pairKey(it.u, it.v);
      (pairBuckets[k] = pairBuckets[k] || []).push(it);
    }

    for (const k in pairBuckets) {
      const group = pairBuckets[k];
      for (let i = 0; i < group.length; i++) {
        const it = group[i];
        const a = it.flip ? coords[it.v] : coords[it.u];
        const b = it.flip ? coords[it.u] : coords[it.v];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        const off = group.length > 1 ? (i - (group.length - 1) / 2) * 76 : 0;
        const cx = (a.x + b.x) / 2 + nx * off;
        const cy = (a.y + b.y) / 2 + ny * off;

        const isVertical = Math.abs(dx) < 20;
        if (Math.abs(off) < 1) {
          svg.appendChild(el("line", { x1: a.x.toFixed(1), y1: a.y.toFixed(1), x2: b.x.toFixed(1), y2: b.y.toFixed(1), stroke: "#1B1B1F", "stroke-width": 2.3 }));
        } else {
          svg.appendChild(el("path", {
            d: `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`,
            fill: "none", stroke: "#1B1B1F", "stroke-width": 2.3
          }));
        }

        const symAngle = Math.round(Math.atan2(dy, dx) * (180 / Math.PI));
        const grp = el("g", {
          class: "sch-comp"
            + (state.selectedModuleId === it.mod.id ? " is-selected" : "")
            + (getModStatus(it.mod) === "active" ? " is-active" : "")
            + (getModStatus(it.mod) === "fault" ? " is-fault" : ""),
          "data-mod-id": it.mod.id,
          role: "button",
          tabindex: "0",
          "aria-label": `${shortModLabel(it.mod, designators[it.mod.id])} ${formatVolt(it.mod.lastV)}`
        });

        grp.appendChild(el("rect", {
          x: (cx - 42).toFixed(1), y: (cy - 26).toFixed(1), width: 84, height: 52, rx: 8,
          fill: "#FFFEFB", class: "sch-hit-box sch-graph-bg"
        }));
        grp.appendChild(buildNestedSymbol(it.mod, cx, cy, symAngle, false));

        const lx = isVertical ? cx + 26 : cx;
        const ly = isVertical ? cy - 4 : cy - 18;
        const vx = isVertical ? cx + 26 : cx;
        const vy = isVertical ? cy + 13 : cy + 28;
        const anchor = isVertical ? "start" : "middle";

        const lbl = el("text", { x: lx.toFixed(1), y: ly.toFixed(1), "text-anchor": anchor, class: "sch-label" });
        lbl.textContent = shortModLabel(it.mod, designators[it.mod.id]);
        grp.appendChild(lbl);

        const val = el("text", { x: vx.toFixed(1), y: vy.toFixed(1), "text-anchor": anchor, class: "sch-volt", "data-sch-volt": it.mod.id });
        val.textContent = formatVolt(it.mod.lastV);
        grp.appendChild(val);

        svg.appendChild(grp);
      }
    }

    // Points de jonction et étiquettes des nœuds réels
    for (let i = 0; i < nodes.length; i++) {
      const id = nodes[i];
      const pt = coords[id];
      const isP = id === pNode;
      const isN = id === nNode;
      svg.appendChild(el("circle", {
        cx: pt.x.toFixed(1), cy: pt.y.toFixed(1), r: isP || isN ? 6 : 4.6,
        fill: isP ? "#E5484D" : "#1B1B1F", stroke: "#FFFEFB", "stroke-width": 1.6
      }));
      const t = el("text", {
        x: pt.x.toFixed(1), y: (pt.y - 12).toFixed(1),
        "text-anchor": "middle",
        class: "sch-rail-tag",
        fill: isP ? "#E5484D" : "#1B1B1F"
      });
      t.textContent = nodeNames[id];
      svg.appendChild(t);
    }
  }

  /* ========================================================================
     Rendu 5 : Multi-bornes (AOP, NE555, pont de diodes, transistors, transfo)
     ======================================================================== */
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

    _lastVbW = vbW;
    svg.setAttribute("viewBox", `0 0 ${vbW} ${vbH}`);
    _flowItems = [];

    svg.appendChild(el("rect", {
      x: padX, y: headerY, width: vbW - padX * 2, height: headerH, rx: 8,
      class: "sch-mp-header"
    }));
    const psuTag = el("text", { x: padX + 12, y: headerY + 23, class: "sch-psu-val", id: "schPsuVal" });
    psuTag.textContent = formatPsuLine();
    svg.appendChild(psuTag);

    const legendTxt = analysis.shortCircuit
      ? "⚠ Court-circuit +V / GND"
      : (analysis.namedNets.length
        ? `Nœuds : +V · GND · ${analysis.namedNets.slice(0, 6).map(n => n.name).join(" · ")}${analysis.namedNets.length > 6 ? "…" : ""}`
        : "Nœuds : +V · GND");
    const legEl = el("text", {
      x: vbW - padX - 12, y: headerY + 23, "text-anchor": "end",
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

      grp.appendChild(el("rect", { x, y, width: cardW, height: h, rx: 10, class: "sch-hit-box sch-mp-card" }));
      grp.appendChild(buildNestedSymbol(mod, x + 39, y + 26, 0, false));

      const lbl = el("text", { x: x + 78, y: y + 22, class: "sch-label" });
      lbl.textContent = titleTxt;
      grp.appendChild(lbl);

      const val = el("text", { x: x + 78, y: y + 38, class: "sch-volt", "data-sch-volt": mod.id });
      val.textContent = readTxt;
      grp.appendChild(val);

      const pinColW = (cardW - 22) / 2;
      for (let p = 0; p < it.terminals.length; p++) {
        const term = it.terminals[p];
        const pc = p % 2;
        const pr = Math.floor(p / 2);
        const px = x + 11 + pc * (pinColW + 4);
        const py = y + 50 + pr * 20;
        grp.appendChild(el("rect", { x: px, y: py, width: pinColW - 4, height: 16, rx: 4, class: `sch-mp-pin is-${term.kind}` }));
        const pTxt = el("text", { x: px + 6, y: py + 11.5, class: `sch-mp-pin-text is-${term.kind}` });
        pTxt.textContent = `${term.name} → ${term.net}`;
        grp.appendChild(pTxt);
      }

      svg.appendChild(grp);
    }
  }

  /* ========================================================================
     Orchestrateur de rendu & mise à jour temps réel
     ======================================================================== */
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
    const treeSig = analysis.tree ? canonicalSpKey(analysis.tree) : "";
    const sig = JSON.stringify({
      kind: analysis.kind,
      treeSig,
      msg: analysis.message || "",
      detached: analysis.detachedCount || 0,
      items: (analysis.items || []).map(it => ({
        id: it.mod.id,
        t: it.mod.spec.type,
        lbl: it.mod.spec.label,
        val: it.mod.spec.value,
        vn: it.mod.spec.vNom,
        pwr: it.mod.spec.power,
        rh: it.mod.spec.rHot,
        fl: !!it.flip,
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
      else if (analysis.kind === "mixed") { tagEl.textContent = "Mixte"; tagEl.className = "topo-badge topo-mixed"; }
      else if (analysis.kind === "graph") { tagEl.textContent = "Réseau"; tagEl.className = "topo-badge topo-mixed"; }
      else if (analysis.kind === "multipin") { tagEl.textContent = "Multi-bornes"; tagEl.className = "topo-badge topo-mixed"; }
      else if (analysis.kind === "short") { tagEl.textContent = "Court-circuit"; tagEl.className = "topo-badge badge-err"; }
      else { tagEl.textContent = "Non tracé"; tagEl.className = "topo-badge topo-open"; }
    }

    const drawable = analysis.kind === "series" || analysis.kind === "parallel" ||
      analysis.kind === "mixed" || analysis.kind === "graph" || analysis.kind === "multipin";

    if (!drawable) {
      svg.style.display = "none";
      svg.innerHTML = "";
      _lastVbW = 0;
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
      else if (analysis.kind === "mixed") renderMixedSvg(analysis, svg);
      else if (analysis.kind === "graph") renderGraphSvg(analysis, svg);
      else renderMultiPinSvg(analysis, svg);

      applyZoomToSvg();

      for (const item of analysis.items) {
        _cache.states[item.mod.id] = getModStatus(item.mod);
      }

      if (analysis.kind === "multipin" || analysis.kind === "graph") {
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
        if (vEl) vEl.textContent = _lastKind === "multipin" || _lastKind === "graph" ? vTxt : ` ${vTxt}`;
      }

      const status = getModStatus(mod);
      if (_cache.states[id] !== status) {
        _cache.states[id] = status;
        grp.classList.toggle("is-active", status === "active");
        grp.classList.toggle("is-fault", status === "fault");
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

    const flowActive = _flowEnabled && !_reducedMotion && _lastKind !== "multipin" && _lastKind !== "graph";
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

      if (_lastKind === "parallel" && _flowItems.length) {
        const branchI = _flowItems.map(it => {
          const cur = it.mod.lastI || 0;
          return it.flip ? -cur : cur;
        });
        for (let i = 0; i < _flowItems.length; i++) {
          updatePath(_flowItems[i].key, branchI[i]);
          let downstream = 0;
          for (let j = i; j < branchI.length; j++) downstream += branchI[j];
          updatePath(`busTop_${i}`, downstream);
          updatePath(`busBot_${i}`, downstream);
        }
      } else if (_lastKind === "mixed") {
        for (let i = 0; i < _flowItems.length; i++) {
          const it = _flowItems[i];
          const val = it.kind === "psu" ? (state.psu.current || 0) : spNodeSignedCurrent(it.node);
          updatePath(it.key, val);
        }
      } else {
        updatePath("series", state.psu.current || 0);
      }
      syncFlowButton();
    }
  }

  function stepZoom(delta) {
    let idx = ZOOM_STEPS.findIndex(z => Math.abs(z - _zoom) < 0.05);
    if (idx < 0) idx = 1;
    idx = Math.max(0, Math.min(ZOOM_STEPS.length - 1, idx + delta));
    _zoom = ZOOM_STEPS[idx];
    if (window.STESfx && typeof window.STESfx.play === "function") window.STESfx.play("click");
    applyZoomToSvg();
  }

  function resetZoom() {
    _zoom = 1;
    if (window.STESfx && typeof window.STESfx.play === "function") window.STESfx.play("click");
    applyZoomToSvg();
  }

  function bindEvents() {
    const svg = document.getElementById("schematicSvg");
    const toggleBtn = document.getElementById("schematicToggleBtn");
    const body = document.getElementById("schematicBody");
    const zOut = document.getElementById("schZoomOutBtn");
    const zReset = document.getElementById("schZoomResetBtn");
    const zIn = document.getElementById("schZoomInBtn");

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

    if (zOut) zOut.addEventListener("click", () => stepZoom(-1));
    if (zIn) zIn.addEventListener("click", () => stepZoom(1));
    if (zReset) zReset.addEventListener("click", resetZoom);

    const flowBtn = document.getElementById("currentFlowBtn");
    if (flowBtn) {
      flowBtn.addEventListener("click", () => {
        if (_reducedMotion) return;
        _flowEnabled = !_flowEnabled;
        _cache.flowDurs = {};
        if (window.STESfx && typeof window.STESfx.play === "function") window.STESfx.play("click");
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

    window.addEventListener("resize", applyZoomToSvg, { passive: true });
    syncFlowButton();
    applyZoomToSvg();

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

  window.STESchematic = {
    render,
    syncLive,
    syncSelection,
    analyzeForSchematic,
    canonicalSpKey,
    setZoom: (z) => { _zoom = Math.max(0.75, Math.min(2.25, z)); applyZoomToSvg(); },
    getZoom: () => _zoom
  };
})();
