"use strict";

const MODULE_GROUPS = [
  {
    title: "Liaisons & Commandes",
    items: [
      { type: "jumper", label: "Cavalier blanc", sub: "Pont R ≈ 0 Ω", value: 0.01, power: null, beginner: true },
      { type: "switch", label: "Interrupteur", sub: "À bascule", value: 0, closed: true, beginner: true },
      { type: "spdt", label: "Inverseur", sub: "COM / NO / NC", footprint: "l3", pinOrder: ["COM", "NO", "NC"], closed: false },
      { type: "relay", label: "Relais 6 V", sub: "C1, C2, COM, NO, NC", footprint: "relay5", pinOrder: ["C1", "C2", "COM", "NO", "NC"], rCoil: 120, vPull: 4.0, vDrop: 1.5, maxV: 12, closed: false },
      { type: "pushbutton", label: "Poussoir", sub: "Contact NO", value: 0, closed: false, beginner: true },
      { type: "fuse", label: "Fusible", sub: "250 mA", iMax: 0.25, rOn: 0.2, blown: false },
      { type: "pot", label: "Potentiomètre", sub: "1 kΩ réglable", maxR: 1000, ratio: 0.5, beginner: true },
      { type: "pot", label: "Potentiomètre", sub: "10 kΩ réglable", maxR: 10000, ratio: 0.5 }
    ]
  },
  {
    title: "Résistances 2 W",
    items: [
      { type: "resistor", label: "100 Ω", sub: "2 W", value: 100, power: 2, beginner: true },
      { type: "resistor", label: "330 Ω", sub: "2 W", value: 330, power: 2, beginner: true },
      { type: "resistor", label: "470 Ω", sub: "2 W", value: 470, power: 2, beginner: true },
      { type: "resistor", label: "1 kΩ", sub: "2 W", value: 1000, power: 2, beginner: true },
      { type: "resistor", label: "1,5 kΩ", sub: "2 W", value: 1500, power: 2 },
      { type: "resistor", label: "3,3 kΩ", sub: "2 W", value: 3300, power: 2 },
      { type: "resistor", label: "4,7 kΩ", sub: "2 W", value: 4700, power: 2, beginner: true }
    ]
  },
  {
    title: "Résistances 0,5 W",
    items: [
      { type: "resistor", label: "22 kΩ", sub: "0,5 W", value: 22000, power: 0.5 },
      { type: "resistor", label: "39 kΩ", sub: "0,5 W", value: 39000, power: 0.5 },
      { type: "resistor", label: "47 kΩ", sub: "0,5 W", value: 47000, power: 0.5 },
      { type: "resistor", label: "100 kΩ", sub: "0,5 W", value: 100000, power: 0.5 },
      { type: "resistor", label: "1 MΩ", sub: "0,5 W", value: 1000000, power: 0.5 }
    ],
    hasCustomResistor: true
  },
  {
    title: "Lampes, Bobines & Capteurs",
    items: [
      { type: "lamp", label: "Lampe 6 V", sub: "0,3 A · 20 Ω", vNom: 6, iNom: 0.3, rCold: 4, rHot: 20, power: 1.8, beginner: true },
      { type: "lamp", label: "Lampe 12 V", sub: "0,1 A · 120 Ω", vNom: 12, iNom: 0.1, rCold: 20, rHot: 120, power: 1.2, beginner: true },
      { type: "inductor", label: "10 mH", sub: "Bobine · 1 Ω", value: 10e-3, rSeries: 1.0 },
      { type: "inductor", label: "100 mH", sub: "Bobine · 5 Ω", value: 100e-3, rSeries: 5.0 },
      { type: "ldr", label: "LDR", sub: "Photorésistance", light: 0.5, rDark: 100000, rLight: 200, beginner: true },
      { type: "rheostat", label: "Rés. réglable", sub: "10 kΩ · 2 bornes", maxR: 10000, ratio: 0.5 },
      { type: "ntc", label: "CTN 10 kΩ", sub: "B = 3950 K", r25: 10000, beta: 3950, temp: 25 },
      { type: "ptc", label: "CTP 1 kΩ", sub: "Thermistance +", r25: 1000, temp: 25 },
      { type: "buzzer", label: "Buzzer 6 V", sub: "Sonore · 20 mA", vNom: 6, rNom: 300, maxV: 9, beginner: true },
      { type: "motor", label: "Moteur DC", sub: "6 V · 30 Ω", vNom: 6, rNom: 30, maxV: 12, beginner: true },
      { type: "transformer", label: "Transfo 2:1", sub: "P1, P2, S1, S2 · AC", footprint: "quad4", pinOrder: ["P1", "P2", "S1", "S2"], ratio: 0.5, rPri: 20, rSec: 5, iMax: 0.5 }
    ]
  },
  {
    title: "Condensateurs & Semi-conducteurs",
    items: [
      { type: "capacitor_np", label: "1 µF", sub: "Non polarisé", value: 1e-6, maxV: 63 },
      { type: "capacitor_np", label: "10 µF", sub: "Non polarisé", value: 10e-6, maxV: 63, beginner: true },
      { type: "capacitor", label: "470 µF", sub: "16 V polarisé", value: 470e-6, maxV: 16, beginner: true },
      { type: "zener", label: "ZPD 6.2", sub: "Zener 6,2 V", vz: 6.2, vf: 0.7 },
      { type: "diode", label: "1N4007", sub: "Diode 0,7 V", vf: 0.7, beginner: true },
      { type: "schottky", label: "Schottky", sub: "Diode 0,3 V", vf: 0.3 },
      { type: "bridge", label: "Pont diodes", sub: "AC1, AC2, +, −", footprint: "quad4", pinOrder: ["AC1", "AC2", "+", "−"], vf: 0.7 },
      { type: "npn", label: "NPN", sub: "B, C, E · β ≈ 100", footprint: "l3", pinOrder: ["B", "C", "E"], vbe: 0.7, beta: 100, vceSat: 0.2, iCMax: 0.5 },
      { type: "pnp", label: "PNP", sub: "B, C, E · β ≈ 100", footprint: "l3", pinOrder: ["B", "C", "E"], vbe: 0.7, beta: 100, vceSat: 0.2, iCMax: 0.5 },
      { type: "mosfet", label: "MOSFET N", sub: "G, D, S · Vth = 2 V", footprint: "l3", pinOrder: ["G", "D", "S"], vth: 2.0, rOn: 0.5, k: 0.08, iDMax: 1.0 },
      { type: "opamp", label: "AOP", sub: "IN+, IN−, OUT, V±", footprint: "relay5", pinOrder: ["IN+", "IN−", "V−", "OUT", "V+"], gain: 1000, rIn: 1e6, rOut: 50, vDrop: 0.5 },
      { type: "ne555", label: "NE555", sub: "DIP-8 · Temporisateur", footprint: "ic8", pinOrder: ["GND", "TRIG", "OUT", "RST", "CTRL", "THR", "DIS", "VCC"], rOut: 20, rDis: 15, vMin: 3.0, vMax: 16 },
      { type: "photodiode", label: "Photodiode", sub: "0–2 mA inverse", vf: 0.6, iPhMax: 0.002, light: 0.5 },
      { type: "led", label: "DEL Rouge", sub: "Vf ≈ 1,8 V", color: "red", vf: 1.8, beginner: true },
      { type: "led", label: "DEL Verte", sub: "Vf ≈ 2,1 V", color: "green", vf: 2.1, beginner: true },
      { type: "led", label: "DEL Jaune", sub: "Vf ≈ 2,1 V", color: "yellow", vf: 2.1 },
      { type: "led", label: "DEL Bleue", sub: "Vf ≈ 3,0 V", color: "blue", vf: 3.0, beginner: true }
    ]
  }
];

