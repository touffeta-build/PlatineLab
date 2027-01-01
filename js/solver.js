"use strict";

function endpointToBase(ep) {
  return ep.startsWith("S:") ? "B:" + ep.split(":")[1] : ep;
}

function rebuildTopologyAndAnalyze() {
  const parent = {};
  for (let i = 0; i < BASE_NODES.length; i++) parent[BASE_NODES[i]] = BASE_NODES[i];
  function find(x) { return parent[x] === x ? x : (parent[x] = find(parent[x])); }
  function union(a, b) { const ra = find(a), rb = find(b); if (ra !== rb) parent[rb] = ra; }
  for (let i = 0; i < state.cables.length; i++) {
    const c = state.cables[i];
    union(endpointToBase(c.from), endpointToBase(c.to));
  }

  const gndRoot = find("J:PSU-");
  const nodeIndex = {};
  let numNodes = 0;
  for (let i = 0; i < BASE_NODES.length; i++) {
    const r = find(BASE_NODES[i]);
    if (r === gndRoot) nodeIndex[r] = -1;
    else if (nodeIndex[r] === undefined) nodeIndex[r] = numNodes++;
  }
  const getIdx = (ep) => nodeIndex[find(endpointToBase(ep))];

  const wParent = {};
  for (let i = 0; i < BASE_NODES.length; i++) wParent[BASE_NODES[i]] = BASE_NODES[i];
  function wireFind(x) { return wParent[x] === x ? x : (wParent[x] = wireFind(wParent[x])); }
  function wireUnion(a, b) { const ra = wireFind(a), rb = wireFind(b); if (ra !== rb) wParent[rb] = ra; }
  for (let i = 0; i < state.cables.length; i++) {
    const c = state.cables[i];
    wireUnion(endpointToBase(c.from), endpointToBase(c.to));
  }
  for (let i = 0; i < state.modules.length; i++) {
    const m = state.modules[i];
    const t = m.spec.type;
    if (t === "spdt") {
      const pins = getModPins(m);
      const target = m.closed ? pins.NO : pins.NC;
      if (pins.COM && target) wireUnion(endpointToBase(pins.COM), endpointToBase(target));
    } else if (t === "relay") {
      const pins = getModPins(m);
      const target = m.energized ? pins.NO : pins.NC;
      if (pins.COM && target) wireUnion(endpointToBase(pins.COM), endpointToBase(target));
    } else if (t === "jumper" || ((t === "switch" || t === "pushbutton") && m.closed) || (t === "fuse" && !m.blown)) {
      wireUnion(endpointToBase(m.sockA), endpointToBase(m.sockB));
    }
  }

  let hasNonLinear = false;
  const activeEdges = [];
  for (let i = 0; i < state.modules.length; i++) {
    const m = state.modules[i];
    const t = m.spec.type;
    if (t === "diode" || t === "schottky" || t === "zener" || t === "led" || t === "photodiode" || t === "lamp" || t === "bridge" || t === "npn" || t === "pnp" || t === "mosfet" || t === "opamp") hasNonLinear = true;
    if (isMultiPinSpec(m.spec)) continue;
    if (t !== "jumper" && t !== "switch" && t !== "pushbutton" && t !== "fuse") {
      const u = wireFind(endpointToBase(m.sockA));
      const v = wireFind(endpointToBase(m.sockB));
      if (u !== v) activeEdges.push({ mod: m, u, v });
    }
  }

  const pRoot = wireFind("J:PSU+"), nRoot = wireFind("J:PSU-");
  const adj = {};
  for (let i = 0; i < activeEdges.length; i++) {
    const e = activeEdges[i];
    (adj[e.u] = adj[e.u] || []).push(e);
    (adj[e.v] = adj[e.v] || []).push(e);
  }

  const bfs = (start) => {
    const vis = new Set([start]), q = [start];
    let head = 0;
    while (head < q.length) {
      const cur = q[head++];
      const list = adj[cur] || [];
      for (let i = 0; i < list.length; i++) {
        const e = list[i];
        const nxt = e.u === cur ? e.v : e.u;
        if (!vis.has(nxt)) { vis.add(nxt); q.push(nxt); }
      }
    }
    return vis;
  };

  const fromP = bfs(pRoot);
  const closedEdges = fromP.has(nRoot) ? activeEdges.filter(e => fromP.has(e.u) && fromP.has(e.v)) : [];
  let label = "Circuit ouvert", cls = "topo-open";
  const relations = {};

  if (pRoot === nRoot) {
    label = "Court-circuit";
    cls = "badge-err";
  } else if (closedEdges.length === 1) {
    label = "Boucle simple (1 dipôle)";
    cls = "topo-series";
  } else if (closedEdges.length >= 2) {
    const pairGroups = {}, deg = {};
    for (let i = 0; i < closedEdges.length; i++) {
      const e = closedEdges[i];
      const key = e.u < e.v ? `${e.u}|${e.v}` : `${e.v}|${e.u}`;
      (pairGroups[key] = pairGroups[key] || []).push(e.mod);
      deg[e.u] = (deg[e.u] || 0) + 1;
      deg[e.v] = (deg[e.v] || 0) + 1;
    }
    const hasParallel = Object.values(pairGroups).some(g => g.length >= 2);
    const intermediateBranch = Object.entries(deg).some(([node, d]) => node !== pRoot && node !== nRoot && d > 2);
    const allSamePair = Object.keys(pairGroups).length === 1;

    if (allSamePair && hasParallel) { label = "Montage en Dérivation"; cls = "topo-parallel"; }
    else if (!hasParallel && !intermediateBranch && (deg[pRoot] || 0) === 1 && (deg[nRoot] || 0) === 1) { label = "Montage en Série"; cls = "topo-series"; }
    else { label = "Montage Mixte"; cls = "topo-mixed"; }

    for (let i = 0; i < closedEdges.length; i++) {
      const e = closedEdges[i];
      const key = e.u < e.v ? `${e.u}|${e.v}` : `${e.v}|${e.u}`;
      const parPeers = (pairGroups[key] || []).filter(m => m.id !== e.mod.id).map(m => m.spec.label);
      const parts = [];
      if (parPeers.length) parts.push("En dérivation avec : " + parPeers.join(", "));
      if (deg[e.u] === 2 || deg[e.v] === 2) {
        const serPeers = closedEdges
          .filter(o => o.mod.id !== e.mod.id && ((deg[e.u] === 2 && (o.u === e.u || o.v === e.u)) || (deg[e.v] === 2 && (o.u === e.v || o.v === e.v))))
          .map(o => o.mod.spec.label);
        if (serPeers.length) parts.push("En série avec : " + [...new Set(serPeers)].join(", "));
      }
      relations[e.mod.id] = parts.join(" · ");
    }
  }

  state.circuitAnalysis = { label, cls, relations };
  topoBadge.textContent = label;
  topoBadge.className = "topo-badge " + cls;

  state.topoCache = {
    find, wireFind, nodeIndex, numNodes, getIdx, hasNonLinear,
    psuPos: getIdx("J:PSU+"), psuNeg: getIdx("J:PSU-"),
    dmmP: getIdx("J:DMM+"), dmmN: getIdx("J:DMM-"),
    oscCh1: getIdx("J:OSC_CH1"), oscCh2: getIdx("J:OSC_CH2"), oscGnd: getIdx("J:OSC_GND")
  };
  state.topoDirty = false;
}

const _mnaPool = { cap: 0, A: [], z: null, x: null, vPrev: null, vPrevIdeal: null };

function ensureMnaCapacity(n) {
  if (_mnaPool.cap < n) {
    _mnaPool.cap = n;
    _mnaPool.A = Array.from({ length: n }, () => new Float64Array(n));
    _mnaPool.z = new Float64Array(n);
    _mnaPool.x = new Float64Array(n);
    _mnaPool.vPrev = new Float64Array(n);
    _mnaPool.vPrevIdeal = new Float64Array(n);
  }
}

function getMnaBuffers(n) {
  ensureMnaCapacity(n);
  for (let i = 0; i < n; i++) {
    _mnaPool.A[i].fill(0, 0, n);
    _mnaPool.z[i] = 0;
  }
  return _mnaPool;
}

