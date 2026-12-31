"use strict";

/* ==========================================================================
   STE-Lab — Tableau de mesures & courbe U(I) (Cahier 2/5 — #4)
   Enregistre (U, I, valeur réglée), trace la courbe U(I) en SVG, permet de
   supprimer une ligne ou de tout effacer, et exporte en CSV français
   (UTF-8 avec BOM, séparateur ';', virgule décimale).
   ========================================================================== */

(function () {
  const STORAGE_KEY = "ste-lab:measures:v1";
  const MAX_ROWS = 200;
  const SVG_NS = "http://www.w3.org/2000/svg";

  let _open = false;
  let _collapsed = false;
  let _confirmClear = false;
  let _rows = [];
  let _nextId = 1;

  function loadRows() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return;
      _rows = parsed
        .filter(r => r && Number.isFinite(Number(r.u)) && Number.isFinite(Number(r.iMa)))
        .slice(0, MAX_ROWS)
        .map((r, idx) => ({
          id: idx + 1,
          u: Number(r.u),
          iMa: Number(r.iMa),
          setVal: String(r.setVal || "").slice(0, 80),
          source: String(r.source || "Alim").slice(0, 20)
        }));
      _nextId = _rows.length + 1;
    } catch (_) {
      _rows = [];
    }
  }

  function saveRows() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(_rows));
    } catch (_) {
      /* stockage plein ou désactivé */
    }
  }

  function fmtDec(val, digits) {
    return Number(val || 0).toFixed(digits).replace(".", ",");
  }

  function parseDmmVoltage() {
    const mode = state.dmm && state.dmm.mode;
    if (mode !== "VDC" && mode !== "VAC") return null;
    const raw = String(state.dmm.reading || "").trim();
    const m = raw.match(/^-?\d+(?:[.,]\d+)?/);
    if (!m) return null;
    const v = parseFloat(m[0].replace(",", "."));
    return Number.isFinite(v) ? Math.abs(v) : null;
  }

  function isDmmConnected() {
    return state.cables.some(c => c.from === "J:DMM+" || c.to === "J:DMM+")
      && state.cables.some(c => c.from === "J:DMM-" || c.to === "J:DMM-");
  }

  function buildAutoSettingLabel(selMod) {
    const psuPart = state.psu.wave === "dc"
      ? `Alim ${fmtDec(state.psu.voltage, 1)} V DC`
      : `GBF ${fmtDec(state.psu.voltage, 1)} V · ${state.psu.freq} Hz`;
    if (selMod) {
      if (selMod.spec.type === "pot") {
        return `Pot ${Math.round((selMod.ratio || 0) * (selMod.spec.maxR || 1000))} Ω · ${psuPart}`;
      }
      if (selMod.spec.type === "ldr") {
        return `LDR ${Math.round((selMod.light || 0) * 100)} % · ${psuPart}`;
      }
      if (selMod.spec.label) {
        return `${selMod.spec.label} · ${psuPart}`;
      }
    }
    return psuPart;
  }

  function recordCurrent() {
    if (_rows.length >= MAX_ROWS) {
      if (typeof showToast === "function") showToast("Limite de 200 mesures atteinte.");
      return null;
    }

    const selMod = state.selectedModuleId
      ? state.modules.find(m => m.id === state.selectedModuleId)
      : null;

    let u = 0;
    let iMa = 0;
    let source = "Alim";

    if (selMod) {
      u = Math.abs(selMod.lastV || 0);
      iMa = Math.abs((selMod.lastI || 0) * 1000);
      source = selMod.spec.label || "Module";
    } else if (isDmmConnected() && parseDmmVoltage() !== null) {
      u = parseDmmVoltage();
      iMa = Math.abs((state.psu.current || 0) * 1000);
      source = state.dmm.mode === "VAC" ? "DMM V~" : "DMM V DC";
    } else {
      u = Math.abs(state.psu.on ? state.psu.voltage : 0);
      iMa = Math.abs((state.psu.current || 0) * 1000);
      source = "Alim";
    }

    const customInput = document.getElementById("measureSetInput");
    const customVal = customInput ? customInput.value.trim() : "";
    const setVal = (customVal || buildAutoSettingLabel(selMod)).slice(0, 80);

    const row = {
      id: _nextId++,
      u: Number(u.toFixed(3)),
      iMa: Number(iMa.toFixed(3)),
      setVal,
      source
    };
    _rows.push(row);
    _confirmClear = false;
    saveRows();

    if (!_open) _open = true;
    _collapsed = false;
    render();

    if (typeof showToast === "function") {
      showToast(`Mesure notée : U = ${fmtDec(row.u, 2)} V · I = ${fmtDec(row.iMa, 2)} mA`);
    }
    return row;
  }

  function deleteRow(id) {
    _rows = _rows.filter(r => r.id !== id);
    _confirmClear = false;
    saveRows();
    render();
  }

  function clearAll() {
    _rows = [];
    _confirmClear = false;
    saveRows();
    render();
  }

  function computeRegressionSlope(rows) {
    if (rows.length < 2) return null;
    let sumX = 0, sumY = 0;
    for (let k = 0; k < rows.length; k++) {
      sumX += rows[k].iMa / 1000;
      sumY += rows[k].u;
    }
    const meanX = sumX / rows.length;
    const meanY = sumY / rows.length;
    let num = 0, den = 0;
    for (let k = 0; k < rows.length; k++) {
      const dx = rows[k].iMa / 1000 - meanX;
      num += dx * (rows[k].u - meanY);
      den += dx * dx;
    }
    if (den < 1e-12) return null;
    const slope = num / den;
    return Number.isFinite(slope) && slope >= 0 ? slope : null;
  }

  function svgEl(tag, attrs) {
    const node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      for (const k in attrs) node.setAttribute(k, attrs[k]);
    }
    return node;
  }

  function buildChartSvgElement(rows, width, height) {
    const W = width || 440;
    const H = height || 210;
    const padL = 52;
    const padR = 18;
    const padT = 18;
    const padB = 36;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const svg = svgEl("svg", {
      viewBox: `0 0 ${W} ${H}`,
      width: W,
      height: H,
      class: "measures-chart-svg",
      role: "img",
      "aria-label": "Courbe caractéristique U en fonction de I"
    });

    svg.appendChild(svgEl("rect", {
      x: 0, y: 0, width: W, height: H, rx: 8,
      fill: "#FFFEFB", stroke: "#D8D3C8", "stroke-width": 1.2
    }));

    if (!rows.length) {
      const txt = svgEl("text", {
        x: W / 2, y: H / 2, "text-anchor": "middle",
        fill: "#5F6068", "font-size": "13", "font-family": "sans-serif"
      });
      txt.textContent = "Notez au moins une mesure pour tracer U(I).";
      svg.appendChild(txt);
      return svg;
    }

    let maxI = 0, maxU = 0;
    for (let k = 0; k < rows.length; k++) {
      if (rows[k].iMa > maxI) maxI = rows[k].iMa;
      if (rows[k].u > maxU) maxU = rows[k].u;
    }
    maxI = maxI > 0 ? maxI * 1.15 : 10;
    maxU = maxU > 0 ? maxU * 1.15 : 5;

    const xOf = (iMa) => padL + (iMa / maxI) * plotW;
    const yOf = (u) => padT + plotH - (u / maxU) * plotH;

    // Grille pointillée
    const ticks = 4;
    for (let t = 0; t <= ticks; t++) {
      const gx = padL + (t / ticks) * plotW;
      const gy = padT + (t / ticks) * plotH;
      if (t > 0) {
        svg.appendChild(svgEl("line", {
          x1: gx.toFixed(1), y1: padT, x2: gx.toFixed(1), y2: padT + plotH,
          stroke: "#E2DDD2", "stroke-width": 1, "stroke-dasharray": "4 4"
        }));
        svg.appendChild(svgEl("line", {
          x1: padL, y1: gy.toFixed(1), x2: padL + plotW, y2: gy.toFixed(1),
          stroke: "#E2DDD2", "stroke-width": 1, "stroke-dasharray": "4 4"
        }));
      }

      const tx = svgEl("text", {
        x: gx.toFixed(1), y: H - 18, "text-anchor": "middle",
        fill: "#5F6068", "font-size": "10", "font-family": "monospace"
      });
      tx.textContent = fmtDec((t / ticks) * maxI, maxI >= 20 ? 0 : 1);
      svg.appendChild(tx);

      const ty = svgEl("text", {
        x: padL - 7, y: (padT + plotH - (t / ticks) * plotH + 3.5).toFixed(1),
        "text-anchor": "end", fill: "#5F6068", "font-size": "10", "font-family": "monospace"
      });
      ty.textContent = fmtDec((t / ticks) * maxU, maxU >= 10 ? 1 : 2);
      svg.appendChild(ty);
    }

    // Axes
    svg.appendChild(svgEl("line", {
      x1: padL, y1: padT, x2: padL, y2: padT + plotH,
      stroke: "#1B1B1F", "stroke-width": 2, "stroke-linecap": "round"
    }));
    svg.appendChild(svgEl("line", {
      x1: padL, y1: padT + plotH, x2: padL + plotW, y2: padT + plotH,
      stroke: "#1B1B1F", "stroke-width": 2, "stroke-linecap": "round"
    }));

    // Étiquettes des axes
    const xLbl = svgEl("text", {
      x: padL + plotW / 2, y: H - 4, "text-anchor": "middle",
      fill: "#1B1B1F", "font-size": "11", "font-weight": "700", "font-family": "sans-serif"
    });
    xLbl.textContent = "I (mA)";
    svg.appendChild(xLbl);

    const yLbl = svgEl("text", {
      x: 13, y: padT + plotH / 2, "text-anchor": "middle",
      transform: `rotate(-90 13 ${padT + plotH / 2})`,
      fill: "#1B1B1F", "font-size": "11", "font-weight": "700", "font-family": "sans-serif"
    });
    yLbl.textContent = "U (V)";
    svg.appendChild(yLbl);

    // Points triés par I croissant pour une courbe lisible
    const sorted = rows.slice().sort((a, b) => a.iMa - b.iMa || a.u - b.u);
    if (sorted.length >= 2) {
      const pts = sorted.map(r => `${xOf(r.iMa).toFixed(1)},${yOf(r.u).toFixed(1)}`).join(" ");
      svg.appendChild(svgEl("polyline", {
        points: pts, fill: "none", stroke: "#2563EB",
        "stroke-width": 2.4, "stroke-linecap": "round", "stroke-linejoin": "round"
      }));
    }

    for (let k = 0; k < sorted.length; k++) {
      const r = sorted[k];
      const cx = xOf(r.iMa).toFixed(1);
      const cy = yOf(r.u).toFixed(1);
      const dot = svgEl("circle", {
        cx, cy, r: 4.5, fill: "#FFFEFB", stroke: "#1B1B1F", "stroke-width": 2
      });
      const tip = svgEl("title");
      tip.textContent = `U = ${fmtDec(r.u, 2)} V ; I = ${fmtDec(r.iMa, 2)} mA (${r.setVal})`;
      dot.appendChild(tip);
      svg.appendChild(dot);
    }

    const slope = computeRegressionSlope(sorted);
    if (slope !== null && slope > 0.1) {
      const rTxt = slope >= 1000
        ? fmtDec(slope / 1000, 2) + " kΩ"
        : fmtDec(slope, 0) + " Ω";
      const badge = svgEl("text", {
        x: padL + plotW - 4, y: padT + 14, "text-anchor": "end",
        fill: "#0E7490", "font-size": "11", "font-weight": "700", "font-family": "monospace"
      });
      badge.textContent = `Pente ΔU/ΔI ≈ ${rTxt}`;
      svg.appendChild(badge);
    }

    return svg;
  }

  function csvEscape(val) {
    let s = String(val ?? "");
    // Neutralise une éventuelle formule tableur
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    if (/[;"\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function exportCsv() {
    if (!_rows.length) {
      if (typeof showToast === "function") showToast("Aucune mesure à exporter.");
      return;
    }
    const header = "Numéro;U (V);I (mA);Valeur réglée;Source";
    const lines = _rows.map((r, idx) => [
      idx + 1,
      fmtDec(r.u, 2),
      fmtDec(r.iMa, 2),
      csvEscape(r.setVal),
      csvEscape(r.source)
    ].join(";"));

    const csv = "\uFEFF" + header + "\r\n" + lines.join("\r\n") + "\r\n";
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "ste-lab-mesures.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 500);

    if (typeof showToast === "function") showToast("Fichier CSV exporté (séparateur ;).");
  }

  function render() {
    const card = document.getElementById("measuresCard");
    if (!card) return;
    card.hidden = !_open;

    const topBtn = document.getElementById("measuresBtn");
    if (topBtn) {
      topBtn.classList.toggle("active", _open);
      topBtn.textContent = _rows.length ? `Mesures (${_rows.length})` : "Mesures";
    }
    if (!_open) return;

    const body = document.getElementById("measuresBody");
    const toggleBtn = document.getElementById("measuresToggleBtn");
    const countBadge = document.getElementById("measuresCountBadge");
    const exportBtn = document.getElementById("measuresExportCsvBtn");
    const clearBtn = document.getElementById("measuresClearBtn");
    const confirmRow = document.getElementById("measuresClearConfirm");
    const tbody = document.getElementById("measuresTableBody");
    const emptyMsg = document.getElementById("measuresEmpty");
    const tableWrap = document.getElementById("measuresTableWrap");
    const chartWrap = document.getElementById("measuresChartWrap");

    if (body) body.style.display = _collapsed ? "none" : "flex";
    if (toggleBtn) {
      toggleBtn.textContent = _collapsed ? "Déplier" : "Replier";
      toggleBtn.setAttribute("aria-expanded", String(!_collapsed));
    }
    if (countBadge) {
      countBadge.textContent = `${_rows.length} mesure${_rows.length > 1 ? "s" : ""}`;
      countBadge.className = "topo-badge " + (_rows.length ? "topo-series" : "topo-open");
    }
    if (exportBtn) exportBtn.disabled = _rows.length === 0;
    if (clearBtn) clearBtn.disabled = _rows.length === 0;
    if (confirmRow) confirmRow.hidden = !_confirmClear || _rows.length === 0;

    if (emptyMsg) emptyMsg.hidden = _rows.length > 0;
    if (tableWrap) tableWrap.hidden = _rows.length === 0;

    if (tbody) {
      tbody.innerHTML = "";
      _rows.forEach((r, idx) => {
        const tr = document.createElement("tr");

        const tdIdx = document.createElement("td");
        tdIdx.className = "m-num";
        tdIdx.textContent = String(idx + 1);

        const tdU = document.createElement("td");
        tdU.className = "m-num";
        tdU.textContent = fmtDec(r.u, 2);

        const tdI = document.createElement("td");
        tdI.className = "m-num";
        tdI.textContent = fmtDec(r.iMa, 2);

        const tdSet = document.createElement("td");
        tdSet.className = "m-set";
        tdSet.textContent = r.setVal;
        tdSet.title = `${r.source} — ${r.setVal}`;

        const tdAct = document.createElement("td");
        tdAct.className = "m-act";
        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "mini-btn m-del-btn";
        delBtn.textContent = "✕";
        delBtn.setAttribute("aria-label", `Supprimer la mesure ${idx + 1}`);
        delBtn.title = "Supprimer cette ligne";
        delBtn.addEventListener("click", () => deleteRow(r.id));
        tdAct.appendChild(delBtn);

        tr.appendChild(tdIdx);
        tr.appendChild(tdU);
        tr.appendChild(tdI);
        tr.appendChild(tdSet);
        tr.appendChild(tdAct);
        tbody.appendChild(tr);
      });
    }

    if (chartWrap) {
      chartWrap.innerHTML = "";
      chartWrap.appendChild(buildChartSvgElement(_rows, 440, 210));
    }
  }

  function toggleOpen(force) {
    _open = typeof force === "boolean" ? force : !_open;
    if (_open) {
      _collapsed = false;
      render();
      if (window.__STE_IS_MOBILE && typeof setMobileTab === "function") {
        setMobileTab("board");
      }
      const card = document.getElementById("measuresCard");
      if (card) {
        window.setTimeout(() => {
          card.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }, 60);
      }
    } else {
      render();
    }
  }

  function bindEvents() {
    loadRows();

    const topBtn = document.getElementById("measuresBtn");
    const recBtn = document.getElementById("recordMeasureBtn");
    const recCardBtn = document.getElementById("measuresAddBtn");
    const toggleBtn = document.getElementById("measuresToggleBtn");
    const closeBtn = document.getElementById("measuresCloseBtn");
    const exportBtn = document.getElementById("measuresExportCsvBtn");
    const clearBtn = document.getElementById("measuresClearBtn");
    const clearYesBtn = document.getElementById("measuresClearYesBtn");
    const clearNoBtn = document.getElementById("measuresClearNoBtn");

    if (topBtn) topBtn.addEventListener("click", () => toggleOpen());
    if (recBtn) {
      recBtn.addEventListener("click", () => {
        recordCurrent();
        if (window.__STE_IS_MOBILE && typeof setMobileTab === "function") {
          setMobileTab("board");
        }
        const card = document.getElementById("measuresCard");
        if (card) {
          window.setTimeout(() => card.scrollIntoView({ behavior: "smooth", block: "nearest" }), 60);
        }
      });
    }
    if (recCardBtn) recCardBtn.addEventListener("click", () => recordCurrent());
    if (toggleBtn) {
      toggleBtn.addEventListener("click", () => {
        _collapsed = !_collapsed;
        render();
      });
    }
    if (closeBtn) closeBtn.addEventListener("click", () => toggleOpen(false));
    if (exportBtn) exportBtn.addEventListener("click", exportCsv);
    if (clearBtn) {
      clearBtn.addEventListener("click", () => {
        _confirmClear = true;
        render();
      });
    }
    if (clearYesBtn) clearYesBtn.addEventListener("click", clearAll);
    if (clearNoBtn) {
      clearNoBtn.addEventListener("click", () => {
        _confirmClear = false;
        render();
      });
    }

    // Met à jour le compteur dans le bouton Mesures dès le chargement
    if (topBtn && _rows.length) {
      topBtn.textContent = `Mesures (${_rows.length})`;
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindEvents);
  } else {
    bindEvents();
  }

  window.STEMeasures = {
    getRows: () => _rows.map(r => ({ ...r })),
    getChartSvgString: (w, h) => new XMLSerializer().serializeToString(buildChartSvgElement(_rows, w || 520, h || 240)),
    recordCurrent,
    clearAll,
    exportCsv,
    toggleOpen
  };
})();