function formatDecimalFr(num, maxDecimals = 2) {
  if (!Number.isFinite(num)) return "0";
  const rounded = Number(num.toFixed(maxDecimals));
  return String(rounded).replace(".", ",");
}

function parseFrNumber(raw) {
  if (typeof raw !== "string" && typeof raw !== "number") return NaN;
  const cleaned = String(raw).trim().replace(/\s+/g, "").replace(",", ".");
  if (!cleaned || !/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(cleaned)) return NaN;
  const val = Number(cleaned);
  return Number.isFinite(val) ? val : NaN;
}

function formatResistance(r) {
  if (!Number.isFinite(r)) return "—";
  if (r >= 1e6) return formatDecimalFr(r / 1e6, 2) + " MΩ";
  if (r >= 1e3) return formatDecimalFr(r / 1e3, 2) + " kΩ";
  if (r < 100 && Math.abs(r - Math.round(r)) > 0.005) return formatDecimalFr(r, 2) + " Ω";
  return Math.round(r) + " Ω";
}

function buildLampDerived(vNom, power, keepPresetRCold = true) {
  const v = Number(vNom.toFixed(2));
  const p = Number(power.toFixed(2));
  const iNom = Number((p / v).toFixed(4));
  const rHot = Number(((v * v) / p).toFixed(3));
  const isPreset12 = keepPresetRCold && Math.abs(v - 12) < 1e-6 && Math.abs(p - 1.2) < 1e-6;
  const rCold = isPreset12 ? 20 : Number((rHot / 5).toFixed(3));
  return {
    vNom: v,
    power: p,
    iNom,
    rHot,
    rCold,
    label: `Lampe ${formatDecimalFr(v, 2)} V`,
    sub: `${formatDecimalFr(iNom, 2)} A · ${formatResistance(rHot)}`
  };
}