function solveGaussian(A, b, n) {
  for (let i = 0; i < n; i++) {
    let maxR = i, maxV = Math.abs(A[i][i]);
    for (let r = i + 1; r < n; r++) {
      const v = Math.abs(A[r][i]);
      if (v > maxV) { maxV = v; maxR = r; }
    }
    if (maxV < 1e-14) continue;
    if (maxR !== i) {
      const tmp = A[i]; A[i] = A[maxR]; A[maxR] = tmp;
      const tb = b[i]; b[i] = b[maxR]; b[maxR] = tb;
    }
    const piv = A[i][i];
    const rowI = A[i];
    for (let r = i + 1; r < n; r++) {
      const rowR = A[r];
      const f = rowR[i] / piv;
      if (f === 0) continue;
      for (let c = i + 1; c < n; c++) rowR[c] -= f * rowI[c];
      b[r] -= f * b[i];
    }
  }
  const x = _mnaPool.x;
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i];
    const rowI = A[i];
    for (let c = i + 1; c < n; c++) s -= rowI[c] * x[c];
    const d = rowI[i];
    x[i] = (d > -1e-14 && d < 1e-14) ? 0 : s / d;
  }
  return x;
}

function getLdrR(mod) {
  const rD = mod.spec.rDark || 100000, rL = mod.spec.rLight || 200;
  return rD * Math.pow(rL / rD, Math.min(1, Math.max(0, mod.light ?? 0.5)));
}

function getLampR(mod, vAbs) {
  const vN = Number.isFinite(mod.spec.vNom) && mod.spec.vNom > 0 ? mod.spec.vNom : 6;
  const pN = Number.isFinite(mod.spec.power) && mod.spec.power > 0 ? mod.spec.power : 1.8;
  const rH = Number.isFinite(mod.spec.rHot) && mod.spec.rHot > 0 ? mod.spec.rHot : (vN * vN) / pN;
  const rC = Number.isFinite(mod.spec.rCold) && mod.spec.rCold > 0 ? mod.spec.rCold : rH / 5;
  return rC + (rH - rC) * Math.min(1, Math.sqrt(Math.max(0, vAbs) / vN));
}

function getNtcR(mod) {
  const r25 = mod.spec.r25 || 10000;
  const beta = mod.spec.beta || 3950;
  const tC = Number.isFinite(mod.temp) ? mod.temp : (Number.isFinite(mod.spec.temp) ? mod.spec.temp : 25);
  const tK = Math.max(200, tC + 273.15);
  return r25 * Math.exp(beta * (1 / tK - 1 / 298.15));
}

function getPtcR(mod) {
  const r25 = mod.spec.r25 || 1000;
  const tC = Number.isFinite(mod.temp) ? mod.temp : (Number.isFinite(mod.spec.temp) ? mod.spec.temp : 25);
  return Math.max(10, r25 * Math.exp(0.015 * (tC - 25)));
}

function getPhotodiodeCurrent(mod) {
  const light = Math.min(1, Math.max(0, Number.isFinite(mod.light) ? mod.light : (mod.spec.light ?? 0.5)));
  return light * (mod.spec.iPhMax || 0.002);
}

/* Registre des modèles MNA multi-bornes (Cahier 3/5 — Lot C) */
function createBjtModel(isPnp) {
  const s = isPnp ? -1 : 1; // NPN: vbe = Vb-Ve, vce = Vc-Ve ; PNP: inversé
  return {
    nonLinear: true,
    stamp(mod, getIdx, stampG, stampI, vPrev, _dt, isIdeal) {
      const pins = getModPins(mod);
      if (!pins.B || !pins.C || !pins.E) return;
      const nB = getIdx(pins.B);
      const nC = getIdx(pins.C);
      const nE = getIdx(pins.E);
      const vB = nB >= 0 ? vPrev[nB] : 0;
      const vC = nC >= 0 ? vPrev[nC] : 0;
      const vE = nE >= 0 ? vPrev[nE] : 0;
      const vbeOn = mod.spec.vbe || 0.7;
      const vceSat = mod.spec.vceSat || 0.2;
      const beta = mod.spec.beta || 100;
      const gBeOn = isIdeal ? 10 : 0.05;
      const gOff = isIdeal ? 1e-10 : 1e-7;

      const vbe = s * (vB - vE);
      const vce = s * (vC - vE);
      let iB = 0;

      if (nB !== nE) {
        if (vbe > vbeOn) {
          stampG(nB, nE, gBeOn);
          stampI(nB, nE, -s * gBeOn * vbeOn);
          iB = (vbe - vbeOn) * gBeOn;
        } else {
          stampG(nB, nE, gOff);
        }
      }

      if (nC !== nE) {
        if (iB > 0 && vce > 0) {
          const iCAct = beta * iB;
          const ratio = vce > 1e-4 ? Math.tanh(vce / vceSat) / vce : (1 / vceSat);
          const gSec = Math.max(gOff, iCAct * ratio);
          stampG(nC, nE, gSec);
        } else {
          stampG(nC, nE, gOff);
        }
      }
    },
    readback(mod, getV) {
      const pins = getModPins(mod);
      const vB = pins.B ? getV(pins.B) : 0;
      const vC = pins.C ? getV(pins.C) : 0;
      const vE = pins.E ? getV(pins.E) : 0;
      const vbeOn = mod.spec.vbe || 0.7;
      const vceSat = mod.spec.vceSat || 0.2;
      const beta = mod.spec.beta || 100;
      const gBeOn = 0.05;
      const gOff = 1e-7;

      const vbe = s * (vB - vE);
      const vce = s * (vC - vE);
      const iB = vbe > vbeOn ? (vbe - vbeOn) * gBeOn : vbe * gOff;
      const iC = (iB > 0 && vce > 0) ? (beta * iB * Math.tanh(vce / vceSat)) : vce * gOff;
      const iE = -(iB + iC);

      mod.lastPinV = { B: vB, C: vC, E: vE };
      mod.lastPinI = { B: s * iB, C: s * iC, E: s * iE };
      mod.lastVbe = vbe;
      mod.lastVce = vce;
      mod.lastV = vce;
      mod.lastI = iC;
      mod.lastP = Math.abs(vbe * iB) + Math.abs(vce * iC);
      if (iB < 1e-5) mod.lastRegime = "Bloqué";
      else if (vce < 0.35 && iC < 0.9 * beta * iB) mod.lastRegime = "Saturé";
      else mod.lastRegime = "Linéaire";
      mod.overloaded = Math.abs(iC) > (mod.spec.iCMax || 0.5) || Math.abs(iB) > 0.05;
    }
  };
}

