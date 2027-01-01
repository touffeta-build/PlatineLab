"use strict";

/* ==========================================================================
   STE-Lab — Partage (Export/Import .json + Lien encodé après #)
   Validation stricte de tout contenu importé (types connus, douilles valides
   pour la face, emplacements libres) sans jamais injecter de HTML externe.
   ========================================================================== */

(function () {
  const SCHEMA_VERSION = 2;
  const HASH_PREFIX = "#ste=";
  const MAX_FILE_BYTES = 256 * 1024;
  const MAX_MODULES = 60;
  const MAX_CABLES = 80;
  const VALID_JACKS = new Set(["J:PSU+", "J:PSU-", "J:DMM+", "J:DMM-", "J:OSC_CH1", "J:OSC_CH2", "J:OSC_GND"]);
  const VALID_COLORS = new Set(["red", "blue", "black"]);
  const VALID_WAVES = new Set(["dc", "sine", "square", "triangle"]);
  const VALID_DMM = new Set(["VDC", "VAC", "mA", "OHM", "DIODE", "CONT", "CAP"]);
  const VALID_ROTS = new Set([0, 90, 180, 270]);
  const KNOWN_TYPES = new Set([
    "jumper", "switch", "spdt", "relay", "pushbutton", "fuse", "pot", "rheostat", "resistor",
    "lamp", "inductor", "ldr", "ntc", "ptc", "buzzer", "motor", "transformer",
    "capacitor_np", "capacitor",
    "diode", "schottky", "bridge", "npn", "pnp", "mosfet", "opamp", "ne555", "photodiode", "zener", "led"
  ]);

  function clamp(val, min, max, fallback) {
    return typeof val === "number" && Number.isFinite(val) ? Math.min(max, Math.max(min, val)) : fallback;
  }

  function buildAllowedSocketsAndBridges(face) {
    const sockets = new Set();
    const bridges = new Set();
    const bridgeKey = (a, b) => (a < b ? a + "|" + b : b + "|" + a);

    const layout = face === "squares"
      ? [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2], [2, 0], [2, 1], [2, 2]]
      : [[0, 1], [1, 0], [1, 1], [1, 2], [2, 1]];

    for (let b = 0; b < 24; b++) {
      for (let i = 0; i < layout.length; i++) {
        sockets.add(`S:${b}:${layout[i][0]}:${layout[i][1]}`);
      }
    }

    for (let br = 0; br < 4; br++) {
      for (let bc = 0; bc < 6; bc++) {
        const b1 = br * 6 + bc;
        if (bc < 5) {
          const b2 = br * 6 + (bc + 1);
          const rows = face === "squares" ? [0, 1, 2] : [1];
          for (let i = 0; i < rows.length; i++) {
            bridges.add(bridgeKey(`S:${b1}:${rows[i]}:2`, `S:${b2}:${rows[i]}:0`));
          }
        }
        if (br < 3) {
          const b2 = (br + 1) * 6 + bc;
          const cols = face === "squares" ? [0, 1, 2] : [1];
          for (let i = 0; i < cols.length; i++) {
            bridges.add(bridgeKey(`S:${b1}:2:${cols[i]}`, `S:${b2}:0:${cols[i]}`));
          }
        }
      }
    }

    return { sockets, bridges, bridgeKey };
  }

  /* Reconstruit une spécification propre et sans HTML à partir d'un type connu */
  function rebuildSafeSpec(rawSpec) {
    if (!rawSpec || typeof rawSpec !== "object") return null;
    const t = String(rawSpec.type || "");
    if (!KNOWN_TYPES.has(t)) return null;

    if (t === "jumper") {
      return { type: "jumper", label: "Cavalier blanc", sub: "Pont R ≈ 0 Ω", value: 0.01, power: null };
    }
    if (t === "switch") {
      return { type: "switch", label: "Interrupteur", sub: "À bascule", value: 0, closed: rawSpec.closed !== false };
    }
    if (t === "spdt") {
      return { type: "spdt", label: "Inverseur", sub: "COM / NO / NC", footprint: "l3", pinOrder: ["COM", "NO", "NC"], closed: !!rawSpec.closed };
    }
    if (t === "relay") {
      return { type: "relay", label: "Relais 6 V", sub: "C1, C2, COM, NO, NC", footprint: "relay5", pinOrder: ["C1", "C2", "COM", "NO", "NC"], rCoil: 120, vPull: 4.0, vDrop: 1.5, maxV: 12, closed: !!rawSpec.closed };
    }
    if (t === "pushbutton") {
      return { type: "pushbutton", label: "Poussoir", sub: "Contact NO", value: 0, closed: !!rawSpec.closed };
    }
    if (t === "fuse") {
      const iMax = clamp(rawSpec.iMax, 0.05, 5, 0.25);
      return { type: "fuse", label: "Fusible", sub: `${Math.round(iMax * 1000)} mA`, iMax, rOn: clamp(rawSpec.rOn, 0.01, 10, 0.2), blown: false };
    }
    if (t === "pot") {
      const maxR = rawSpec.maxR === 10000 ? 10000 : clamp(rawSpec.maxR, 100, 1000000, 1000);
      return { type: "pot", label: "Potentiomètre", sub: `${formatResistance(maxR)} réglable`, maxR, ratio: clamp(rawSpec.ratio, 0.01, 1, 0.5) };
    }
    if (t === "rheostat") {
      const maxR = clamp(rawSpec.maxR, 100, 1000000, 10000);
      return { type: "rheostat", label: "Rés. réglable", sub: `${formatResistance(maxR)} · 2 bornes`, maxR, ratio: clamp(rawSpec.ratio, 0.01, 1, 0.5) };
    }
    if (t === "resistor") {
      const val = Number(clamp(rawSpec.value, 1, 10000000, 1000).toFixed(2));
      const power = rawSpec.power === 0.5 ? 0.5 : (rawSpec.power === 2 ? 2 : (Number.isFinite(rawSpec.power) && rawSpec.power > 0 ? clamp(rawSpec.power, 0.1, 20, 2) : (val >= 22000 ? 0.5 : 2)));
      const pTxt = String(power).replace(".", ",") + " W";
      return { type: "resistor", label: formatResistance(val), sub: pTxt, value: val, power };
    }
    if (t === "lamp") {
      const hasCustomP = Number.isFinite(rawSpec.power) && rawSpec.power > 0;
      const vDefault = rawSpec.vNom === 12 ? 12 : 6;
      const pDefault = Math.abs(vDefault - 12) < 1e-6 ? 1.2 : 1.8;
      const vNom = clamp(rawSpec.vNom, 1.5, 24, vDefault);
      const power = hasCustomP ? clamp(rawSpec.power, 0.1, 10, pDefault) : pDefault;
      if (typeof buildLampDerived === "function") {
        const d = buildLampDerived(vNom, power, true);
        return { type: "lamp", label: d.label, sub: d.sub, vNom: d.vNom, iNom: d.iNom, rCold: d.rCold, rHot: d.rHot, power: d.power };
      }
      const rHot = Number(((vNom * vNom) / power).toFixed(3));
      const rCold = (Math.abs(vNom - 12) < 1e-6 && Math.abs(power - 1.2) < 1e-6) ? 20 : Number((rHot / 5).toFixed(3));
      const iNom = Number((power / vNom).toFixed(4));
      return {
        type: "lamp",
        label: `Lampe ${String(Number(vNom.toFixed(2))).replace(".", ",")} V`,
        sub: `${String(Number(iNom.toFixed(2))).replace(".", ",")} A · ${formatResistance(rHot)}`,
        vNom: Number(vNom.toFixed(2)),
        iNom,
        rCold,
        rHot,
        power: Number(power.toFixed(2))
      };
    }
    if (t === "inductor") {
      const is10 = Math.abs((rawSpec.value || 0) - 0.01) < 0.02;
      return is10
        ? { type: "inductor", label: "10 mH", sub: "Bobine · 1 Ω", value: 10e-3, rSeries: 1.0 }
        : { type: "inductor", label: "100 mH", sub: "Bobine · 5 Ω", value: 100e-3, rSeries: 5.0 };
    }
    if (t === "ldr") {
      return { type: "ldr", label: "LDR", sub: "Photorésistance", light: clamp(rawSpec.light, 0, 1, 0.5), rDark: 100000, rLight: 200 };
    }
    if (t === "ntc") {
      return { type: "ntc", label: "CTN 10 kΩ", sub: "B = 3950 K", r25: 10000, beta: 3950, temp: clamp(rawSpec.temp, -10, 100, 25) };
    }
    if (t === "ptc") {
      return { type: "ptc", label: "CTP 1 kΩ", sub: "Thermistance +", r25: 1000, temp: clamp(rawSpec.temp, -10, 100, 25) };
    }
    if (t === "buzzer") {
      return { type: "buzzer", label: "Buzzer 6 V", sub: "Sonore · 20 mA", vNom: 6, rNom: 300, maxV: 9 };
    }
    if (t === "motor") {
      return { type: "motor", label: "Moteur DC", sub: "6 V · 30 Ω", vNom: 6, rNom: 30, maxV: 12 };
    }
    if (t === "transformer") {
      return { type: "transformer", label: "Transfo 2:1", sub: "P1, P2, S1, S2 · AC", footprint: "quad4", pinOrder: ["P1", "P2", "S1", "S2"], ratio: 0.5, rPri: 20, rSec: 5, iMax: 0.5 };
    }
    if (t === "capacitor_np") {
      const is1u = Math.abs((rawSpec.value || 0) - 1e-6) < 2e-6;
      return is1u
        ? { type: "capacitor_np", label: "1 µF", sub: "Non polarisé", value: 1e-6, maxV: 63 }
        : { type: "capacitor_np", label: "10 µF", sub: "Non polarisé", value: 10e-6, maxV: 63 };
    }
    if (t === "capacitor") {
      return { type: "capacitor", label: "470 µF", sub: "16 V polarisé", value: 470e-6, maxV: 16 };
    }
    if (t === "diode") {
      return { type: "diode", label: "1N4007", sub: "Diode 0,7 V", vf: 0.7 };
    }
    if (t === "schottky") {
      return { type: "schottky", label: "Schottky", sub: "Diode 0,3 V", vf: 0.3 };
    }
    if (t === "bridge") {
      return { type: "bridge", label: "Pont diodes", sub: "AC1, AC2, +, −", footprint: "quad4", pinOrder: ["AC1", "AC2", "+", "−"], vf: 0.7 };
    }
    if (t === "npn") {
      return { type: "npn", label: "NPN", sub: "B, C, E · β ≈ 100", footprint: "l3", pinOrder: ["B", "C", "E"], vbe: 0.7, beta: 100, vceSat: 0.2, iCMax: 0.5 };
    }
    if (t === "pnp") {
      return { type: "pnp", label: "PNP", sub: "B, C, E · β ≈ 100", footprint: "l3", pinOrder: ["B", "C", "E"], vbe: 0.7, beta: 100, vceSat: 0.2, iCMax: 0.5 };
    }
    if (t === "mosfet") {
      return { type: "mosfet", label: "MOSFET N", sub: "G, D, S · Vth = 2 V", footprint: "l3", pinOrder: ["G", "D", "S"], vth: 2.0, rOn: 0.5, k: 0.08, iDMax: 1.0 };
    }
    if (t === "opamp") {
      return { type: "opamp", label: "AOP", sub: "IN+, IN−, OUT, V±", footprint: "relay5", pinOrder: ["IN+", "IN−", "V−", "OUT", "V+"], gain: 1000, rIn: 1e6, rOut: 50, vDrop: 0.5 };
    }
    if (t === "ne555") {
      return { type: "ne555", label: "NE555", sub: "DIP-8 · Temporisateur", footprint: "ic8", pinOrder: ["GND", "TRIG", "OUT", "RST", "CTRL", "THR", "DIS", "VCC"], rOut: 20, rDis: 15, vMin: 3.0, vMax: 16 };
    }
    if (t === "photodiode") {
      return { type: "photodiode", label: "Photodiode", sub: "0–2 mA inverse", vf: 0.6, iPhMax: 0.002, light: clamp(rawSpec.light, 0, 1, 0.5) };
    }
    if (t === "zener") {
      return { type: "zener", label: "ZPD 6.2", sub: "Zener 6,2 V", vz: 6.2, vf: 0.7 };
    }
    if (t === "led") {
      if (rawSpec.color === "green") return { type: "led", label: "DEL Verte", sub: "Vf ≈ 2,1 V", color: "green", vf: 2.1 };
      if (rawSpec.color === "yellow") return { type: "led", label: "DEL Jaune", sub: "Vf ≈ 2,1 V", color: "yellow", vf: 2.1 };
      if (rawSpec.color === "blue") return { type: "led", label: "DEL Bleue", sub: "Vf ≈ 3,0 V", color: "blue", vf: 3.0 };
      return { type: "led", label: "DEL Rouge", sub: "Vf ≈ 1,8 V", color: "red", vf: 1.8 };
    }
    return null;
  }

  function validateBoardForFace(face, rawModules, rawCables, idOffset) {
    if (!Array.isArray(rawModules) || !Array.isArray(rawCables)) {
      return { ok: false, error: `Les listes « modules » et « cables » (${face === "squares" ? "Face A" : "Face B"}) sont manquantes ou invalides.` };
    }
    if (rawModules.length > MAX_MODULES) {
      return { ok: false, error: `Trop de modules dans le fichier (maximum ${MAX_MODULES} par face).` };
    }
    if (rawCables.length > MAX_CABLES) {
      return { ok: false, error: `Trop de cordons dans le fichier (maximum ${MAX_CABLES} par face).` };
    }

    const { sockets, bridges, bridgeKey } = buildAllowedSocketsAndBridges(face);
    const occupied = new Set();
    const cleanMods = [];
    const prefix = face === "squares" ? "MA" : "MB";
    const cPrefix = face === "squares" ? "CA" : "CB";

    for (let i = 0; i < rawModules.length; i++) {
      const m = rawModules[i];
      if (!m || typeof m !== "object") {
        return { ok: false, error: `Module n°${i + 1} invalide.` };
      }
      if (!m.spec || typeof m.spec !== "object" || typeof m.spec.type !== "string") {
        return { ok: false, error: `Type manquant sur le module n°${i + 1}.` };
      }
      if (!KNOWN_TYPES.has(m.spec.type)) {
        const safeName = m.spec.type.replace(/[<>&"'`]/g, "").slice(0, 24);
        return { ok: false, error: `Type de composant inconnu : « ${safeName} ».` };
      }
      const spec = rebuildSafeSpec(m.spec);
      if (!spec) {
        return { ok: false, error: `Spécification invalide sur le module n°${i + 1}.` };
      }
      const rot = VALID_ROTS.has(m.rot) ? m.rot : 0;
      if (isMultiPinSpec(spec)) {
        if (!m.pins || typeof m.pins !== "object") {
          return { ok: false, error: `Bornes manquantes pour le module « ${spec.label} ».` };
        }
        const cleanPins = {};
        const usedBlocks = new Set();
        for (let p = 0; p < spec.pinOrder.length; p++) {
          const pName = spec.pinOrder[p];
          const sock = m.pins[pName];
          if (typeof sock !== "string" || !sockets.has(sock)) {
            return { ok: false, error: `Douille invalide (${pName}) pour « ${spec.label} ».` };
          }
          const blk = sock.split(":")[1];
          if (usedBlocks.has(blk)) {
            return { ok: false, error: `Deux bornes du module « ${spec.label} » partagent le même bloc.` };
          }
          usedBlocks.add(blk);
          cleanPins[pName] = sock;
        }
        const sockVals = Object.values(cleanPins);
        for (let s = 0; s < sockVals.length; s++) {
          if (occupied.has("SOCK:" + sockVals[s])) {
            return { ok: false, error: `Douille déjà occupée détectée sur « ${spec.label} ».` };
          }
        }
        for (let s = 0; s < sockVals.length; s++) occupied.add("SOCK:" + sockVals[s]);
        cleanMods.push({
          id: prefix + (idOffset + i + 1),
          spec,
          sockA: sockVals[0],
          sockB: sockVals[1],
          pins: cleanPins,
          anchorBr: Number.isFinite(m.anchorBr) ? m.anchorBr : 0,
          anchorBc: Number.isFinite(m.anchorBc) ? m.anchorBc : 0,
          rot,
          closed: m.closed !== undefined ? !!m.closed : !!spec.closed,
          ratio: spec.type === "transformer" ? clamp(m.ratio, 0.2, 2.0, 0.5) : clamp(m.ratio, 0.01, 1, 0.5),
          light: clamp(m.light, 0, 1, 0.5),
          temp: clamp(m.temp, -10, 100, 25),
          blown: false
        });
        continue;
      }

      if (typeof m.sockA !== "string" || typeof m.sockB !== "string" || !sockets.has(m.sockA) || !sockets.has(m.sockB)) {
        return { ok: false, error: `Douille invalide pour le module « ${spec.label} ».` };
      }
      const key = bridgeKey(m.sockA, m.sockB);
      if (!bridges.has(key)) {
        return { ok: false, error: `Emplacement impossible pour le module « ${spec.label} » sur cette face.` };
      }
      if (occupied.has(key) || occupied.has("SOCK:" + m.sockA) || occupied.has("SOCK:" + m.sockB)) {
        return { ok: false, error: `Emplacement déjà occupé détecté sur le module « ${spec.label} ».` };
      }
      occupied.add(key);
      occupied.add("SOCK:" + m.sockA);
      occupied.add("SOCK:" + m.sockB);

      cleanMods.push({
        id: prefix + (idOffset + i + 1),
        spec,
        sockA: m.sockA,
        sockB: m.sockB,
        rot,
        closed: m.closed !== undefined ? !!m.closed : (spec.closed !== undefined ? spec.closed : true),
        ratio: clamp(m.ratio, 0.01, 1, spec.ratio !== undefined ? spec.ratio : 0.5),
        light: clamp(m.light, 0, 1, spec.light !== undefined ? spec.light : 0.5),
        temp: clamp(m.temp, -10, 100, spec.temp !== undefined ? spec.temp : 25),
        blown: !!m.blown
      });
    }

    const cleanCables = [];
    for (let i = 0; i < rawCables.length; i++) {
      const c = rawCables[i];
      if (!c || typeof c !== "object" || typeof c.from !== "string" || typeof c.to !== "string") {
        return { ok: false, error: `Cordon n°${i + 1} invalide.` };
      }
      const fromOk = sockets.has(c.from) || VALID_JACKS.has(c.from);
      const toOk = sockets.has(c.to) || VALID_JACKS.has(c.to);
      if (!fromOk || !toOk || c.from === c.to) {
        return { ok: false, error: `Branchement invalide sur le cordon n°${i + 1}.` };
      }
      cleanCables.push({
        id: cPrefix + (idOffset + cleanMods.length + i + 1),
        from: c.from,
        to: c.to,
        color: VALID_COLORS.has(c.color) ? c.color : "red"
      });
    }

    return { ok: true, modules: cleanMods, cables: cleanCables };
  }

  function validatePayload(parsed) {
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false, error: "Format invalide : un objet JSON est attendu." };
    }
    if (parsed.version !== 1 && parsed.version !== SCHEMA_VERSION) {
      return { ok: false, error: `Version non prise en charge (attendues : 1 ou ${SCHEMA_VERSION}).` };
    }
    if (parsed.face !== "squares" && parsed.face !== "cross") {
      return { ok: false, error: "Face de platine invalide (doit être « squares » ou « cross »)." };
    }

    const activeRes = validateBoardForFace(parsed.face, parsed.modules, parsed.cables, 0);
    if (!activeRes.ok) return activeRes;

    const otherFace = parsed.face === "squares" ? "cross" : "squares";
    let otherBoard = { modules: [], cables: [] };
    if (parsed.boards && typeof parsed.boards === "object" && !Array.isArray(parsed.boards)) {
      if (parsed.boards[parsed.face]) {
        const ab = parsed.boards[parsed.face];
        if (!ab || typeof ab !== "object") {
          return { ok: false, error: `Données de la ${parsed.face === "squares" ? "Face A" : "Face B"} invalides.` };
        }
        const abRes = validateBoardForFace(parsed.face, ab.modules, ab.cables, 0);
        if (!abRes.ok) return abRes;
      }
      if (parsed.boards[otherFace]) {
        const ob = parsed.boards[otherFace];
        if (!ob || typeof ob !== "object") {
          return { ok: false, error: `Données de la ${otherFace === "squares" ? "Face A" : "Face B"} invalides.` };
        }
        const otherRes = validateBoardForFace(otherFace, ob.modules, ob.cables, activeRes.modules.length + activeRes.cables.length + 1);
        if (!otherRes.ok) return otherRes;
        otherBoard = { modules: otherRes.modules, cables: otherRes.cables };
      }
    }

    const boards = {
      squares: parsed.face === "squares" ? { modules: activeRes.modules, cables: activeRes.cables } : otherBoard,
      cross: parsed.face === "cross" ? { modules: activeRes.modules, cables: activeRes.cables } : otherBoard
    };

    const totalItems =
      boards.squares.modules.length + boards.squares.cables.length +
      boards.cross.modules.length + boards.cross.cables.length;

    const rawPsu = parsed.psu && typeof parsed.psu === "object" ? parsed.psu : {};
    const rawScope = parsed.scope && typeof parsed.scope === "object" ? parsed.scope : {};

    return {
      ok: true,
      data: {
        face: parsed.face,
        selectedModuleId: null,
        nextId: totalItems + 10,
        modules: activeRes.modules,
        cables: activeRes.cables,
        boards,
        psu: {
          on: rawPsu.on !== false,
          wave: VALID_WAVES.has(rawPsu.wave) ? rawPsu.wave : "dc",
          voltage: clamp(rawPsu.voltage, 0, 15, 9.0),
          freq: Math.round(clamp(rawPsu.freq, 1, 200, 25)),
          iLimit: clamp(rawPsu.iLimit, 0.01, 1.0, 1.0)
        },
        dmmMode: VALID_DMM.has(parsed.dmmMode) ? parsed.dmmMode : "VDC",
        scope: {
          run: rawScope.run !== false,
          timeMsDiv: Math.round(clamp(rawScope.timeMsDiv, 1, 50, 10)),
          gainVDiv: Math.round(clamp(rawScope.gainVDiv, 1, 10, 5))
        }
      }
    };
  }

  function serializeBoard(board, compactForUrl) {
    const src = board && typeof board === "object" ? board : { modules: [], cables: [] };
    const mods = (Array.isArray(src.modules) ? src.modules : []).map(m => {
      const sp = { ...m.spec };
      if (compactForUrl) {
        delete sp.label;
        delete sp.sub;
      }
      const out = {
        spec: sp,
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
        out.pins = { ...m.pins };
        if (Number.isFinite(m.anchorBr)) out.anchorBr = m.anchorBr;
        if (Number.isFinite(m.anchorBc)) out.anchorBc = m.anchorBc;
      }
      return out;
    });
    const cables = (Array.isArray(src.cables) ? src.cables : []).map(c => ({ from: c.from, to: c.to, color: c.color }));
    return { modules: mods, cables };
  }

  function buildExportObject(compactForUrl) {
    const snap = captureSnapshot();
    const activeSerialized = serializeBoard({ modules: snap.modules, cables: snap.cables }, compactForUrl);
    const otherFace = snap.face === "squares" ? "cross" : "squares";
    const otherRaw = snap.boards && snap.boards[otherFace] ? snap.boards[otherFace] : { modules: [], cables: [] };
    const otherHasItems = (otherRaw.modules && otherRaw.modules.length > 0) || (otherRaw.cables && otherRaw.cables.length > 0);

    const out = {
      app: "ste-lab",
      version: SCHEMA_VERSION,
      face: snap.face,
      modules: activeSerialized.modules,
      cables: activeSerialized.cables,
      psu: {
        on: snap.psu.on,
        wave: snap.psu.wave,
        voltage: snap.psu.voltage,
        freq: snap.psu.freq,
        iLimit: Number.isFinite(snap.psu.iLimit) ? snap.psu.iLimit : 1.0
      },
      dmmMode: snap.dmmMode,
      scope: {
        run: snap.scope.run,
        timeMsDiv: snap.scope.timeMsDiv,
        gainVDiv: snap.scope.gainVDiv
      }
    };

    if (!compactForUrl || otherHasItems) {
      out.boards = {
        squares: snap.face === "squares" ? activeSerialized : serializeBoard(otherRaw, compactForUrl),
        cross: snap.face === "cross" ? activeSerialized : serializeBoard(otherRaw, compactForUrl)
      };
    }
    return out;
  }

  /* Encodage Base64URL UTF-8 sûr (supporte µ, Ω, accents) */
  function encodeUtf8Base64Url(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function decodeUtf8Base64Url(b64u) {
    let b64 = b64u.replace(/-/g, "+").replace(/_/g, "/");
    while (b64.length % 4) b64 += "=";
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function setShareFeedback(text, isErr) {
    const el = document.getElementById("saveFeedback");
    if (!el) return;
    el.textContent = text || "";
    el.className = "save-feedback" + (isErr ? " is-err" : (text ? " is-ok" : ""));
    el.hidden = !text;
  }

  function exportJsonFile() {
    const obj = buildExportObject(false);
    const json = JSON.stringify(obj, null, 2);
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "ste-lab-montage.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setShareFeedback("Fichier « ste-lab-montage.json » exporté.", false);
  }

  function handleImportFile(file) {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      setShareFeedback("Fichier trop volumineux (maximum 256 Ko).", true);
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => setShareFeedback("Impossible de lire le fichier sélectionné.", true);
    reader.onload = () => {
      let parsed;
      try {
        parsed = JSON.parse(String(reader.result || ""));
      } catch (_err) {
        setShareFeedback("Fichier invalide : le contenu n’est pas du JSON valide.", true);
        return;
      }
      const res = validatePayload(parsed);
      if (!res.ok) {
        setShareFeedback(`Import refusé : ${res.error}`, true);
        return;
      }
      applySnapshot(res.data);
      commitHistory("importer montage");
      if (window.STEStorage) window.STEStorage.closeModal();
      if (window.__STE_IS_MOBILE) setMobileTab("board");
      showToast(`Montage importé (${res.data.modules.length} mod., ${res.data.cables.length} cord.).`);
    };
    reader.readAsText(file, "utf-8");
  }

  function copyTextFallback(text) {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "readonly");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch (_err) {
      return false;
    }
  }

  function generateShareLink() {
    let encoded;
    try {
      encoded = encodeUtf8Base64Url(JSON.stringify(buildExportObject(true)));
    } catch (_err) {
      setShareFeedback("Impossible d’encoder le montage en lien.", true);
      return;
    }
    const base = window.location.href.split("#")[0];
    const url = base + HASH_PREFIX + encoded;

    try {
      window.history.replaceState(null, "", HASH_PREFIX + encoded);
    } catch (_err) {
      window.location.hash = HASH_PREFIX + encoded;
    }

    const box = document.getElementById("shareLinkBox");
    const input = document.getElementById("shareLinkInput");
    if (box && input) {
      box.hidden = false;
      input.value = url;
      input.focus();
      input.select();
    }

    const finishMsg = (copied) => {
      setShareFeedback(
        copied
          ? "Lien copié dans le presse-papiers ! Ouvrez-le sur un autre navigateur."
          : "Lien prêt ci-dessous : copiez-le manuellement.",
        false
      );
    };

    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      navigator.clipboard.writeText(url).then(() => finishMsg(true)).catch(() => finishMsg(copyTextFallback(url)));
    } else {
      finishMsg(copyTextFallback(url));
    }
  }

  function tryLoadFromHash() {
    const hash = window.location.hash || "";
    if (!hash.startsWith(HASH_PREFIX)) return { found: false, ok: false };
    const payload = hash.slice(HASH_PREFIX.length).trim();
    if (!payload) return { found: true, ok: false, error: "Lien de partage vide." };
    if (payload.length > 60000) return { found: true, ok: false, error: "Lien de partage trop long." };

    let parsed;
    try {
      parsed = JSON.parse(decodeUtf8Base64Url(payload));
    } catch (_err) {
      return { found: true, ok: false, error: "Lien de partage corrompu ou illisible." };
    }
    const res = validatePayload(parsed);
    if (!res.ok) return { found: true, ok: false, error: res.error };

    applySnapshot(res.data);
    return { found: true, ok: true, data: res.data };
  }

  function bindEvents() {
    const exportBtn = document.getElementById("exportJsonBtn");
    const importBtn = document.getElementById("importJsonBtn");
    const fileInput = document.getElementById("importJsonInput");
    const linkBtn = document.getElementById("copyShareLinkBtn");

    if (exportBtn) exportBtn.addEventListener("click", exportJsonFile);
    if (importBtn && fileInput) {
      importBtn.addEventListener("click", () => {
        fileInput.value = "";
        fileInput.click();
      });
      fileInput.addEventListener("change", () => {
        if (fileInput.files && fileInput.files[0]) handleImportFile(fileInput.files[0]);
      });
    }
    if (linkBtn) linkBtn.addEventListener("click", generateShareLink);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindEvents);
  } else {
    bindEvents();
  }

  window.STEShare = {
    validatePayload,
    exportJsonFile,
    generateShareLink,
    tryLoadFromHash
  };
})();