function getSymbolSvg(spec, small = false) {
  const w = small ? 34 : 46;
  const h = small ? 16 : 24;
  const stroke = "#1B1B1F";
  const pa = `width="${w}" height="${h}" viewBox="0 0 46 24" preserveAspectRatio="xMidYMid meet" fill="none" stroke-linecap="round" stroke-linejoin="round"`;

  if (spec.type === "jumper") {
    return `<svg ${pa}><circle cx="11" cy="12" r="2.2" fill="${stroke}"/><line x1="2" y1="12" x2="44" y2="12" stroke="${stroke}" stroke-width="2.6"/><circle cx="35" cy="12" r="2.2" fill="${stroke}"/></svg>`;
  }

  if (spec.type === "resistor") {
    return `<svg ${pa}><line x1="2" y1="12" x2="11" y2="12" stroke="${stroke}" stroke-width="2.2"/><rect x="11" y="6.5" width="24" height="11" fill="#FFFEFB" stroke="${stroke}" stroke-width="2.2"/><line x1="35" y1="12" x2="44" y2="12" stroke="${stroke}" stroke-width="2.2"/></svg>`;
  }

  if (spec.type === "pot") {
    return `<svg ${pa}><line x1="2" y1="13" x2="11" y2="13" stroke="${stroke}" stroke-width="2.2"/><rect x="11" y="7.5" width="24" height="11" fill="#FFFEFB" stroke="${stroke}" stroke-width="2.2"/><line x1="35" y1="13" x2="44" y2="13" stroke="${stroke}" stroke-width="2.2"/><line x1="15" y1="21.5" x2="30" y2="3.5" stroke="${stroke}" stroke-width="2"/><polyline points="25,4.2 30.2,3.2 29.2,8.4" stroke="${stroke}" stroke-width="2" fill="none"/></svg>`;
  }

  if (spec.type === "switch") {
    const isClosed = spec.closed !== false;
    if (isClosed) {
      /* Interrupteur fermé IEC 60617 : lame continue posée fermement sur le contact droit */
      return `<svg ${pa}><line x1="2" y1="14" x2="13" y2="14" stroke="${stroke}" stroke-width="2.2"/><circle cx="14" cy="14" r="2.1" fill="${stroke}"/><line x1="14" y1="14" x2="32" y2="14" stroke="${stroke}" stroke-width="2.5"/><circle cx="32" cy="14" r="2.1" fill="${stroke}"/><line x1="33" y1="14" x2="44" y2="14" stroke="${stroke}" stroke-width="2.2"/></svg>`;
    }
    /* Interrupteur ouvert IEC 60617 : lame levée à ~32° */
    return `<svg ${pa}><line x1="2" y1="15" x2="13" y2="15" stroke="${stroke}" stroke-width="2.2"/><circle cx="14" cy="15" r="2.1" fill="#FFFEFB" stroke="${stroke}" stroke-width="1.8"/><line x1="15.5" y1="14" x2="30" y2="5.5" stroke="${stroke}" stroke-width="2.4"/><circle cx="32" cy="15" r="2.1" fill="#FFFEFB" stroke="${stroke}" stroke-width="1.8"/><line x1="33.5" y1="15" x2="44" y2="15" stroke="${stroke}" stroke-width="2.2"/></svg>`;
  }

  if (spec.type === "spdt") {
    /* Inverseur SPDT IEC 60617 : COM relié à NO (closed=true) ou NC (closed=false) */
    const toNo = !!spec.closed;
    const tipY = toNo ? 6.5 : 17.5;
    return `<svg ${pa}>` +
      `<line x1="2" y1="12" x2="12" y2="12" stroke="${stroke}" stroke-width="2.2"/>` +
      `<circle cx="13" cy="12" r="2.1" fill="${stroke}"/>` +
      `<line x1="14.5" y1="12" x2="31" y2="${tipY}" stroke="${toNo ? "#2563EB" : "#0E7490"}" stroke-width="2.4"/>` +
      `<circle cx="32" cy="6.5" r="2.1" fill="${toNo ? "#2563EB" : "#FFFEFB"}" stroke="${stroke}" stroke-width="1.8"/>` +
      `<line x1="34" y1="6.5" x2="44" y2="6.5" stroke="${stroke}" stroke-width="2"/>` +
      `<circle cx="32" cy="17.5" r="2.1" fill="${toNo ? "#FFFEFB" : "#0E7490"}" stroke="${stroke}" stroke-width="1.8"/>` +
      `<line x1="34" y1="17.5" x2="44" y2="17.5" stroke="${stroke}" stroke-width="2"/>` +
      `</svg>`;
  }

  if (spec.type === "relay") {
    /* Relais électromagnétique IEC 60617 : bobine à gauche + liaison mécanique + inverseur SPDT */
    const on = !!(spec.closed || (spec.glow || 0) > 0.08);
    const coilFill = spec.overloaded ? "#FDE2E4" : (on ? "#DBEAFE" : "#FFFEFB");
    const linkCol = on ? "#2563EB" : "#6B7280";
    const bladeCol = on ? "#2563EB" : "#0E7490";
    const tipY = on ? 6.5 : 17.5;
    return `<svg ${pa}>` +
      `<line x1="9.5" y1="1.8" x2="9.5" y2="6" stroke="${stroke}" stroke-width="1.9"/>` +
      `<rect x="5" y="6" width="9" height="12" fill="${coilFill}" stroke="${stroke}" stroke-width="1.9"/>` +
      `<line x1="9.5" y1="18" x2="9.5" y2="22.2" stroke="${stroke}" stroke-width="1.9"/>` +
      `<line x1="14" y1="12" x2="26.5" y2="12" stroke="${linkCol}" stroke-width="1.5" stroke-dasharray="2.4 2"/>` +
      `<circle cx="24" cy="12" r="1.9" fill="${stroke}"/>` +
      `<line x1="25.2" y1="12" x2="36.2" y2="${tipY}" stroke="${bladeCol}" stroke-width="2.1"/>` +
      `<circle cx="37.2" cy="6.5" r="1.9" fill="${on ? "#2563EB" : "#FFFEFB"}" stroke="${stroke}" stroke-width="1.6"/>` +
      `<line x1="39.1" y1="6.5" x2="44" y2="6.5" stroke="${stroke}" stroke-width="1.8"/>` +
      `<circle cx="37.2" cy="17.5" r="1.9" fill="${on ? "#FFFEFB" : "#0E7490"}" stroke="${stroke}" stroke-width="1.6"/>` +
      `<line x1="39.1" y1="17.5" x2="44" y2="17.5" stroke="${stroke}" stroke-width="1.8"/>` +
      `</svg>`;
  }

  if (spec.type === "pushbutton") {
    const yBar = spec.closed ? 14.2 : 8.5;
    return `<svg ${pa}><line x1="2" y1="15.5" x2="13" y2="15.5" stroke="${stroke}" stroke-width="2.2"/><circle cx="14" cy="15.5" r="2" fill="${spec.closed ? stroke : "#FFFEFB"}" stroke="${stroke}" stroke-width="1.8"/><circle cx="32" cy="15.5" r="2" fill="${spec.closed ? stroke : "#FFFEFB"}" stroke="${stroke}" stroke-width="1.8"/><line x1="33" y1="15.5" x2="44" y2="15.5" stroke="${stroke}" stroke-width="2.2"/><line x1="11.5" y1="${yBar}" x2="34.5" y2="${yBar}" stroke="${stroke}" stroke-width="2.4"/><line x1="23" y1="${yBar}" x2="23" y2="2.5" stroke="${stroke}" stroke-width="1.9"/><line x1="18" y1="2.5" x2="28" y2="2.5" stroke="${stroke}" stroke-width="2.2"/></svg>`;
  }

  if (spec.type === "fuse") {
    const wire = spec.blown
      ? `<line x1="11" y1="12" x2="19" y2="12" stroke="#E5484D" stroke-width="2"/><line x1="27" y1="12" x2="35" y2="12" stroke="#E5484D" stroke-width="2"/><line x1="20" y1="8.5" x2="26" y2="15.5" stroke="#E5484D" stroke-width="1.8"/>`
      : `<line x1="11" y1="12" x2="35" y2="12" stroke="${stroke}" stroke-width="2"/>`;
    return `<svg ${pa}><line x1="2" y1="12" x2="11" y2="12" stroke="${stroke}" stroke-width="2.2"/><rect x="11" y="6.5" width="24" height="11" fill="${spec.blown ? "#FDE2E4" : "#FFFEFB"}" stroke="${spec.blown ? "#E5484D" : stroke}" stroke-width="2.2"/>${wire}<line x1="35" y1="12" x2="44" y2="12" stroke="${stroke}" stroke-width="2.2"/></svg>`;
  }

  if (spec.type === "lamp") {
    const lit = (spec.glow || 0) > 0.08;
    const fill = lit ? "#FACC15" : "#FFFEFB";
    const rays = lit
      ? `<line x1="23" y1="0.8" x2="23" y2="2.6" stroke="#B45309" stroke-width="1.6"/><line x1="12" y1="4.5" x2="13.8" y2="6" stroke="#B45309" stroke-width="1.6"/><line x1="34" y1="4.5" x2="32.2" y2="6" stroke="#B45309" stroke-width="1.6"/>`
      : "";
    return `<svg ${pa}>${rays}<line x1="2" y1="12" x2="13.5" y2="12" stroke="${stroke}" stroke-width="2.2"/><circle cx="23" cy="12" r="9" fill="${fill}" stroke="${stroke}" stroke-width="2.2"/><line x1="16.8" y1="5.8" x2="29.2" y2="18.2" stroke="${stroke}" stroke-width="2"/><line x1="29.2" y1="5.8" x2="16.8" y2="18.2" stroke="${stroke}" stroke-width="2"/><line x1="32.5" y1="12" x2="44" y2="12" stroke="${stroke}" stroke-width="2.2"/></svg>`;
  }

  if (spec.type === "inductor") {
    return `<svg ${pa}><line x1="2" y1="15.5" x2="9" y2="15.5" stroke="${stroke}" stroke-width="2.2"/><path d="M9,15.5 A3.5,5.5 0 0,1 16,15.5 A3.5,5.5 0 0,1 23,15.5 A3.5,5.5 0 0,1 30,15.5 A3.5,5.5 0 0,1 37,15.5" fill="none" stroke="${stroke}" stroke-width="2.2"/><line x1="37" y1="15.5" x2="44" y2="15.5" stroke="${stroke}" stroke-width="2.2"/></svg>`;
  }

  if (spec.type === "ldr") {
    return `<svg ${pa}><line x1="2" y1="14" x2="11" y2="14" stroke="${stroke}" stroke-width="2.2"/><rect x="11" y="9" width="24" height="10" fill="#FFFEFB" stroke="${stroke}" stroke-width="2.2"/><line x1="35" y1="14" x2="44" y2="14" stroke="${stroke}" stroke-width="2.2"/><line x1="16" y1="1.5" x2="21.5" y2="6.5" stroke="#B45309" stroke-width="1.8"/><polygon points="22.2,7 18.2,6.2 20.8,3.6" fill="#B45309"/><line x1="23" y1="1.5" x2="28.5" y2="6.5" stroke="#B45309" stroke-width="1.8"/><polygon points="29.2,7 25.2,6.2 27.8,3.6" fill="#B45309"/></svg>`;
  }

  if (spec.type === "capacitor_np") {
    return `<svg ${pa}><line x1="2" y1="12" x2="19.5" y2="12" stroke="${stroke}" stroke-width="2.2"/><line x1="19.5" y1="3.5" x2="19.5" y2="20.5" stroke="${stroke}" stroke-width="2.6"/><line x1="26.5" y1="3.5" x2="26.5" y2="20.5" stroke="${stroke}" stroke-width="2.6"/><line x1="26.5" y1="12" x2="44" y2="12" stroke="${stroke}" stroke-width="2.2"/></svg>`;
  }

  if (spec.type === "capacitor") {
    return `<svg ${pa}><line x1="2" y1="12" x2="18.5" y2="12" stroke="${stroke}" stroke-width="2.2"/><line x1="18.5" y1="3.5" x2="18.5" y2="20.5" stroke="${stroke}" stroke-width="2.4"/><rect x="24" y="3.5" width="4" height="17" fill="${stroke}"/><line x1="28" y1="12" x2="44" y2="12" stroke="${stroke}" stroke-width="2.2"/><text x="6.5" y="8" font-size="9" font-weight="bold" fill="#E5484D" font-family="sans-serif">+</text></svg>`;
  }

  if (spec.type === "diode") {
    return `<svg ${pa}><line x1="2" y1="12" x2="44" y2="12" stroke="${stroke}" stroke-width="2.2"/><polygon points="15.5,5 15.5,19 29.5,12" fill="#FFFEFB" stroke="${stroke}" stroke-width="2.2"/><line x1="29.5" y1="5" x2="29.5" y2="19" stroke="${stroke}" stroke-width="2.6"/></svg>`;
  }

  if (spec.type === "zener") {
    return `<svg ${pa}><line x1="2" y1="12" x2="44" y2="12" stroke="${stroke}" stroke-width="2.2"/><polygon points="15.5,5 15.5,19 29.5,12" fill="#FFFEFB" stroke="${stroke}" stroke-width="2.2"/><polyline points="25.5,5 29.5,5 29.5,19 33.5,19" fill="none" stroke="${stroke}" stroke-width="2.4"/></svg>`;
  }

  if (spec.type === "rheostat") {
    /* Résistance réglable IEC 60617 : rectangle + flèche oblique traversante */
    return `<svg ${pa}><line x1="2" y1="12" x2="11" y2="12" stroke="${stroke}" stroke-width="2.2"/><rect x="11" y="6.5" width="24" height="11" fill="#FFFEFB" stroke="${stroke}" stroke-width="2.2"/><line x1="35" y1="12" x2="44" y2="12" stroke="${stroke}" stroke-width="2.2"/><line x1="14" y1="21" x2="31" y2="3.5" stroke="${stroke}" stroke-width="2"/><polyline points="26,3.8 31.3,3.2 30.6,8.4" stroke="${stroke}" stroke-width="2" fill="none"/></svg>`;
  }

  if (spec.type === "ntc" || spec.type === "ptc") {
    /* Thermistance IEC 60617 : rectangle + barre coudée (pied horizontal bas-gauche) */
    const tagCol = spec.type === "ntc" ? "#2563EB" : "#E5484D";
    const tagTxt = spec.type === "ntc" ? "−t°" : "+t°";
    return `<svg ${pa}><line x1="2" y1="12" x2="11" y2="12" stroke="${stroke}" stroke-width="2.2"/><rect x="11" y="6.5" width="24" height="11" fill="#FFFEFB" stroke="${stroke}" stroke-width="2.2"/><line x1="35" y1="12" x2="44" y2="12" stroke="${stroke}" stroke-width="2.2"/><polyline points="11,20.5 16,20.5 31,3.5" stroke="${stroke}" stroke-width="2" fill="none"/><text x="33" y="6.2" font-size="6.4" font-weight="bold" fill="${tagCol}" font-family="sans-serif">${tagTxt}</text></svg>`;
  }

  if (spec.type === "buzzer") {
    /* Buzzer IEC 60617 : dôme acoustique + ondes si actif */
    const active = (spec.glow || 0) > 0.1;
    const fill = active ? "#FEF08A" : "#FFFEFB";
    const waves = active
      ? `<path d="M29,7 A6,6 0 0,1 29,17" stroke="#B45309" stroke-width="1.6" fill="none"/><path d="M32.5,4.5 A10,10 0 0,1 32.5,19.5" stroke="#B45309" stroke-width="1.4" fill="none"/>`
      : "";
    return `<svg ${pa}><line x1="2" y1="12" x2="13" y2="12" stroke="${stroke}" stroke-width="2.2"/><path d="M13,5 L20,5 A7,7 0 0,1 20,19 L13,19 Z" fill="${fill}" stroke="${stroke}" stroke-width="2.2"/><line x1="27" y1="12" x2="44" y2="12" stroke="${stroke}" stroke-width="2.2"/>${waves}</svg>`;
  }

  if (spec.type === "schottky") {
    /* Diode Schottky IEC 60617 : cathode à crochets orthogonaux en S */
    return `<svg ${pa}><line x1="2" y1="12" x2="44" y2="12" stroke="${stroke}" stroke-width="2.2"/><polygon points="15.5,5 15.5,19 29.5,12" fill="#FFFEFB" stroke="${stroke}" stroke-width="2.2"/><polyline points="32.5,8 32.5,5 29.5,5 29.5,19 26.5,19 26.5,16" fill="none" stroke="${stroke}" stroke-width="2.4"/></svg>`;
  }

  if (spec.type === "bridge") {
    /* Pont redresseur Graetz IEC 60617 : losange + diode centrale + repères ~ / + / − */
    const lit = (spec.glow || 0) > 0.08;
    const fill = spec.overloaded ? "#FDE2E4" : (lit ? "#DBEAFE" : "#FFFEFB");
    return `<svg ${pa}>` +
      `<line x1="2" y1="12" x2="12" y2="12" stroke="${stroke}" stroke-width="2"/>` +
      `<line x1="34" y1="12" x2="44" y2="12" stroke="${stroke}" stroke-width="2"/>` +
      `<polygon points="23,2.2 34,12 23,21.8 12,12" fill="${fill}" stroke="${stroke}" stroke-width="2"/>` +
      `<polygon points="18.6,8.4 18.6,15.6 26.2,12" fill="${stroke}"/>` +
      `<line x1="26.2" y1="8.1" x2="26.2" y2="15.9" stroke="${stroke}" stroke-width="2.1"/>` +
      `<text x="6.5" y="9" text-anchor="middle" font-size="7" font-weight="bold" fill="#0E7490" font-family="sans-serif">~</text>` +
      `<text x="38.5" y="9" text-anchor="middle" font-size="7" font-weight="bold" fill="#E5484D" font-family="sans-serif">+</text>` +
      `</svg>`;
  }

  if (spec.type === "npn" || spec.type === "pnp") {
    /* Transistor bipolaire IEC 60617 : NPN (flèche émetteur sortante) / PNP (flèche entrante) */
    const lit = (spec.glow || 0) > 0.08;
    const fill = spec.overloaded ? "#FDE2E4" : (lit ? "#DBEAFE" : "#FFFEFB");
    const arrow = spec.type === "npn"
      ? `<polygon points="27.2,18.2 22.8,17.6 25.0,14.2" fill="${stroke}"/>`
      : `<polygon points="19.8,14.2 24.4,14.8 22.1,18.2" fill="${stroke}"/>`;
    return `<svg ${pa}>` +
      `<circle cx="24" cy="12" r="9.6" fill="${fill}" stroke="${stroke}" stroke-width="1.9"/>` +
      `<line x1="3" y1="12" x2="19.5" y2="12" stroke="${stroke}" stroke-width="2.1"/>` +
      `<line x1="19.5" y1="6.4" x2="19.5" y2="17.6" stroke="${stroke}" stroke-width="2.5"/>` +
      `<line x1="19.5" y1="9.6" x2="27.8" y2="5.4" stroke="${stroke}" stroke-width="2"/>` +
      `<line x1="27.8" y1="5.4" x2="43" y2="5.4" stroke="${stroke}" stroke-width="2"/>` +
      `<line x1="19.5" y1="14.4" x2="27.8" y2="18.6" stroke="${stroke}" stroke-width="2"/>` +
      `<line x1="27.8" y1="18.6" x2="43" y2="18.6" stroke="${stroke}" stroke-width="2"/>` +
      arrow +
      `</svg>`;
  }

  if (spec.type === "mosfet") {
    /* MOSFET canal N à enrichissement IEC 60617 : grille isolée + canal segmenté */
    const lit = (spec.glow || 0) > 0.08;
    const fill = spec.overloaded ? "#FDE2E4" : (lit ? "#DBEAFE" : "#FFFEFB");
    return `<svg ${pa}>` +
      `<circle cx="24" cy="12" r="9.6" fill="${fill}" stroke="${stroke}" stroke-width="1.9"/>` +
      `<line x1="3" y1="15.5" x2="17.2" y2="15.5" stroke="${stroke}" stroke-width="2"/>` +
      `<line x1="17.2" y1="6.5" x2="17.2" y2="17.5" stroke="${stroke}" stroke-width="2.1"/>` +
      `<line x1="20.4" y1="5.8" x2="20.4" y2="9.2" stroke="${stroke}" stroke-width="2.3"/>` +
      `<line x1="20.4" y1="10.4" x2="20.4" y2="13.6" stroke="${stroke}" stroke-width="2.3"/>` +
      `<line x1="20.4" y1="14.8" x2="20.4" y2="18.2" stroke="${stroke}" stroke-width="2.3"/>` +
      `<line x1="20.4" y1="7.2" x2="28" y2="7.2" stroke="${stroke}" stroke-width="1.9"/>` +
      `<line x1="28" y1="7.2" x2="28" y2="4.5" stroke="${stroke}" stroke-width="1.9"/>` +
      `<line x1="28" y1="4.5" x2="43" y2="4.5" stroke="${stroke}" stroke-width="1.9"/>` +
      `<line x1="20.4" y1="16.8" x2="28" y2="16.8" stroke="${stroke}" stroke-width="1.9"/>` +
      `<line x1="28" y1="16.8" x2="28" y2="19.5" stroke="${stroke}" stroke-width="1.9"/>` +
      `<line x1="28" y1="19.5" x2="43" y2="19.5" stroke="${stroke}" stroke-width="1.9"/>` +
      `<line x1="20.8" y1="12" x2="28" y2="12" stroke="${stroke}" stroke-width="1.7"/>` +
      `<line x1="28" y1="12" x2="28" y2="16.8" stroke="${stroke}" stroke-width="1.7"/>` +
      `<polygon points="20.4,12 24.4,10 24.4,14" fill="${stroke}"/>` +
      `</svg>`;
  }

  if (spec.type === "transformer") {
    /* Transformateur IEC 60617 : deux enroulements couplés par noyau magnétique double trait */
    const lit = (spec.glow || 0) > 0.08;
    const wCol = lit ? "#2563EB" : stroke;
    return `<svg ${pa}>` +
      `<line x1="3" y1="5" x2="14" y2="5" stroke="${stroke}" stroke-width="2"/>` +
      `<line x1="3" y1="19" x2="14" y2="19" stroke="${stroke}" stroke-width="2"/>` +
      `<path d="M14,5 A3.5,2.3 0 0,1 14,9.6 A3.5,2.3 0 0,1 14,14.3 A3.5,2.3 0 0,1 14,19" fill="none" stroke="${wCol}" stroke-width="2"/>` +
      `<line x1="21.5" y1="3.5" x2="21.5" y2="20.5" stroke="${stroke}" stroke-width="1.9"/>` +
      `<line x1="24.5" y1="3.5" x2="24.5" y2="20.5" stroke="${stroke}" stroke-width="1.9"/>` +
      `<path d="M32,5 A3.5,2.3 0 0,0 32,9.6 A3.5,2.3 0 0,0 32,14.3 A3.5,2.3 0 0,0 32,19" fill="none" stroke="${wCol}" stroke-width="2"/>` +
      `<line x1="32" y1="5" x2="43" y2="5" stroke="${stroke}" stroke-width="2"/>` +
      `<line x1="32" y1="19" x2="43" y2="19" stroke="${stroke}" stroke-width="2"/>` +
      `</svg>`;
  }

  if (spec.type === "opamp") {
    /* Amplificateur opérationnel IEC 60617 : triangle + entrées +/− + sortie */
    const lit = (spec.glow || 0) > 0.08;
    const fill = spec.overloaded ? "#FDE2E4" : (lit ? "#DBEAFE" : "#FFFEFB");
    return `<svg ${pa}>` +
      `<line x1="2" y1="7.5" x2="12" y2="7.5" stroke="${stroke}" stroke-width="2"/>` +
      `<line x1="2" y1="16.5" x2="12" y2="16.5" stroke="${stroke}" stroke-width="2"/>` +
      `<polygon points="12,2.5 12,21.5 34,12" fill="${fill}" stroke="${stroke}" stroke-width="2.1"/>` +
      `<line x1="34" y1="12" x2="44" y2="12" stroke="${stroke}" stroke-width="2"/>` +
      `<text x="16.5" y="10.1" text-anchor="middle" font-size="8.5" font-weight="bold" fill="#15803D" font-family="sans-serif">+</text>` +
      `<text x="16.5" y="18.1" text-anchor="middle" font-size="9" font-weight="bold" fill="#E5484D" font-family="sans-serif">−</text>` +
      `</svg>`;
  }

  if (spec.type === "ne555") {
    /* Circuit intégré DIP-8 NE555 avec encoche repère */
    const lit = (spec.glow || 0) > 0.08;
    const fill = spec.overloaded ? "#FDE2E4" : (lit ? "#DBEAFE" : "#FFFEFB");
    return `<svg ${pa}>` +
      `<line x1="12" y1="2.2" x2="12" y2="6" stroke="${stroke}" stroke-width="1.8"/>` +
      `<line x1="19.3" y1="2.2" x2="19.3" y2="6" stroke="${stroke}" stroke-width="1.8"/>` +
      `<line x1="26.7" y1="2.2" x2="26.7" y2="6" stroke="${stroke}" stroke-width="1.8"/>` +
      `<line x1="34" y1="2.2" x2="34" y2="6" stroke="${stroke}" stroke-width="1.8"/>` +
      `<line x1="12" y1="18" x2="12" y2="21.8" stroke="${stroke}" stroke-width="1.8"/>` +
      `<line x1="19.3" y1="18" x2="19.3" y2="21.8" stroke="${stroke}" stroke-width="1.8"/>` +
      `<line x1="26.7" y1="18" x2="26.7" y2="21.8" stroke="${stroke}" stroke-width="1.8"/>` +
      `<line x1="34" y1="18" x2="34" y2="21.8" stroke="${stroke}" stroke-width="1.8"/>` +
      `<rect x="7.5" y="6" width="31" height="12" rx="1.6" fill="${fill}" stroke="${stroke}" stroke-width="2"/>` +
      `<path d="M7.5,9.5 A2.5,2.5 0 0,1 7.5,14.5" fill="none" stroke="${stroke}" stroke-width="1.6"/>` +
      `<text x="23" y="14.7" text-anchor="middle" font-size="8.2" font-weight="bold" fill="${stroke}" font-family="sans-serif">555</text>` +
      `</svg>`;
  }

  if (spec.type === "photodiode") {
    /* Photodiode IEC 60617 : diode + deux flèches lumineuses entrantes */
    const lit = (spec.glow || 0) > 0.08;
    const fill = lit ? "#FEF3C7" : "#FFFEFB";
    return `<svg ${pa}><line x1="2" y1="14" x2="44" y2="14" stroke="${stroke}" stroke-width="2.2"/><polygon points="15,7 15,21 28.5,14" fill="${fill}" stroke="${stroke}" stroke-width="2"/><line x1="28.5" y1="7" x2="28.5" y2="21" stroke="${stroke}" stroke-width="2.5"/><line x1="15" y1="1.2" x2="20" y2="6" stroke="#B45309" stroke-width="1.7"/><polygon points="20.6,6.6 16.8,5.8 19.3,3.3" fill="#B45309"/><line x1="22" y1="1.2" x2="27" y2="6" stroke="#B45309" stroke-width="1.7"/><polygon points="27.6,6.6 23.8,5.8 26.3,3.3" fill="#B45309"/></svg>`;
  }

  if (spec.type === "motor") {
    /* Moteur DC IEC 60617 : cercle avec M, barre courant continu et rotor animable */
    const active = (spec.glow || 0) > 0.08;
    const fill = spec.overloaded ? "#FDE2E4" : (active ? "#DBEAFE" : "#FFFEFB");
    const rotorStroke = active ? "#2563EB" : "#9CA3AF";
    return `<svg ${pa}><g class="motor-rotor"><circle cx="23" cy="12" r="10.8" stroke="${rotorStroke}" stroke-width="1.4" stroke-dasharray="4 3.6" fill="none"/><circle cx="33.8" cy="12" r="1.7" fill="${rotorStroke}"/></g><line x1="2" y1="12" x2="14" y2="12" stroke="${stroke}" stroke-width="2.2"/><circle cx="23" cy="12" r="8.8" fill="${fill}" stroke="${stroke}" stroke-width="2.1"/><text x="23" y="13.7" text-anchor="middle" font-size="9.5" font-weight="bold" fill="${stroke}" font-family="sans-serif">M</text><line x1="18.2" y1="16.8" x2="27.8" y2="16.8" stroke="${stroke}" stroke-width="1.5"/><line x1="32" y1="12" x2="44" y2="12" stroke="${stroke}" stroke-width="2.2"/></svg>`;
  }

  if (spec.type === "led") {
    const col = spec.color === "green" ? "#15803D"
      : (spec.color === "yellow" ? "#CA8A04"
      : (spec.color === "blue" ? "#2563EB" : "#E5484D"));
    const fill = (spec.glow || 0) > 0.08 ? (spec.color === "yellow" ? "#FACC15" : col) : "#FFFEFB";
    return `<svg ${pa}><line x1="2" y1="13.5" x2="44" y2="13.5" stroke="${stroke}" stroke-width="2.2"/><polygon points="14.5,6.5 14.5,20.5 27.5,13.5" fill="${fill}" stroke="${stroke}" stroke-width="2"/><line x1="27.5" y1="6.5" x2="27.5" y2="20.5" stroke="${stroke}" stroke-width="2.5"/><line x1="23" y1="6" x2="27.5" y2="1.8" stroke="${col}" stroke-width="1.8"/><polygon points="28,1.2 24.4,1.8 27,4.4" fill="${col}"/><line x1="28.5" y1="7.5" x2="33" y2="3.2" stroke="${col}" stroke-width="1.8"/><polygon points="33.5,2.6 29.9,3.2 32.5,5.8" fill="${col}"/></svg>`;
  }

  return "";
}