const MULTI_PIN_MODELS = {
  spdt: {
    nonLinear: false,
    stamp(mod, getIdx, stampG) {
      const pins = getModPins(mod);
      if (!pins.COM || !pins.NO || !pins.NC) return;
      const nCom = getIdx(pins.COM);
      const nNo = getIdx(pins.NO);
      const nNc = getIdx(pins.NC);
      const gNo = mod.closed ? 100 : 1e-9;
      const gNc = mod.closed ? 1e-9 : 100;
      if (nCom !== nNo) stampG(nCom, nNo, gNo);
      if (nCom !== nNc) stampG(nCom, nNc, gNc);
    },
    readback(mod, getV) {
      const pins = getModPins(mod);
      const vCom = pins.COM ? getV(pins.COM) : 0;
      const vNo = pins.NO ? getV(pins.NO) : 0;
      const vNc = pins.NC ? getV(pins.NC) : 0;
      const iNo = mod.closed ? (vCom - vNo) * 100 : (vCom - vNo) * 1e-9;
      const iNc = mod.closed ? (vCom - vNc) * 1e-9 : (vCom - vNc) * 100;
      mod.lastPinV = { COM: vCom, NO: vNo, NC: vNc };
      mod.lastPinI = { COM: -(iNo + iNc), NO: iNo, NC: iNc };
      mod.lastV = mod.closed ? (vCom - vNo) : (vCom - vNc);
      mod.lastI = mod.closed ? iNo : iNc;
      mod.lastP = Math.abs(mod.lastV * mod.lastI);
      mod.overloaded = false;
    }
  },
  bridge: {
    nonLinear: true,
    stamp(mod, getIdx, stampG, stampI, vPrev, _dt, isIdeal) {
      const pins = getModPins(mod);
      if (!pins.AC1 || !pins.AC2 || !pins["+"] || !pins["−"]) return;
      const nAc1 = getIdx(pins.AC1);
      const nAc2 = getIdx(pins.AC2);
      const nPos = getIdx(pins["+"]);
      const nNeg = getIdx(pins["−"]);
      const vf = mod.spec.vf || 0.7;
      const gOn = isIdeal ? 100 : 0.2;
      const gOff = isIdeal ? 1e-10 : 1e-7;
      const stampDiode = (nA, nC) => {
        if (nA === nC) return;
        const vd = (nA >= 0 ? vPrev[nA] : 0) - (nC >= 0 ? vPrev[nC] : 0);
        if (vd > vf) { stampG(nA, nC, gOn); stampI(nA, nC, -gOn * vf); }
        else stampG(nA, nC, gOff);
      };
      /* Pont de Graetz : D1 (AC1→+), D2 (AC2→+), D3 (−→AC1), D4 (−→AC2) */
      stampDiode(nAc1, nPos);
      stampDiode(nAc2, nPos);
      stampDiode(nNeg, nAc1);
      stampDiode(nNeg, nAc2);
    },
    readback(mod, getV) {
      const pins = getModPins(mod);
      const vAc1 = pins.AC1 ? getV(pins.AC1) : 0;
      const vAc2 = pins.AC2 ? getV(pins.AC2) : 0;
      const vPos = pins["+"] ? getV(pins["+"]) : 0;
      const vNeg = pins["−"] ? getV(pins["−"]) : 0;
      const vf = mod.spec.vf || 0.7;
      const dI = (va, vc) => ((va - vc) > vf ? (va - vc - vf) * 0.2 : (va - vc) * 1e-7);
      const iD1 = dI(vAc1, vPos);
      const iD2 = dI(vAc2, vPos);
      const iD3 = dI(vNeg, vAc1);
      const iD4 = dI(vNeg, vAc2);
      const iOut = Math.max(0, iD1 + iD2);
      mod.lastPinV = { AC1: vAc1, AC2: vAc2, "+": vPos, "−": vNeg };
      mod.lastPinI = { AC1: iD1 - iD3, AC2: iD2 - iD4, "+": -iOut, "−": iD3 + iD4 };
      mod.lastV = vPos - vNeg;
      mod.lastI = iOut;
      mod.lastP = Math.abs((vAc1 - vPos) * iD1) + Math.abs((vAc2 - vPos) * iD2)
        + Math.abs((vNeg - vAc1) * iD3) + Math.abs((vNeg - vAc2) * iD4);
      const active = [];
      if (iD1 > 1e-4) active.push("D1");
      if (iD2 > 1e-4) active.push("D2");
      if (iD3 > 1e-4) active.push("D3");
      if (iD4 > 1e-4) active.push("D4");
      mod.lastCond = active.join("+");
      mod.overloaded = Math.abs(iOut) > 1.0;
    }
  },
  npn: createBjtModel(false),
  pnp: createBjtModel(true),
  relay: {
    nonLinear: false,
    stamp(mod, getIdx, stampG, _stampI, _vPrev, _dt, isIdeal) {
      const pins = getModPins(mod);
      if (!pins.C1 || !pins.C2 || !pins.COM || !pins.NO || !pins.NC) return;
      const nC1 = getIdx(pins.C1);
      const nC2 = getIdx(pins.C2);
      const gCoil = 1 / Math.max(10, mod.spec.rCoil || 120);
      if (nC1 !== nC2) stampG(nC1, nC2, gCoil);
      if (!isIdeal) {
        const nCom = getIdx(pins.COM);
        const nNo = getIdx(pins.NO);
        const nNc = getIdx(pins.NC);
        const en = !!mod.energized;
        const gNo = en ? 100 : 1e-9;
        const gNc = en ? 1e-9 : 100;
        if (nCom !== nNo) stampG(nCom, nNo, gNo);
        if (nCom !== nNc) stampG(nCom, nNc, gNc);
      }
    },
    readback(mod, getV) {
      const pins = getModPins(mod);
      const vC1 = pins.C1 ? getV(pins.C1) : 0;
      const vC2 = pins.C2 ? getV(pins.C2) : 0;
      const vCom = pins.COM ? getV(pins.COM) : 0;
      const vNo = pins.NO ? getV(pins.NO) : 0;
      const vNc = pins.NC ? getV(pins.NC) : 0;
      const rCoil = Math.max(10, mod.spec.rCoil || 120);
      const vCoil = vC1 - vC2;
      const iCoil = vCoil / rCoil;
      const prevEn = !!mod.energized;
      const vPull = mod.spec.vPull || 4.0;
      const vDrop = mod.spec.vDrop || 1.5;
      if (!prevEn && Math.abs(vCoil) >= vPull) mod.energized = true;
      else if (prevEn && Math.abs(vCoil) <= vDrop) mod.energized = false;
      if (mod.energized !== prevEn) {
        mod.closed = mod.energized;
        state.simDirty = true;
        markTopologyDirty();
      }
      const en = !!mod.energized;
      const iNo = en ? (vCom - vNo) * 100 : (vCom - vNo) * 1e-9;
      const iNc = en ? (vCom - vNc) * 1e-9 : (vCom - vNc) * 100;
      mod.lastPinV = { C1: vC1, C2: vC2, COM: vCom, NO: vNo, NC: vNc };
      mod.lastPinI = { C1: iCoil, C2: -iCoil, COM: -(iNo + iNc), NO: iNo, NC: iNc };
      mod.lastCoilV = vCoil;
      mod.lastCoilI = iCoil;
      mod.lastV = vCoil;
      mod.lastI = iCoil;
      mod.lastP = Math.abs(vCoil * iCoil);
      mod.overloaded = Math.abs(vCoil) > (mod.spec.maxV || 12);
    }
  },
  mosfet: {
    nonLinear: true,
    stamp(mod, getIdx, stampG, _stampI, vPrev, _dt, isIdeal) {
      const pins = getModPins(mod);
      if (!pins.G || !pins.D || !pins.S) return;
      const nG = getIdx(pins.G);
      const nD = getIdx(pins.D);
      const nS = getIdx(pins.S);
      const vG = nG >= 0 ? vPrev[nG] : 0;
      const vD = nD >= 0 ? vPrev[nD] : 0;
      const vS = nS >= 0 ? vPrev[nS] : 0;
      const gOff = isIdeal ? 1e-10 : 1e-7;
      if (nG !== nS) stampG(nG, nS, isIdeal ? 1e-10 : 1e-8);
      if (nD === nS) return;
      const vgs = vG - vS;
      const vds = vD - vS;
      const vth = mod.spec.vth || 2.0;
      if (vgs > vth && vds > 0) {
        const vOv = vgs - vth;
        const k = mod.spec.k || 0.08;
        const iDSat = k * vOv * vOv;
        const rOn = mod.spec.rOn || 0.5;
        const vKnee = Math.max(0.15, iDSat * rOn);
        const ratio = vds > 1e-4 ? Math.tanh(vds / vKnee) / vds : (1 / vKnee);
        const gDs = Math.max(gOff, Math.min(1 / rOn, iDSat * ratio));
        stampG(nD, nS, gDs);
      } else {
        stampG(nD, nS, gOff);
      }
    },
    readback(mod, getV) {
      const pins = getModPins(mod);
      const vG = pins.G ? getV(pins.G) : 0;
      const vD = pins.D ? getV(pins.D) : 0;
      const vS = pins.S ? getV(pins.S) : 0;
      const vgs = vG - vS;
      const vds = vD - vS;
      const vth = mod.spec.vth || 2.0;
      const k = mod.spec.k || 0.08;
      const rOn = mod.spec.rOn || 0.5;
      const gOff = 1e-7;
      let iD = vds * gOff;
      let regime = "Bloqué";
      if (vgs > vth && vds > 0) {
        const vOv = vgs - vth;
        const iDSat = k * vOv * vOv;
        const vKnee = Math.max(0.15, iDSat * rOn);
        const ratio = vds > 1e-4 ? Math.tanh(vds / vKnee) / vds : (1 / vKnee);
        const gDs = Math.max(gOff, Math.min(1 / rOn, iDSat * ratio));
        iD = gDs * vds;
        regime = vds < vKnee * 1.2 ? "Ohmique" : "Saturé";
      }
      const iG = vgs * 1e-8;
      mod.lastPinV = { G: vG, D: vD, S: vS };
      mod.lastPinI = { G: iG, D: iD, S: -(iD + iG) };
      mod.lastVgs = vgs;
      mod.lastVds = vds;
      mod.lastV = vds;
      mod.lastI = iD;
      mod.lastP = Math.abs(vds * iD);
      mod.lastRegime = regime;
      mod.overloaded = Math.abs(iD) > (mod.spec.iDMax || 1.0);
    }
  },
  transformer: {
    nonLinear: false,
    stamp(mod, getIdx, stampG, _stampI, _vPrev, _dt, isIdeal, stampA) {
      const pins = getModPins(mod);
      if (!pins.P1 || !pins.P2 || !pins.S1 || !pins.S2) return;
      const nP1 = getIdx(pins.P1);
      const nP2 = getIdx(pins.P2);
      const nS1 = getIdx(pins.S1);
      const nS2 = getIdx(pins.S2);
      const rPri = Math.max(2, mod.spec.rPri || 20);
      const rSec = Math.max(1, mod.spec.rSec || 5);
      const gPri = 1 / rPri;
      const gSec = 1 / rSec;
      const isAc = state.psu.wave !== "dc";
      const ratio = Number.isFinite(mod.ratio) ? Math.min(2, Math.max(0.2, mod.ratio)) : (mod.spec.ratio || 0.5);

      if (nP1 !== nP2) stampG(nP1, nP2, gPri);
      if (nS1 !== nS2) stampG(nS1, nS2, gSec);
      if (isAc && stampA && nP1 !== nP2 && nS1 !== nS2) {
        const gCoupl = ratio * gSec;
        stampG(nP1, nP2, ratio * ratio * gSec);
        stampA(nS1, nP1, -gCoupl);
        stampA(nS1, nP2, gCoupl);
        stampA(nS2, nP1, gCoupl);
        stampA(nS2, nP2, -gCoupl);
        stampA(nP1, nS1, -gCoupl);
        stampA(nP1, nS2, gCoupl);
        stampA(nP2, nS1, gCoupl);
        stampA(nP2, nS2, -gCoupl);
      }
    },
    readback(mod, getV) {
      const pins = getModPins(mod);
      const vP1 = pins.P1 ? getV(pins.P1) : 0;
      const vP2 = pins.P2 ? getV(pins.P2) : 0;
      const vS1 = pins.S1 ? getV(pins.S1) : 0;
      const vS2 = pins.S2 ? getV(pins.S2) : 0;
      const rPri = Math.max(2, mod.spec.rPri || 20);
      const rSec = Math.max(1, mod.spec.rSec || 5);
      const isAc = state.psu.wave !== "dc";
      const ratio = Number.isFinite(mod.ratio) ? Math.min(2, Math.max(0.2, mod.ratio)) : (mod.spec.ratio || 0.5);
      const vPri = vP1 - vP2;
      const vSec = vS1 - vS2;
      const iSec = isAc ? (ratio * vPri - vSec) / rSec : (-vSec / rSec);
      const iPri = vPri / rPri + (isAc ? ratio * iSec : 0);
      mod.lastPinV = { P1: vP1, P2: vP2, S1: vS1, S2: vS2 };
      mod.lastPinI = { P1: iPri, P2: -iPri, S1: -iSec, S2: iSec };
      mod.lastVPri = vPri;
      mod.lastVSec = vSec;
      mod.lastIsAc = isAc;
      mod.lastV = vSec;
      mod.lastI = iSec;
      mod.lastP = Math.abs(vSec * iSec);
      mod.overloaded = Math.abs(iPri) > (mod.spec.iMax || 0.5) || Math.abs(iSec) > (mod.spec.iMax || 0.5) * 2;
    }
  },
  opamp: {
    nonLinear: true,
    stamp(mod, getIdx, stampG, stampI, vPrev, _dt, _isIdeal, stampA) {
      const pins = getModPins(mod);
      if (!pins["IN+"] || !pins["IN−"] || !pins["V−"] || !pins.OUT || !pins["V+"]) return;
      const nP = getIdx(pins["IN+"]);
      const nM = getIdx(pins["IN−"]);
      const nVp = getIdx(pins["V+"]);
      const nVm = getIdx(pins["V−"]);
      const nOut = getIdx(pins.OUT);
      const rIn = mod.spec.rIn || 1e6;
      const gOut = 1 / Math.max(5, mod.spec.rOut || 50);
      const gain = mod.spec.gain || 1000;
      const vDrop = mod.spec.vDrop || 0.5;
      if (nP !== nM) stampG(nP, nM, 1 / rIn);

      const vVp = nVp >= 0 ? vPrev[nVp] : 0;
      const vVm = nVm >= 0 ? vPrev[nVm] : 0;
      const powered = (vVp - vVm) > 2.0;
      if (!powered) {
        if (nOut >= 0) stampG(nOut, -1, 1e-6);
        return;
      }
      const vHigh = vVp - vDrop;
      const vLow = vVm + vDrop;
      const vMid = (vHigh + vLow) * 0.5;
      const vInP = nP >= 0 ? vPrev[nP] : 0;
      const vInM = nM >= 0 ? vPrev[nM] : 0;
      const vOutPrev = nOut >= 0 ? vPrev[nOut] : 0;
      const vOpen = vMid + gain * (vInP - vInM);

      if (vOutPrev >= vHigh && vOpen >= vHigh) {
        stampG(nOut, -1, gOut);
        stampI(-1, nOut, gOut * vHigh);
      } else if (vOutPrev <= vLow && vOpen <= vLow) {
        stampG(nOut, -1, gOut);
        stampI(-1, nOut, gOut * vLow);
      } else if (stampA) {
        stampG(nOut, -1, gOut);
        if (nOut >= 0) {
          if (nP >= 0) stampA(nOut, nP, -gOut * gain);
          if (nM >= 0) stampA(nOut, nM, gOut * gain);
        }
        stampI(-1, nOut, gOut * vMid);
      } else {
        stampG(nOut, -1, gOut);
        stampI(-1, nOut, gOut * Math.min(vHigh, Math.max(vLow, vOpen)));
      }
    },
    readback(mod, getV) {
      const pins = getModPins(mod);
      const vP = pins["IN+"] ? getV(pins["IN+"]) : 0;
      const vM = pins["IN−"] ? getV(pins["IN−"]) : 0;
      const vVp = pins["V+"] ? getV(pins["V+"]) : 0;
      const vVm = pins["V−"] ? getV(pins["V−"]) : 0;
      const vOut = pins.OUT ? getV(pins.OUT) : 0;
      const vDrop = mod.spec.vDrop || 0.5;
      const powered = (vVp - vVm) > 2.0;
      const vHigh = vVp - vDrop;
      const vLow = vVm + vDrop;
      const vMid = (vHigh + vLow) * 0.5;
      const gain = mod.spec.gain || 1000;
      const vDiff = vP - vM;
      const vOpen = vMid + gain * vDiff;
      let st = "Non alimenté";
      if (powered) {
        if (vOpen >= vHigh) st = "Sat +";
        else if (vOpen <= vLow) st = "Sat −";
        else st = "Linéaire";
      }
      const rOut = Math.max(5, mod.spec.rOut || 50);
      const target = powered ? Math.min(vHigh, Math.max(vLow, vOpen)) : 0;
      const iOut = powered ? (target - vOut) / rOut : 0;
      mod.lastPinV = { "IN+": vP, "IN−": vM, "V−": vVm, OUT: vOut, "V+": vVp };
      mod.lastPinI = { "IN+": vDiff / 1e6, "IN−": -vDiff / 1e6, "V−": 0, OUT: iOut, "V+": 0 };
      mod.lastVdiff = vDiff;
      mod.lastVout = vOut;
      mod.lastState = st;
      mod.lastV = vOut;
      mod.lastI = iOut;
      mod.lastP = Math.abs(vOut * iOut);
      mod.overloaded = Math.abs(iOut) > 0.08;
    }
  },
  ne555: {
    nonLinear: false,
    stamp(mod, getIdx, stampG, stampI) {
      const pins = getModPins(mod);
      if (!pins.GND || !pins.TRIG || !pins.OUT || !pins.RST || !pins.CTRL || !pins.THR || !pins.DIS || !pins.VCC) return;
      const nGnd = getIdx(pins.GND);
      const nTrig = getIdx(pins.TRIG);
      const nOut = getIdx(pins.OUT);
      const nRst = getIdx(pins.RST);
      const nCtrl = getIdx(pins.CTRL);
      const nThr = getIdx(pins.THR);
      const nDis = getIdx(pins.DIS);
      const nVcc = getIdx(pins.VCC);
      const gOut = 1 / Math.max(5, mod.spec.rOut || 20);
      const gDis = 1 / Math.max(5, mod.spec.rDis || 15);

      /* Diviseur interne 3 × 5 kΩ : VCC → CTRL (5 kΩ), CTRL → GND (10 kΩ) */
      if (nVcc !== nCtrl) stampG(nVcc, nCtrl, 1 / 5000);
      if (nCtrl !== nGnd) stampG(nCtrl, nGnd, 1 / 10000);
      /* Pull-up faible sur RST pour fonctionnement même si broche 4 laissée libre */
      if (nVcc !== nRst) stampG(nVcc, nRst, 1 / 100000);
      if (nTrig !== nGnd) stampG(nTrig, nGnd, 1e-7);
      if (nThr !== nGnd) stampG(nThr, nGnd, 1e-7);

      if (mod.powered) {
        const vHigh = Math.max(0.5, (mod.lastVcc || 0) - 0.8);
        const vLow = (mod.lastGnd || 0) + 0.1;
        const vDrive = mod.ffQ ? vHigh : vLow;
        if (nOut >= 0) {
          stampG(nOut, -1, gOut);
          stampI(-1, nOut, gOut * vDrive);
        }
        if (nDis !== nGnd) {
          stampG(nDis, nGnd, mod.ffQ ? 1e-8 : gDis);
        }
      } else {
        if (nOut !== nGnd) stampG(nOut, nGnd, 1e-6);
        if (nDis !== nGnd) stampG(nDis, nGnd, 1e-8);
      }
    },
    readback(mod, getV) {
      const pins = getModPins(mod);
      const vGnd = pins.GND ? getV(pins.GND) : 0;
      const vTrig = pins.TRIG ? getV(pins.TRIG) : 0;
      const vOut = pins.OUT ? getV(pins.OUT) : 0;
      const vRst = pins.RST ? getV(pins.RST) : 0;
      const vCtrl = pins.CTRL ? getV(pins.CTRL) : 0;
      const vThr = pins.THR ? getV(pins.THR) : 0;
      const vDis = pins.DIS ? getV(pins.DIS) : 0;
      const vVcc = pins.VCC ? getV(pins.VCC) : 0;

      const vSup = vVcc - vGnd;
      const prevPow = !!mod.powered;
      const prevQ = !!mod.ffQ;
      mod.powered = vSup >= (mod.spec.vMin || 3.0);
      mod.lastVcc = vVcc;
      mod.lastGnd = vGnd;

      if (mod.powered) {
        const vThrRef = vCtrl;
        const vTrigRef = vGnd + (vCtrl - vGnd) * 0.5;
        const rstLow = (vRst - vGnd) < 0.7;
        if (rstLow) mod.ffQ = false;
        else if (vThr >= vThrRef) mod.ffQ = false;
        else if (vTrig <= vTrigRef) mod.ffQ = true;
      } else {
        mod.ffQ = false;
      }

      if (mod.ffQ !== prevQ || mod.powered !== prevPow) {
        state.simDirty = true;
        markTopologyDirty();
      }
      const rOut = Math.max(5, mod.spec.rOut || 20);
      const vDrive = mod.powered ? (mod.ffQ ? Math.max(0.5, vVcc - 0.8) : (vGnd + 0.1)) : vGnd;
      const iOut = mod.powered ? (vDrive - vOut) / rOut : 0;
      mod.lastPinV = { GND: vGnd, TRIG: vTrig, OUT: vOut, RST: vRst, CTRL: vCtrl, THR: vThr, DIS: vDis, VCC: vVcc };
      mod.lastPinI = { GND: 0, TRIG: 0, OUT: iOut, RST: 0, CTRL: 0, THR: 0, DIS: (!mod.ffQ && mod.powered) ? (vDis - vGnd) / (mod.spec.rDis || 15) : 0, VCC: vSup / 15000 + Math.abs(iOut) };
      mod.lastState = !mod.powered ? "Non alimenté" : ((vRst - vGnd) < 0.7 ? "Reset" : (mod.ffQ ? "OUT = HAUT" : "OUT = BAS"));
      mod.lastV = vOut - vGnd;
      mod.lastI = iOut;
      mod.lastP = Math.abs(vSup * (vSup / 15000)) + Math.abs((vDrive - vOut) * iOut);
      mod.overloaded = vSup > (mod.spec.vMax || 16);
    }
  }
};

