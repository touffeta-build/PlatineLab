"use strict";

/* ==========================================================================
   STE-Lab — Compte rendu imprimable / PDF (Cahier 2/5 — #5)
   Rassemble le schéma électrique, le tableau de mesures, la courbe U(I) et
   la conclusion saisie par l'élève dans un aperçu A4 imprimable via
   window.print() (sans window.open ni dépendance externe).
   ========================================================================== */

(function () {
  const META_KEY = "ste-lab:report-meta:v1";
  let _isOpen = false;
  let _meta = {
    title: "",
    student: "",
    group: "",
    conclusion: ""
  };

  function loadMeta() {
    try {
      const raw = localStorage.getItem(META_KEY);
      if (!raw) return;
      const p = JSON.parse(raw);
      if (p && typeof p === "object") {
        _meta.title = String(p.title || "").slice(0, 100);
        _meta.student = String(p.student || "").slice(0, 80);
        _meta.group = String(p.group || "").slice(0, 40);
        _meta.conclusion = String(p.conclusion || "").slice(0, 2000);
      }
    } catch (_) {
      /* stockage indisponible */
    }
  }

  function saveMeta() {
    try {
      localStorage.setItem(META_KEY, JSON.stringify(_meta));
    } catch (_) {
      /* stockage plein */
    }
  }

  function fmtDec(val, digits) {
    return Number(val || 0).toFixed(digits).replace(".", ",");
  }

  function getActiveLabTitle() {
    const el = document.getElementById("labsTitle");
    const txt = el ? el.textContent.trim() : "";
    return txt || "Compte rendu de travaux pratiques — STE 576 74";
  }

  function formatPsuSummary() {
    if (!state.psu.on) return "Alimentation OFF";
    const v = fmtDec(state.psu.voltage, 1) + " V";
    if (state.psu.wave === "dc") return `DC · ${v}`;
    const waveLabel = state.psu.wave === "sine" ? "Sinus" : (state.psu.wave === "square" ? "Carré" : "Triangle");
    return `${waveLabel} · ${v} · ${state.psu.freq} Hz`;
  }

  function formatFaceSummary() {
    return state.face === "squares" ? "Face A · 24 carrés" : "Face B · 24 croix";
  }

  function cloneSchematicInto(container) {
    container.innerHTML = "";
    const svg = document.getElementById("schematicSvg");
    const msgEl = document.getElementById("schematicMsg");

    if (svg && svg.style.display !== "none" && svg.childNodes.length > 0) {
      const clone = svg.cloneNode(true);
      clone.removeAttribute("id");
      clone.classList.remove("flow-on", "flow-ac");
      clone.setAttribute("class", "report-schematic-svg");
      // Retire les couches d'animation de courant pour une impression nette
      const flowLayers = clone.querySelectorAll(".sch-flow-layer");
      for (let i = 0; i < flowLayers.length; i++) flowLayers[i].remove();
      const selected = clone.querySelectorAll(".is-selected, .is-diag");
      for (let i = 0; i < selected.length; i++) {
        selected[i].classList.remove("is-selected", "is-diag");
      }
      container.appendChild(clone);
      return;
    }

    const p = document.createElement("p");
    p.className = "report-note";
    p.textContent = (msgEl && msgEl.textContent.trim())
      ? msgEl.textContent.trim()
      : "Schéma électrique non tracé pour ce montage.";
    container.appendChild(p);

    if (state.modules && state.modules.length) {
      const ul = document.createElement("ul");
      ul.className = "report-mod-list";
      state.modules.forEach(m => {
        const li = document.createElement("li");
        li.textContent = `${m.spec.label}${m.spec.sub ? " (" + m.spec.sub + ")" : ""}`;
        ul.appendChild(li);
      });
      container.appendChild(ul);
    }
  }

  function renderMeasuresInto(tableWrap, chartWrap) {
    tableWrap.innerHTML = "";
    chartWrap.innerHTML = "";

    const rows = window.STEMeasures && typeof window.STEMeasures.getRows === "function"
      ? window.STEMeasures.getRows()
      : [];

    if (!rows.length) {
      const p = document.createElement("p");
      p.className = "report-note";
      p.textContent = "Aucune mesure enregistrée pour le moment.";
      tableWrap.appendChild(p);
      return;
    }

    const table = document.createElement("table");
    table.className = "report-table";
    const thead = document.createElement("thead");
    const hrow = document.createElement("tr");
    ["#", "U (V)", "I (mA)", "Valeur réglée", "Source"].forEach(label => {
      const th = document.createElement("th");
      th.textContent = label;
      hrow.appendChild(th);
    });
    thead.appendChild(hrow);
    table.appendChild(thead);

    const tbody = document.createElement("tbody");
    rows.forEach((r, idx) => {
      const tr = document.createElement("tr");
      const vals = [String(idx + 1), fmtDec(r.u, 2), fmtDec(r.iMa, 2), r.setVal || "", r.source || ""];
      vals.forEach((v, colIdx) => {
        const td = document.createElement("td");
        if (colIdx <= 2) td.className = "r-num";
        td.textContent = v;
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    tableWrap.appendChild(table);

    if (window.STEMeasures && typeof window.STEMeasures.getChartSvgString === "function") {
      const svgStr = window.STEMeasures.getChartSvgString(560, 240);
      const doc = new DOMParser().parseFromString(svgStr, "image/svg+xml");
      const svgEl = doc.querySelector("svg");
      if (svgEl) {
        const imported = document.importNode(svgEl, true);
        imported.setAttribute("class", "report-chart-svg");
        chartWrap.appendChild(imported);
      }
    }
  }

  function updatePreview() {
    const titleEl = document.getElementById("reportPreviewTitle");
    const metaEl = document.getElementById("reportPreviewMeta");
    const schWrap = document.getElementById("reportSchematicWrap");
    const tblWrap = document.getElementById("reportTableWrap");
    const chartWrap = document.getElementById("reportChartWrap");
    const concEl = document.getElementById("reportPreviewConclusion");

    const title = _meta.title.trim() || getActiveLabTitle();
    if (titleEl) titleEl.textContent = title;

    if (metaEl) {
      const parts = [];
      if (_meta.student.trim()) parts.push(`Élève : ${_meta.student.trim()}`);
      if (_meta.group.trim()) parts.push(`Classe : ${_meta.group.trim()}`);
      const dateStr = new Date().toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" });
      parts.push(`Date : ${dateStr}`);
      parts.push(formatFaceSummary());
      parts.push(formatPsuSummary());
      metaEl.textContent = parts.join(" · ");
    }

    if (schWrap) cloneSchematicInto(schWrap);
    if (tblWrap && chartWrap) renderMeasuresInto(tblWrap, chartWrap);

    if (concEl) {
      const txt = _meta.conclusion.trim();
      concEl.textContent = txt || "Conclusion non encore saisie par l’élève.";
      concEl.classList.toggle("is-empty", !txt);
    }
  }

  function openModal() {
    const modal = document.getElementById("reportModal");
    if (!modal) return;
    _isOpen = true;
    modal.hidden = false;
    document.body.classList.add("report-modal-open");

    const titleIn = document.getElementById("reportTitleInput");
    const stuIn = document.getElementById("reportStudentInput");
    const grpIn = document.getElementById("reportGroupInput");
    const concIn = document.getElementById("reportConclusionInput");
    if (titleIn) titleIn.value = _meta.title;
    if (stuIn) stuIn.value = _meta.student;
    if (grpIn) grpIn.value = _meta.group;
    if (concIn) concIn.value = _meta.conclusion;

    updatePreview();
  }

  function closeModal() {
    const modal = document.getElementById("reportModal");
    if (!modal) return;
    _isOpen = false;
    modal.hidden = true;
    document.body.classList.remove("report-modal-open");
  }

  function printReport() {
    updatePreview();
    document.body.classList.add("printing-report");
    window.print();
    window.setTimeout(() => {
      document.body.classList.remove("printing-report");
    }, 300);
  }

  function bindEvents() {
    loadMeta();

    const modal = document.getElementById("reportModal");
    const closeBtn = document.getElementById("reportModalClose");
    const printBtn = document.getElementById("reportPrintBtn");
    const openFromMeasures = document.getElementById("measuresReportBtn");
    const openFromLabs = document.getElementById("labsReportBtn");
    const openFromToolbar = document.getElementById("reportBtn");

    [openFromMeasures, openFromLabs, openFromToolbar].forEach(btn => {
      if (btn) btn.addEventListener("click", openModal);
    });
    if (closeBtn) closeBtn.addEventListener("click", closeModal);
    if (printBtn) printBtn.addEventListener("click", printReport);

    if (modal) {
      modal.addEventListener("click", (e) => {
        if (e.target === modal) closeModal();
      });
    }

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && _isOpen) closeModal();
    });

    const wireField = (id, key) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener("input", () => {
        _meta[key] = el.value;
        saveMeta();
        updatePreview();
      });
    };
    wireField("reportTitleInput", "title");
    wireField("reportStudentInput", "student");
    wireField("reportGroupInput", "group");
    wireField("reportConclusionInput", "conclusion");

    window.addEventListener("afterprint", () => {
      document.body.classList.remove("printing-report");
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindEvents);
  } else {
    bindEvents();
  }

  window.STEReport = { open: openModal, close: closeModal, print: printReport };
})();