/* ==========================================================================
   Socle multi-bornes (Cahier 3/5 — Lot C)
   Les modules 2 bornes conservent sockA/sockB ; les modules 3+ bornes
   utilisent `pins: { [nomBorne]: "S:bloc:r:c" }` + `footprint`.
   Toutes les douilles utilisées (0,1 / 1,0 / 1,2 / 2,1) existent sur les
   deux faces (Face A : 24 carrés et Face B : 24 croix).
   ========================================================================== */
function isMultiPinSpec(spec) {
  return !!(spec && spec.footprint && spec.footprint !== "dip2");
}

function getModPins(mod) {
  if (!mod) return {};
  if (mod.pins && typeof mod.pins === "object") return mod.pins;
  const out = {};
  if (mod.sockA) out.A = mod.sockA;
  if (mod.sockB) out.B = mod.sockB;
  return out;
}

function getModPinSockets(mod) {
  const pins = getModPins(mod);
  return Object.values(pins).filter(Boolean);
}

function getModPinList(mod) {
  if (!mod) return [];
  const pins = getModPins(mod);
  const order = (mod.spec && Array.isArray(mod.spec.pinOrder)) ? mod.spec.pinOrder : Object.keys(pins);
  return order.filter(k => typeof pins[k] === "string").map(name => ({ name, sock: pins[name] }));
}