function getPsuInstantVoltage(t) {
  if (!state.psu.on) return 0;
  const v = state.psu.voltage, f = state.psu.freq;
  if (state.psu.wave === "dc") return v;
  const phase = (t * f) % 1;
  if (state.psu.wave === "sine") return v * Math.sin(2 * Math.PI * phase);
  if (state.psu.wave === "square") return phase < 0.5 ? v : -v;
  if (state.psu.wave === "triangle") return phase < 0.25 ? 4 * v * phase : phase < 0.75 ? 2 * v - 4 * v * phase : -4 * v + 4 * v * phase;
  return v;
}

function formatCapacitance(c) {
  if (!Number.isFinite(c) || c <= 0) return "0,0 nF";
  if (c >= 1e-3) return (c * 1e3).toFixed(2).replace(".", ",") + " mF";
  if (c >= 1e-6) return (c * 1e6).toFixed(c >= 1e-5 ? 1 : 2).replace(".", ",") + " µF";
  if (c >= 1e-9) return (c * 1e9).toFixed(1).replace(".", ",") + " nF";
  return Math.round(c * 1e12) + " pF";
}

function formatCurrentLimit(iLim) {
  const lim = Math.max(0.01, Math.min(1.0, Number.isFinite(iLim) ? iLim : 1.0));
  if (lim >= 0.999) return "1 A";
  return Math.round(lim * 1000) + " mA";
}

function computeDmmTrueRms(fallbackAbsV) {
  const buf = state.dmm.vBuf;
  const tBuf = state.dmm.tBuf;
  if (!buf || buf.length < 4 || !tBuf || tBuf.length !== buf.length) return fallbackAbsV;
  if (typeof window !== "undefined" && window.STEScope && typeof window.STEScope.computeMetrics === "function") {
    return window.STEScope.computeMetrics(buf, tBuf).rms;
  }
  let sumSq = 0;
  for (let i = 0; i < buf.length; i++) sumSq += buf[i] * buf[i];
  return Math.sqrt(sumSq / buf.length);
}

function computeEquivalentCapacitance(wireFind) {
  const gndRoot = wireFind("J:DMM-");
  const posRoot = wireFind("J:DMM+");
  if (gndRoot === posRoot) return Infinity;

  // Fusionne les courts-circuits francs (interrupteurs fermés, cavaliers, fusibles sains)
  const parent = {};
  for (let i = 0; i < BASE_NODES.length; i++) {
    const r = wireFind(BASE_NODES[i]);
    parent[r] = r;
  }
  const find = (x) => {
    const r = wireFind(x);
    if (parent[r] === undefined) parent[r] = r;
    let cur = r;
    while (parent[cur] !== cur) cur = parent[cur];
    parent[r] = cur;
    return cur;
  };
  const union = (a, b) => {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };
  const capEdges = [];
  for (let i = 0; i < state.modules.length; i++) {
    const m = state.modules[i];
    const t = m.spec.type;
    if (t === "jumper" || ((t === "switch" || t === "pushbutton") && m.closed) || (t === "fuse" && !m.blown)) {
      union(endpointToBase(m.sockA), endpointToBase(m.sockB));
    } else if (t === "capacitor" || t === "capacitor_np") {
      capEdges.push({ a: m.sockA, b: m.sockB, c: Math.max(0, m.spec.value || 0) });
    }
  }
  if (!capEdges.length) return 0;
  const pR = find("J:DMM+");
  const nR = find("J:DMM-");
  if (pR === nR) return Infinity;

  const idxMap = {};
  let nNodes = 0;
  for (let i = 0; i < BASE_NODES.length; i++) {
    const r = find(BASE_NODES[i]);
    if (r === nR) idxMap[r] = -1;
    else if (idxMap[r] === undefined) idxMap[r] = nNodes++;
  }
  const pIdx = idxMap[pR];
  if (pIdx === undefined || pIdx < 0) return 0;

  const tot = nNodes + 1;
  ensureMnaCapacity(tot);
  const { A, z } = getMnaBuffers(tot);
  for (let i = 0; i < nNodes; i++) A[i][i] += 1e-18;
  for (let i = 0; i < capEdges.length; i++) {
    const na = idxMap[find(endpointToBase(capEdges[i].a))];
    const nb = idxMap[find(endpointToBase(capEdges[i].b))];
    if (na === nb || capEdges[i].c <= 0) continue;
    const g = capEdges[i].c;
    if (na >= 0) A[na][na] += g;
    if (nb >= 0) A[nb][nb] += g;
    if (na >= 0 && nb >= 0) { A[na][nb] -= g; A[nb][na] -= g; }
  }
  A[pIdx][nNodes] += 1;
  A[nNodes][pIdx] += 1;
  z[nNodes] = 1.0;
  const sol = solveGaussian(A, z, tot);
  const cEq = -(sol[nNodes] || 0);
  return cEq > 1e-12 ? cEq : 0;
}