function getFootprintPinCoords(footprint, anchorBr, anchorBc, rot) {
  const r = ((rot || 0) % 360 + 360) % 360;
  const tl = anchorBr * 6 + anchorBc;
  const tr = anchorBr * 6 + anchorBc + 1;
  const bl = (anchorBr + 1) * 6 + anchorBc;
  const br = (anchorBr + 1) * 6 + anchorBc + 1;

  if (footprint === "l3") {
    if (anchorBr < 0 || anchorBr > 2 || anchorBc < 0 || anchorBc > 4) return null;
    if (r === 90) return [`S:${tr}:2:1`, `S:${br}:0:1`, `S:${tl}:1:2`];
    if (r === 180) return [`S:${br}:1:0`, `S:${bl}:1:2`, `S:${tr}:2:1`];
    if (r === 270) return [`S:${bl}:0:1`, `S:${tl}:2:1`, `S:${br}:1:0`];
    return [`S:${tl}:1:2`, `S:${tr}:1:0`, `S:${bl}:0:1`];
  }

  if (footprint === "quad4") {
    if (anchorBr < 0 || anchorBr > 2 || anchorBc < 0 || anchorBc > 4) return null;
    if (r === 90) return [`S:${tr}:2:1`, `S:${br}:0:1`, `S:${bl}:1:2`, `S:${tl}:1:2`];
    if (r === 180) return [`S:${br}:1:0`, `S:${bl}:1:2`, `S:${tl}:2:1`, `S:${tr}:2:1`];
    if (r === 270) return [`S:${bl}:0:1`, `S:${tl}:2:1`, `S:${tr}:1:0`, `S:${br}:1:0`];
    return [`S:${tl}:1:2`, `S:${tr}:1:0`, `S:${br}:0:1`, `S:${bl}:0:1`];
  }

  if (footprint === "relay5") {
    /* Empreinte 5 bornes (C1, C2, COM, NO, NC) sur 5 blocs distincts, compatible Face A et Face B */
    if (r === 0 || r === 180) {
      if (anchorBr < 0 || anchorBr > 2 || anchorBc < 0 || anchorBc > 3) return null;
      const tl = anchorBr * 6 + anchorBc;
      const tm = tl + 1;
      const tr = tl + 2;
      const bl = (anchorBr + 1) * 6 + anchorBc;
      const bm = bl + 1;
      const br = bl + 2;
      if (r === 180) return [`S:${br}:1:0`, `S:${tr}:1:0`, `S:${tm}:2:1`, `S:${bl}:1:2`, `S:${tl}:1:2`];
      return [`S:${tl}:1:2`, `S:${bl}:1:2`, `S:${bm}:0:1`, `S:${tr}:1:0`, `S:${br}:1:0`];
    }
    if (anchorBr < 0 || anchorBr > 1 || anchorBc < 0 || anchorBc > 4) return null;
    const p00 = anchorBr * 6 + anchorBc;
    const p01 = p00 + 1;
    const p10 = (anchorBr + 1) * 6 + anchorBc;
    const p11 = p10 + 1;
    const p20 = (anchorBr + 2) * 6 + anchorBc;
    const p21 = p20 + 1;
    if (r === 90) return [`S:${p01}:2:1`, `S:${p00}:2:1`, `S:${p10}:1:2`, `S:${p21}:0:1`, `S:${p20}:0:1`];
    return [`S:${p20}:0:1`, `S:${p21}:0:1`, `S:${p11}:1:0`, `S:${p00}:2:1`, `S:${p01}:2:1`];
  }

  if (footprint === "ic8") {
    /* Boîtier DIP-8 sur 8 blocs distincts (2×4 ou 4×2), compatible Face A et Face B */
    if (r === 0 || r === 180) {
      if (anchorBr < 0 || anchorBr > 2 || anchorBc < 0 || anchorBc > 2) return null;
      const t0 = anchorBr * 6 + anchorBc;
      const b0 = (anchorBr + 1) * 6 + anchorBc;
      const bot = [`S:${b0}:0:1`, `S:${b0 + 1}:0:1`, `S:${b0 + 2}:0:1`, `S:${b0 + 3}:0:1`];
      const top = [`S:${t0 + 3}:2:1`, `S:${t0 + 2}:2:1`, `S:${t0 + 1}:2:1`, `S:${t0}:2:1`];
      if (r === 180) {
        return [`S:${t0 + 3}:2:1`, `S:${t0 + 2}:2:1`, `S:${t0 + 1}:2:1`, `S:${t0}:2:1`, `S:${b0}:0:1`, `S:${b0 + 1}:0:1`, `S:${b0 + 2}:0:1`, `S:${b0 + 3}:0:1`];
      }
      return bot.concat(top);
    }
    if (anchorBr !== 0 || anchorBc < 0 || anchorBc > 4) return null;
    const l = [0, 1, 2, 3].map(dr => `S:${dr * 6 + anchorBc}:1:2`);
    const ri = [3, 2, 1, 0].map(dr => `S:${dr * 6 + anchorBc + 1}:1:0`);
    if (r === 90) return l.concat(ri);
    return ri.reverse().concat(l.reverse());
  }

  return null;
}