function stepSimulation(dt) {
  if (state.topoDirty || !state.topoCache) rebuildTopologyAndAnalyze();
  const tc = state.topoCache;
  const { numNodes, getIdx, hasNonLinear, psuPos, psuNeg, dmmP, dmmN, oscCh1, oscCh2, oscGnd, wireFind } = tc;
  const hasPsu = state.psu.on;
  const dmmMode = state.dmm.mode;
  const isPassiveDmmMode = dmmMode === "OHM" || dmmMode === "CONT" || dmmMode === "DIODE" || dmmMode === "CAP";
  const hasOhmMeter = !hasPsu && (dmmMode === "OHM" || dmmMode === "CONT");
  const hasDiodeTest = !hasPsu && dmmMode === "DIODE";
  const iLim = Math.max(0.01, Math.min(1.0, Number.isFinite(state.psu.iLimit) ? state.psu.iLimit : 1.0));
  const psuV = getPsuInstantVoltage(state.simTime);

  const solvePass = (ccMode) => {
    const useVoltagePsu = hasPsu && !ccMode;
    const totalVars = numNodes + (useVoltagePsu ? 1 : 0) + ((hasOhmMeter || hasDiodeTest) ? 1 : 0);
    if (totalVars === 0) return { sol: [], totalVars: 0, useVoltagePsu };
    const maxIter = hasNonLinear ? 28 : 1;
    ensureMnaCapacity(totalVars);
    const vPrev = _mnaPool.vPrev;
    vPrev.fill(0, 0, totalVars);
    let solution = vPrev;

    for (let iter = 0; iter < maxIter; iter++) {
      const { A, z } = getMnaBuffers(totalVars);
      for (let i = 0; i < numNodes; i++) A[i][i] += 1e-9;

      const stampG = (n1, n2, g) => {
        if (n1 >= 0) A[n1][n1] += g;
        if (n2 >= 0) A[n2][n2] += g;
        if (n1 >= 0 && n2 >= 0) { A[n1][n2] -= g; A[n2][n1] -= g; }
      };
      const stampI = (n1, n2, iVal) => {
        if (n1 >= 0) z[n1] -= iVal;
        if (n2 >= 0) z[n2] += iVal;
      };
      const stampA = (r, c, val) => {
        if (r >= 0 && c >= 0) A[r][c] += val;
      };

      stampG(dmmP, dmmN, dmmMode === "mA" ? 10 : 1e-7);
      stampG(oscCh1, oscGnd, 1e-6);
      stampG(oscCh2, oscGnd, 1e-6);

      for (let mIdx = 0; mIdx < state.modules.length; mIdx++) {
        const mod = state.modules[mIdx];
        const t = mod.spec.type;
        if (MULTI_PIN_MODELS[t]) {
          MULTI_PIN_MODELS[t].stamp(mod, getIdx, stampG, stampI, vPrev, dt, false, stampA);
          continue;
        }
        const nA = getIdx(mod.sockA), nB = getIdx(mod.sockB);
        if (nA === nB) continue;
        if (t === "jumper") stampG(nA, nB, 100);
        else if (t === "switch" || t === "pushbutton") stampG(nA, nB, mod.closed ? 100 : 1e-9);
        else if (t === "fuse") stampG(nA, nB, mod.blown ? 1e-9 : (1 / (mod.spec.rOn || 0.2)));
        else if (t === "resistor") stampG(nA, nB, 1 / Math.max(0.01, mod.spec.value));
        else if (t === "pot" || t === "rheostat") stampG(nA, nB, 1 / Math.max(1, mod.ratio * mod.spec.maxR));
        else if (t === "ldr") stampG(nA, nB, 1 / Math.max(1, getLdrR(mod)));
        else if (t === "ntc") stampG(nA, nB, 1 / Math.max(1, getNtcR(mod)));
        else if (t === "ptc") stampG(nA, nB, 1 / Math.max(1, getPtcR(mod)));
        else if (t === "buzzer") stampG(nA, nB, 1 / Math.max(10, mod.spec.rNom || 300));
        else if (t === "motor") stampG(nA, nB, 1 / Math.max(1, mod.spec.rNom || 30));
        else if (t === "photodiode") {
          const vd = (nA >= 0 ? vPrev[nA] : 0) - (nB >= 0 ? vPrev[nB] : 0);
          const vf = mod.spec.vf || 0.6;
          const iPh = getPhotodiodeCurrent(mod);
          if (vd > vf) { stampG(nA, nB, 0.2); stampI(nA, nB, -0.2 * vf - iPh); }
          else { stampG(nA, nB, 1e-7); stampI(nA, nB, -iPh); }
        } else if (t === "lamp") {
          const vd = Math.abs((nA >= 0 ? vPrev[nA] : 0) - (nB >= 0 ? vPrev[nB] : 0));
          stampG(nA, nB, 1 / Math.max(0.5, getLampR(mod, vd)));
        } else if (t === "capacitor" || t === "capacitor_np") {
          const gC = mod.spec.value / Math.max(1e-5, dt);
          stampG(nA, nB, gC);
          stampI(nB, nA, gC * (mod.vCap || 0));
        } else if (t === "inductor") {
          const rL = mod.spec.rSeries || 1, xL = (mod.spec.value || 10e-3) / Math.max(1e-5, dt);
          const gL = 1 / (rL + xL);
          stampG(nA, nB, gL);
          stampI(nA, nB, gL * xL * (mod.iL || 0));
        } else if (t === "diode" || t === "schottky" || t === "zener" || t === "led") {
          const vd = (nA >= 0 ? vPrev[nA] : 0) - (nB >= 0 ? vPrev[nB] : 0);
          const vf = mod.spec.vf || (t === "schottky" ? 0.3 : 0.7), vz = mod.spec.vz || 1e6;
          if (vd > vf) { stampG(nA, nB, 0.2); stampI(nA, nB, -0.2 * vf); }
          else if (t === "zener" && vd < -vz) { stampG(nA, nB, 0.2); stampI(nA, nB, 0.2 * vz); }
          else stampG(nA, nB, 1e-7);
        }
      }

      if (useVoltagePsu) {
        const k = numNodes;
        if (psuPos >= 0) { A[psuPos][k] += 1; A[k][psuPos] += 1; }
        if (psuNeg >= 0) { A[psuNeg][k] -= 1; A[k][psuNeg] -= 1; }
        A[k][k] -= 0.2;
        z[k] = psuV;
      } else if (hasPsu && ccMode) {
        const sign = psuV >= 0 ? 1 : -1;
        stampI(psuNeg, psuPos, sign * iLim);
      }

      if (hasOhmMeter) {
        const k = numNodes + (useVoltagePsu ? 1 : 0);
        if (dmmP >= 0) { A[dmmP][k] += 1; A[k][dmmP] += 1; }
        if (dmmN >= 0) { A[dmmN][k] -= 1; A[k][dmmN] -= 1; }
        A[k][k] -= 100;
        z[k] = 1.0;
      } else if (hasDiodeTest) {
        // Source de test 3,5 V avec résistance interne de limitation (courant max ~1 mA)
        const k = numNodes + (useVoltagePsu ? 1 : 0);
        if (dmmP >= 0) { A[dmmP][k] += 1; A[k][dmmP] += 1; }
        if (dmmN >= 0) { A[dmmN][k] -= 1; A[k][dmmN] -= 1; }
        A[k][k] -= 1000;
        z[k] = 3.5;
      }

      solution = solveGaussian(A, z, totalVars);
      if (!hasNonLinear) break;
      let maxDiff = 0;
      for (let i = 0; i < numNodes; i++) {
        const d = Math.abs(solution[i] - vPrev[i]);
        if (d > maxDiff) maxDiff = d;
        vPrev[i] = vPrev[i] + 0.7 * (solution[i] - vPrev[i]);
      }
      if (maxDiff < 1e-4) break;
    }

    return { sol: solution, totalVars, useVoltagePsu };
  };

  let pass = solvePass(false);
  if (pass.totalVars === 0) { state.psu.current = 0; state.psu.limiting = false; return; }

  let isLimiting = false;
  if (hasPsu) {
    const iCv = -(pass.sol[numNodes] || 0);
    if (Math.abs(iCv) > iLim + 1e-6 && Math.abs(psuV) > 1e-6) {
      const ccPass = solvePass(true);
      const vCcP = psuPos >= 0 ? (ccPass.sol[psuPos] || 0) : 0;
      const vCcN = psuNeg >= 0 ? (ccPass.sol[psuNeg] || 0) : 0;
      const vCc = vCcP - vCcN;
      const sign = psuV >= 0 ? 1 : -1;
      if (Number.isFinite(vCc) && sign * vCc <= Math.abs(psuV) + 0.05) {
        pass = ccPass;
        isLimiting = true;
      }
    }
  }

  const solution = pass.sol;
  const getV = (ep) => { const idx = getIdx(ep); return idx >= 0 ? (solution[idx] || 0) : 0; };
  for (let b = 0; b < 24; b++) {
    const idx = getIdx("B:" + b);
    state.nodeVoltagesByRoot[wireFind("B:" + b)] = idx >= 0 ? (solution[idx] || 0) : 0;
  }

  if (hasPsu) {
    if (isLimiting) {
      state.psu.current = (psuV >= 0 ? 1 : -1) * iLim;
      state.psu.limiting = true;
    } else {
      const iPsu = -(solution[numNodes] || 0);
      state.psu.current = iPsu;
      state.psu.limiting = false;
    }
  } else {
    state.psu.current = 0;
    state.psu.limiting = false;
  }

  let anyOverload = false;
  for (let mIdx = 0; mIdx < state.modules.length; mIdx++) {
    const mod = state.modules[mIdx];
    const t = mod.spec.type;
    if (MULTI_PIN_MODELS[t]) {
      MULTI_PIN_MODELS[t].readback(mod, getV, dt);
      if (mod.overloaded) anyOverload = true;
      continue;
    }
    const v = getV(mod.sockA) - getV(mod.sockB);
    let i = 0;
    if (t === "jumper") i = v * 100;
    else if (t === "switch" || t === "pushbutton") i = mod.closed ? v * 100 : 0;
    else if (t === "fuse") i = mod.blown ? 0 : (v / (mod.spec.rOn || 0.2));
    else if (t === "resistor") i = v / Math.max(0.01, mod.spec.value);
    else if (t === "pot" || t === "rheostat") i = v / Math.max(1, mod.ratio * mod.spec.maxR);
    else if (t === "ldr") i = v / Math.max(1, getLdrR(mod));
    else if (t === "ntc") i = v / Math.max(1, getNtcR(mod));
    else if (t === "ptc") i = v / Math.max(1, getPtcR(mod));
    else if (t === "buzzer") i = v / Math.max(10, mod.spec.rNom || 300);
    else if (t === "motor") i = v / Math.max(1, mod.spec.rNom || 30);
    else if (t === "photodiode") {
      const vf = mod.spec.vf || 0.6;
      const iPh = getPhotodiodeCurrent(mod);
      i = v > vf ? (v - vf) * 0.2 - iPh : v * 1e-7 - iPh;
    } else if (t === "lamp") i = v / Math.max(0.5, getLampR(mod, Math.abs(v)));
    else if (t === "capacitor" || t === "capacitor_np") {
      const gC = mod.spec.value / Math.max(1e-5, dt);
      i = gC * (v - (mod.vCap || 0));
      mod.vCap = v;
    } else if (t === "inductor") {
      const rL = mod.spec.rSeries || 1, xL = (mod.spec.value || 10e-3) / Math.max(1e-5, dt);
      const gL = 1 / (rL + xL);
      i = gL * v + gL * xL * (mod.iL || 0);
      mod.iL = i;
    } else if (t === "diode" || t === "schottky" || t === "zener" || t === "led") {
      const vf = mod.spec.vf || (t === "schottky" ? 0.3 : 0.7), vz = mod.spec.vz || 1e6;
      if (v > vf) i = (v - vf) * 0.2;
      else if (t === "zener" && v < -vz) i = (v + vz) * 0.2;
      else i = v * 1e-7;
    }
    mod.lastV = v;
    mod.lastI = i;
    mod.lastP = Math.abs(v * i);
    mod.overloaded = false;
    if (t === "resistor" && mod.spec.power && mod.lastP > mod.spec.power * 1.1) { mod.overloaded = true; anyOverload = true; }
    if (t === "lamp" && mod.spec.power && mod.lastP > mod.spec.power * 1.4) { mod.overloaded = true; anyOverload = true; }
    if (t === "led" && mod.lastI > 0.035) { mod.overloaded = true; anyOverload = true; }
    if (t === "buzzer" && Math.abs(v) > (mod.spec.maxV || 9)) { mod.overloaded = true; anyOverload = true; }
    if (t === "motor" && Math.abs(v) > (mod.spec.maxV || 12)) { mod.overloaded = true; anyOverload = true; }
    if (t === "capacitor" && (v < -1.5 || Math.abs(v) > mod.spec.maxV)) { mod.overloaded = true; anyOverload = true; }
    if (t === "capacitor_np" && Math.abs(v) > mod.spec.maxV) { mod.overloaded = true; anyOverload = true; }
    if (t === "fuse") {
      if (!mod.blown && Math.abs(i) > (mod.spec.iMax || 0.25)) {
        mod.blown = true;
        state.fuseBlownDirty = true;
        markTopologyDirty();
      }
      if (mod.blown) { mod.overloaded = true; anyOverload = true; }
    }
  }

  let alertHtml = "";
  if (state.psu.limiting) alertHtml += `<span class="badge-err">⚠️ Limite ${formatCurrentLimit(iLim)}</span>`;
  if (anyOverload) alertHtml += (alertHtml ? " " : "") + '<span class="badge-err">🔥 Surcharge !</span>';
  if (alertHtml !== state.domCache.alerts) {
    state.domCache.alerts = alertHtml;
    alertZone.innerHTML = alertHtml;
  }

  const dmmV = getV("J:DMM+") - getV("J:DMM-");
  if (!state.dmm.vBuf) state.dmm.vBuf = [];
  if (!state.dmm.tBuf) state.dmm.tBuf = [];
  state.dmm.vBuf.push(dmmV);
  state.dmm.tBuf.push(state.simTime);
  if (state.dmm.vBuf.length > 400) { state.dmm.vBuf.shift(); state.dmm.tBuf.shift(); }

  state.dmm.continuityBeep = false;
  state.dmm.poweredWarn = hasPsu && isPassiveDmmMode;

  if (dmmMode === "VDC") state.dmm.reading = dmmV.toFixed(2) + " V";
  else if (dmmMode === "VAC") {
    const vRms = state.psu.wave === "dc" ? Math.abs(dmmV) : computeDmmTrueRms(Math.abs(dmmV));
    state.dmm.reading = vRms.toFixed(2) + " V~";
  } else if (dmmMode === "mA") {
    const ma = (dmmV / 0.1) * 1000;
    state.dmm.reading = Math.abs(ma) >= 1000 ? (ma / 1000).toFixed(2) + " A" : ma.toFixed(1) + " mA";
  } else if (dmmMode === "OHM") {
    if (hasPsu) state.dmm.reading = "OFF ALIM!";
    else {
      const iTest = -(solution[numNodes] || 0);
      state.dmm.reading = Math.abs(iTest) < 1e-6 ? "OL (∞ Ω)" : formatResistance(Math.max(0, dmmV / iTest));
    }
  } else if (dmmMode === "CONT") {
    if (hasPsu) state.dmm.reading = "OFF ALIM!";
    else {
      const iTest = -(solution[numNodes] || 0);
      if (Math.abs(iTest) < 1e-6) state.dmm.reading = "OL (∞ Ω)";
      else {
        const rVal = Math.max(0, dmmV / iTest);
        state.dmm.continuityBeep = rVal < 30;
        state.dmm.reading = formatResistance(rVal) + (rVal < 30 ? " ♪" : "");
      }
    }
  } else if (dmmMode === "DIODE") {
    if (hasPsu) state.dmm.reading = "OFF ALIM!";
    else if (dmmV >= 3.25) state.dmm.reading = "OL";
    else state.dmm.reading = Math.max(0, dmmV).toFixed(2) + " V";
  } else if (dmmMode === "CAP") {
    if (hasPsu) state.dmm.reading = "OFF ALIM!";
    else {
      const cEq = computeEquivalentCapacitance(wireFind);
      state.dmm.reading = cEq === Infinity ? "COURT-C" : formatCapacitance(cEq);
    }
  }

  const ch1 = getV("J:OSC_CH1") - getV("J:OSC_GND");
  const ch2 = getV("J:OSC_CH2") - getV("J:OSC_GND");
  if (state.scope.run) {
    if (!state.scope.tBuf) state.scope.tBuf = [];
    state.scope.tBuf.push(state.simTime);
    state.scope.ch1Buf.push(ch1);
    state.scope.ch2Buf.push(ch2);
    const maxLen = 1600;
    if (state.scope.ch1Buf.length > maxLen) {
      state.scope.tBuf.shift();
      state.scope.ch1Buf.shift();
      state.scope.ch2Buf.shift();
    }
  }

  state.dmm.idealReading = computeIdealDmmReading(dt, psuV, wireFind, hasNonLinear, isLimiting, iLim);
}