function buildFootprintPinsObject(spec, anchorBr, anchorBc, rot) {
  if (!isMultiPinSpec(spec) || !Array.isArray(spec.pinOrder)) return null;
  const socks = getFootprintPinCoords(spec.footprint, anchorBr, anchorBc, rot);
  if (!socks || socks.length !== spec.pinOrder.length) return null;
  const pins = {};
  for (let i = 0; i < spec.pinOrder.length; i++) pins[spec.pinOrder[i]] = socks[i];
  return pins;
}

function buildFootprintSlots(spec, rot = 0) {
  if (!isMultiPinSpec(spec)) return [];
  const slots = [];
  const r = ((rot || 0) % 360 + 360) % 360;
  let maxBr = 2;
  let maxBc = 4;
  if (spec.footprint === "relay5") {
    maxBr = (r === 90 || r === 270) ? 1 : 2;
    maxBc = (r === 90 || r === 270) ? 4 : 3;
  } else if (spec.footprint === "ic8") {
    maxBr = (r === 90 || r === 270) ? 0 : 2;
    maxBc = (r === 90 || r === 270) ? 4 : 2;
  }
  for (let br = 0; br <= maxBr; br++) {
    for (let bc = 0; bc <= maxBc; bc++) {
      const pins = buildFootprintPinsObject(spec, br, bc, r);
      if (!pins) continue;
      const socks = Object.values(pins);
      slots.push({
        footprint: spec.footprint,
        anchorBr: br,
        anchorBc: bc,
        rot: r,
        pins,
        sockA: socks[0],
        sockB: socks[1]
      });
    }
  }
  return slots;
}