function computeIdealDmmReading(dt, psuV, wireFind, hasNonLinear, isLimiting, iLim) {
  const gndRoot = wireFind("J:PSU-");
  const idxMap = {};
  let nIdeal = 0;
  for (let i = 0; i < BASE_NODES.length; i++) {
    const r = wireFind(BASE_NODES[i]);
    if (r === gndRoot) idxMap[r] = -1;
    else if (idxMap[r] === undefined) idxMap[r] = nIdeal++;
  }
  const getIIdx = (ep) => idxMap[wireFind(endpointToBase(ep))];

  const dmmMode = state.dmm.mode;
  const hasPsu = state.psu.on;
  const isIdealAmmeter = dmmMode === "mA";
  const isIdealOhm = !hasPsu && (dmmMode === "OHM" || dmmMode === "CONT");
  const isIdealDiode = !hasPsu && dmmMode === "DIODE";
  if (dmmMode === "CAP") {
    if (hasPsu) return "OFF ALIM!";
    const cEq = computeEquivalentCapacitance(wireFind);
    return cEq === Infinity ? "COURT-C" : formatCapacitance(cEq);
  }
  if ((dmmMode === "OHM" || dmmMode === "CONT" || dmmMode === "DIODE") && hasPsu) {
    return "OFF ALIM!";
  }

  const useVoltagePsu = hasPsu && !isLimiting;
  const useCurrentPsu = hasPsu && !!isLimiting;
  const limA = Math.max(0.01, Math.min(1.0, Number.isFinite(iLim) ? iLim : 1.0));
  const dmmP = getIIdx("J:DMM+"), dmmN = getIIdx("J:DMM-");
  const psuPos = getIIdx("J:PSU+"), psuNeg = getIIdx("J:PSU-");
  const addDmmSrc = isIdealAmmeter || isIdealOhm || isIdealDiode;
  const tot = nIdeal + (useVoltagePsu ? 1 : 0) + (addDmmSrc ? 1 : 0);
  if (tot === 0) return (dmmMode === "OHM" || dmmMode === "CONT") ? "OL (∞ Ω)" : (dmmMode === "DIODE" ? "OL" : "0.00 V");

  const maxIt = hasNonLinear ? 24 : 1;
  ensureMnaCapacity(tot);
  const vP = _mnaPool.vPrevIdeal;
  vP.fill(0, 0, tot);
  let sol = vP;

  for (let it = 0; it < maxIt; it++) {
    const { A, z } = getMnaBuffers(tot);
    for (let i = 0; i < nIdeal; i++) A[i][i] += 1e-11;

    const sG = (n1, n2, g) => {
      if (n1 >= 0) A[n1][n1] += g;
      if (n2 >= 0) A[n2][n2] += g;
      if (n1 >= 0 && n2 >= 0) { A[n1][n2] -= g; A[n2][n1] -= g; }
    };
    const sI = (n1, n2, iv) => {
      if (n1 >= 0) z[n1] -= iv;
      if (n2 >= 0) z[n2] += iv;
    };
    const sA = (r, c, val) => {
      if (r >= 0 && c >= 0) A[r][c] += val;
    };

    for (let mIdx = 0; mIdx < state.modules.length; mIdx++) {
      const mod = state.modules[mIdx];
      const t = mod.spec.type;
      if (t === "spdt") continue;
      if (MULTI_PIN_MODELS[t]) {
        MULTI_PIN_MODELS[t].stamp(mod, getIIdx, sG, sI, vP, dt, true, sA);
        continue;
      }
      const nA = getIIdx(mod.sockA), nB = getIIdx(mod.sockB);
      if (nA === nB) continue;
      if (t === "jumper" || t === "switch" || t === "pushbutton" || t === "fuse") continue;
      else if (t === "resistor") sG(nA, nB, 1 / Math.max(0.01, mod.spec.value));
      else if (t === "pot" || t === "rheostat") sG(nA, nB, 1 / Math.max(1, mod.ratio * mod.spec.maxR));
      else if (t === "ldr") sG(nA, nB, 1 / Math.max(1, getLdrR(mod)));
      else if (t === "ntc") sG(nA, nB, 1 / Math.max(1, getNtcR(mod)));
      else if (t === "ptc") sG(nA, nB, 1 / Math.max(1, getPtcR(mod)));
      else if (t === "buzzer") sG(nA, nB, 1 / Math.max(10, mod.spec.rNom || 300));
      else if (t === "motor") sG(nA, nB, 1 / Math.max(1, mod.spec.rNom || 30));
      else if (t === "photodiode") {
        const vd = (nA >= 0 ? vP[nA] : 0) - (nB >= 0 ? vP[nB] : 0);
        const vf = mod.spec.vf || 0.6;
        const iPh = getPhotodiodeCurrent(mod);
        if (vd > vf) { sG(nA, nB, 100); sI(nA, nB, -100 * vf - iPh); }
        else { sG(nA, nB, 1e-10); sI(nA, nB, -iPh); }
      } else if (t === "lamp") sG(nA, nB, 1 / Math.max(1, mod.spec.rHot || 20));
      else if (t === "capacitor" || t === "capacitor_np") {
        const gC = mod.spec.value / Math.max(1e-5, dt);
        sG(nA, nB, gC);
        sI(nB, nA, gC * (mod.vCap || 0));
      } else if (t === "inductor") {
        const xL = (mod.spec.value || 10e-3) / Math.max(1e-5, dt);
        const gL = 1 / Math.max(1e-4, xL);
        sG(nA, nB, gL);
        sI(nA, nB, gL * xL * (mod.iL || 0));
      } else if (t === "diode" || t === "schottky" || t === "zener" || t === "led") {
        const vd = (nA >= 0 ? vP[nA] : 0) - (nB >= 0 ? vP[nB] : 0);
        const vf = mod.spec.vf || (t === "schottky" ? 0.3 : 0.7), vz = mod.spec.vz || 1e6;
        if (vd > vf) { sG(nA, nB, 100); sI(nA, nB, -100 * vf); }
        else if (t === "zener" && vd < -vz) { sG(nA, nB, 100); sI(nA, nB, 100 * vz); }
        else sG(nA, nB, 1e-10);
      }
    }

    if (useVoltagePsu) {
      const k = nIdeal;
      if (psuPos >= 0) { A[psuPos][k] += 1; A[k][psuPos] += 1; }
      if (psuNeg >= 0) { A[psuNeg][k] -= 1; A[k][psuNeg] -= 1; }
      z[k] = psuV;
    } else if (useCurrentPsu) {
      sI(psuNeg, psuPos, (psuV >= 0 ? 1 : -1) * limA);
    }

    if (addDmmSrc) {
      const k = nIdeal + (useVoltagePsu ? 1 : 0);
      if (dmmP >= 0) { A[dmmP][k] += 1; A[k][dmmP] += 1; }
      if (dmmN >= 0) { A[dmmN][k] -= 1; A[k][dmmN] -= 1; }
      if (isIdealDiode) { A[k][k] -= 1000; z[k] = 3.5; }
      else z[k] = isIdealOhm ? 1.0 : 0.0;
    }

    sol = solveGaussian(A, z, tot);
    if (!hasNonLinear) break;
    let md = 0;
    for (let i = 0; i < nIdeal; i++) {
      const d = Math.abs(sol[i] - vP[i]);
      if (d > md) md = d;
      vP[i] = vP[i] + 0.7 * (sol[i] - vP[i]);
    }
    if (md < 1e-4) break;
  }

  const vDiff = (dmmP >= 0 ? (sol[dmmP] || 0) : 0) - (dmmN >= 0 ? (sol[dmmN] || 0) : 0);
  if (dmmMode === "VDC") return vDiff.toFixed(2) + " V";
  if (dmmMode === "VAC") {
    const vRms = state.psu.wave === "dc" ? Math.abs(vDiff) : computeDmmTrueRms(Math.abs(vDiff));
    return vRms.toFixed(2) + " V~";
  }
  if (dmmMode === "mA") {
    const iIdeal = -(sol[nIdeal + (useVoltagePsu ? 1 : 0)] || 0) * 1000;
    return Math.abs(iIdeal) >= 1000 ? (iIdeal / 1000).toFixed(2) + " A" : iIdeal.toFixed(1) + " mA";
  }
  if (dmmMode === "OHM") {
    const iTest = -(sol[nIdeal] || 0);
    return Math.abs(iTest) < 1e-7 ? "OL (∞ Ω)" : formatResistance(Math.max(0, 1.0 / iTest));
  }
  if (dmmMode === "CONT") {
    const iTest = -(sol[nIdeal] || 0);
    if (Math.abs(iTest) < 1e-7) return "OL (∞ Ω)";
    const rVal = Math.max(0, 1.0 / iTest);
    return formatResistance(rVal) + (rVal < 30 ? " ♪" : "");
  }
  if (dmmMode === "DIODE") {
    return vDiff >= 3.25 ? "OL" : Math.max(0, vDiff).toFixed(2) + " V";
  }
  return "0.00 V";
}