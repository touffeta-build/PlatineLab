"use strict";

/* ==========================================================================
   STE-Lab — Oscilloscope enrichi (Cahier 4/5)
   - Découplage total de la base de temps et du pas physique dt
   - Mesures automatiques par voie (fréquence, période, Vpp, moyenne, efficace)
   - Déclenchement (voie, niveau, front montant/descendant, Auto / Normal)
   - Curseurs tactiles t1/t2 et U1/U2 avec écarts (Δt, 1/Δt, ΔU)
   - Mode XY (CH1 en X, CH2 en Y)
   ========================================================================== */

(function () {
  const DIVS_X = 10;
  const DIVS_Y = 6;
  const TRIG_POS = 0.1; // 1 division depuis la gauche

  let _gridCanvas = null;
  let _gridW = 0;
  let _gridH = 0;
  let _gridMode = "";
  let _gridTheme = "";
  let _lastHoldSlice = null; // dernier tracé déclenché (mode Normal)
  let _activeDrag = null;    // "t1" | "t2" | "u1" | "u2"
  let _dom = {};
  let _scope = null;         // référence explicite vers state.scope fournie par app.js
  let _eventsBound = false;
  let _ch1Cache = "";
  let _ch2Cache = "";
  let _lastMetricsTs = 0;
  let _lastCursorsOn = null;
  let _lastCurTxt = "";

  function fmt(val, dec = 2) {
    if (!Number.isFinite(val)) return "—";
    return String(val.toFixed(dec)).replace(".", ",");
  }

  function getScopePalette() {
    const dark = typeof document !== "undefined"
      && document.documentElement
      && document.documentElement.getAttribute("data-theme") === "dark";
    if (dark) {
      return {
        theme: "dark",
        bg: "#16181F",
        grid: "#2B303D",
        axis: "#EDEAE0",
        ch1: "#F5A524",
        ch2: "#4CD7F6",
        xy: "#C084FC",
        trig: "#5B8CFF",
        trigLine: "rgba(91, 140, 255, 0.65)",
        curT: "#C084FC",
        curU: "#FF6B6F"
      };
    }
    return {
      theme: "light",
      bg: "#FFFEFB",
      grid: "#D9DDE6",
      axis: "#1B1B1F",
      ch1: "#B45309",
      ch2: "#0E7490",
      xy: "#7C3AED",
      trig: "#2563EB",
      trigLine: "rgba(37, 99, 235, 0.55)",
      curT: "#7C3AED",
      curU: "#DC2626"
    };
  }

  function ensureGrid(w, h, mode) {
    const pal = getScopePalette();
    if (!_gridCanvas && typeof document !== "undefined" && document.createElement) {
      _gridCanvas = document.createElement("canvas");
    }
    if (!_gridCanvas) return null;
    if (_gridW === w && _gridH === h && _gridMode === mode && _gridTheme === pal.theme) return _gridCanvas;
    _gridW = w;
    _gridH = h;
    _gridMode = mode;
    _gridTheme = pal.theme;
    _gridCanvas.width = w;
    _gridCanvas.height = h;
    const ctx = _gridCanvas.getContext("2d");
    if (!ctx) return null;

    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = pal.grid;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let i = 1; i < DIVS_X; i++) {
      const x = Math.round((w / DIVS_X) * i) + 0.5;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    for (let j = 1; j < DIVS_Y; j++) {
      const y = Math.round((h / DIVS_Y) * j) + 0.5;
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();

    ctx.strokeStyle = pal.axis;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, Math.round(h / 2) + 0.5);
    ctx.lineTo(w, Math.round(h / 2) + 0.5);
    if (mode === "xy") {
      ctx.moveTo(Math.round(w / 2) + 0.5, 0);
      ctx.lineTo(Math.round(w / 2) + 0.5, h);
    }
    ctx.stroke();

    if (mode === "xy") {
      ctx.fillStyle = pal.ch1;
      ctx.font = "bold 12px monospace";
      ctx.fillText("CH1 (X)", w - 58, Math.round(h / 2) - 8);
      ctx.fillStyle = pal.ch2;
      ctx.fillText("CH2 (Y)", Math.round(w / 2) + 8, 16);
    }
    return _gridCanvas;
  }

  /* Calcule les mesures sur une série temporelle (cycles entiers si périodique) */
  function computeMetrics(values, times) {
    const n = values ? values.length : 0;
    if (n < 2) {
      return { freq: null, periodMs: null, vpp: 0, mean: 0, rms: 0 };
    }
    let minV = Infinity, maxV = -Infinity;
    for (let i = 0; i < n; i++) {
      const v = values[i];
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
    const vpp = maxV - minV;
    const mid = (minV + maxV) * 0.5;
    const hyst = Math.max(0.02, vpp * 0.08);

    // Détection des fronts montants interpolés autour du milieu
    const crossings = [];
    if (vpp >= 0.05 && times && times.length === n) {
      let armed = values[0] < mid - hyst;
      for (let i = 1; i < n; i++) {
        const prev = values[i - 1];
        const cur = values[i];
        if (!armed && prev < mid - hyst) armed = true;
        if (armed && prev < mid && cur >= mid) {
          const frac = (cur - prev) > 1e-12 ? (mid - prev) / (cur - prev) : 0;
          crossings.push({
            idx: i - 1 + frac,
            t: times[i - 1] + frac * (times[i] - times[i - 1])
          });
          armed = false;
        }
      }
    }

    let freq = null;
    let periodMs = null;
    let iStart = 0;
    let iEnd = n - 1;
    if (crossings.length >= 2) {
      const first = crossings[0];
      const last = crossings[crossings.length - 1];
      const cycles = crossings.length - 1;
      const totalT = last.t - first.t;
      if (totalT > 1e-5) {
        freq = cycles / totalT;
        periodMs = (totalT / cycles) * 1000;
        iStart = Math.max(0, Math.floor(first.idx));
        iEnd = Math.min(n - 1, Math.ceil(last.idx));
      }
    }

    // Intégration trapézoïdale exacte sur cycles entiers (sinon fenêtre complète)
    let sum = 0, sumSq = 0, totalDt = 0;
    if (times && times.length === n && iEnd > iStart) {
      for (let i = iStart; i < iEnd; i++) {
        const dt = times[i + 1] - times[i];
        if (dt <= 0) continue;
        const v0 = values[i], v1 = values[i + 1];
        sum += 0.5 * (v0 + v1) * dt;
        sumSq += 0.5 * (v0 * v0 + v1 * v1) * dt;
        totalDt += dt;
      }
    }
    let mean = 0, rms = 0;
    if (totalDt > 0) {
      mean = sum / totalDt;
      rms = Math.sqrt(Math.max(0, sumSq / totalDt));
    } else {
      for (let i = 0; i < n; i++) {
        const v = values[i];
        sum += v;
        sumSq += v * v;
      }
      mean = sum / n;
      rms = Math.sqrt(sumSq / n);
    }

    return { freq, periodMs, vpp, mean, rms };
  }

  /* Recherche le dernier front de déclenchement valide permettant d'afficher la fenêtre */
  function findTriggerTime(buf, tBuf, trig, windowSec) {
    const n = buf ? buf.length : 0;
    if (n < 3 || !tBuf || tBuf.length !== n) return null;
    const tMinStart = tBuf[0];
    const tMaxEnd = tBuf[n - 1];
    const pre = windowSec * TRIG_POS;
    const post = windowSec * (1 - TRIG_POS);
    const level = trig.level || 0;
    const rising = trig.edge !== "falling";

    for (let i = n - 2; i >= 1; i--) {
      const v0 = buf[i - 1];
      const v1 = buf[i];
      const hit = rising ? (v0 < level && v1 >= level) : (v0 > level && v1 <= level);
      if (!hit) continue;
      const frac = Math.abs(v1 - v0) > 1e-12 ? (level - v0) / (v1 - v0) : 0;
      const tTrig = tBuf[i - 1] + frac * (tBuf[i] - tBuf[i - 1]);
      if (tTrig - pre >= tMinStart - 1e-6 && tTrig + post <= tMaxEnd + 1e-6) {
        return tTrig;
      }
    }
    return null;
  }

  function sampleAtTime(tBuf, vBuf, t) {
    const n = tBuf.length;
    if (n === 0) return 0;
    if (t <= tBuf[0]) return vBuf[0];
    if (t >= tBuf[n - 1]) return vBuf[n - 1];
    let lo = 0, hi = n - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (tBuf[mid] <= t) lo = mid;
      else hi = mid;
    }
    const dt = tBuf[hi] - tBuf[lo];
    if (dt <= 1e-12) return vBuf[lo];
    const f = (t - tBuf[lo]) / dt;
    return vBuf[lo] + f * (vBuf[hi] - vBuf[lo]);
  }

  function extractWindowSlice(scope, windowSec) {
    const tBuf = scope.tBuf || [];
    const ch1 = scope.ch1Buf || [];
    const ch2 = scope.ch2Buf || [];
    const n = Math.min(tBuf.length, ch1.length, ch2.length);
    if (n < 2) return null;

    const trig = scope.trig || { source: "ch1", edge: "rising", level: 0, mode: "auto" };
    const srcBuf = trig.source === "ch2" ? ch2 : ch1;
    const tTrig = findTriggerTime(srcBuf, tBuf, trig, windowSec);
    let tStart, tEnd, status;

    if (tTrig !== null) {
      tStart = tTrig - windowSec * TRIG_POS;
      tEnd = tStart + windowSec;
      status = "TRIG";
    } else if (trig.mode === "normal" && _lastHoldSlice) {
      trig.status = "WAIT";
      return _lastHoldSlice;
    } else {
      tEnd = tBuf[n - 1];
      tStart = Math.max(tBuf[0], tEnd - windowSec);
      status = trig.mode === "normal" ? "WAIT" : "AUTO";
    }

    trig.status = status;

    // Échantillonnage régulier sur 200 points pour un tracé net quelle que soit la base de temps
    const pts = 200;
    const outT = new Array(pts);
    const out1 = new Array(pts);
    const out2 = new Array(pts);
    const span = Math.max(1e-6, tEnd - tStart);
    for (let i = 0; i < pts; i++) {
      const t = tStart + (i / (pts - 1)) * span;
      outT[i] = t;
      out1[i] = sampleAtTime(tBuf, ch1, t);
      out2[i] = sampleAtTime(tBuf, ch2, t);
    }

    const slice = { t: outT, ch1: out1, ch2: out2, tStart, tEnd, span, trigged: tTrig !== null, status };
    if (tTrig !== null) _lastHoldSlice = slice;
    return slice;
  }

  function updateMeasureUi(m1, m2) {
    const set = (el, txt) => { if (el && el.textContent !== txt) el.textContent = txt; };
    set(_dom.m1F, m1.freq ? `${fmt(m1.freq, 1)} Hz` : "—");
    set(_dom.m1T, m1.periodMs ? `${fmt(m1.periodMs, 1)} ms` : "—");
    set(_dom.m1Vpp, `${fmt(m1.vpp, 2)} V`);
    set(_dom.m1Mean, `${fmt(m1.mean, 2)} V`);
    set(_dom.m1Rms, `${fmt(m1.rms, 2)} V`);

    set(_dom.m2F, m2.freq ? `${fmt(m2.freq, 1)} Hz` : "—");
    set(_dom.m2T, m2.periodMs ? `${fmt(m2.periodMs, 1)} ms` : "—");
    set(_dom.m2Vpp, `${fmt(m2.vpp, 2)} V`);
    set(_dom.m2Mean, `${fmt(m2.mean, 2)} V`);
    set(_dom.m2Rms, `${fmt(m2.rms, 2)} V`);
  }

  function drawCursors(ctx, w, h, scope, windowSec) {
    const cur = scope.cursors;
    if (!cur || cur.mode === "off") {
      if (_dom.curReadout) _dom.curReadout.hidden = true;
      return;
    }
    const showT = cur.mode === "time" || cur.mode === "both";
    const showU = cur.mode === "volt" || cur.mode === "both";
    const pxPerVolt = (h / 5.4) / Math.max(0.1, scope.gainVDiv);
    const parts = [];

    const pal = getScopePalette();
    if (showT) {
      const x1 = cur.t1 * w;
      const x2 = cur.t2 * w;
      ctx.save();
      ctx.strokeStyle = pal.curT;
      ctx.lineWidth = 1.8;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(x1, 0); ctx.lineTo(x1, h);
      ctx.moveTo(x2, 0); ctx.lineTo(x2, h);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = pal.curT;
      ctx.font = "bold 11px monospace";
      ctx.fillText("t1", Math.min(w - 18, Math.max(2, x1 + 4)), 14);
      ctx.fillText("t2", Math.min(w - 18, Math.max(2, x2 + 4)), 14);
      ctx.restore();

      const t1Ms = cur.t1 * windowSec * 1000;
      const t2Ms = cur.t2 * windowSec * 1000;
      const dtMs = Math.abs(t2Ms - t1Ms);
      const invF = dtMs > 0.05 ? `${fmt(1000 / dtMs, 1)} Hz` : "—";
      parts.push(`t1 ${fmt(t1Ms, 1)} ms · t2 ${fmt(t2Ms, 1)} ms · Δt ${fmt(dtMs, 1)} ms (${invF})`);
    }

    if (showU) {
      const y1 = cur.u1 * h;
      const y2 = cur.u2 * h;
      ctx.save();
      ctx.strokeStyle = pal.curU;
      ctx.lineWidth = 1.8;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(0, y1); ctx.lineTo(w, y1);
      ctx.moveTo(0, y2); ctx.lineTo(w, y2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = pal.curU;
      ctx.font = "bold 11px monospace";
      ctx.fillText("U1", 6, Math.max(12, Math.min(h - 4, y1 - 4)));
      ctx.fillText("U2", 6, Math.max(12, Math.min(h - 4, y2 - 4)));
      ctx.restore();

      const v1 = (h / 2 - y1) / pxPerVolt;
      const v2 = (h / 2 - y2) / pxPerVolt;
      parts.push(`U1 ${fmt(v1, 2)} V · U2 ${fmt(v2, 2)} V · ΔU ${fmt(Math.abs(v2 - v1), 2)} V`);
    }

    if (_dom.curReadout) {
      const nextTxt = parts.join("   |   ");
      if (_dom.curReadout.hidden) _dom.curReadout.hidden = false;
      if (nextTxt !== _lastCurTxt) {
        _lastCurTxt = nextTxt;
        _dom.curReadout.textContent = nextTxt;
      }
    }
  }

  function draw() {
    if (!_scope) return;
    const canvas = _dom.canvas || document.getElementById("scopeCanvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const scope = _scope;
    const w = canvas.width, h = canvas.height;
    const mode = scope.mode === "xy" ? "xy" : "yt";
    const grid = ensureGrid(w, h, mode);
    if (grid) ctx.drawImage(grid, 0, 0);

    const pxPerVolt = (h / 5.4) / Math.max(0.1, scope.gainVDiv);
    const windowSec = (scope.timeMsDiv / 1000) * DIVS_X;

    // Mise à jour curseur tactile sur canvas (seulement si l'état change)
    const cursorsActive = !!(mode === "yt" && scope.cursors && scope.cursors.mode !== "off");
    if (cursorsActive !== _lastCursorsOn) {
      _lastCursorsOn = cursorsActive;
      canvas.classList.toggle("has-cursors", cursorsActive);
    }

    const fullT = scope.tBuf || [];
    const full1 = scope.ch1Buf || [];
    const full2 = scope.ch2Buf || [];

    // Mesures numériques cadencées à ~10 Hz (tracé courbe maintenu à 60 FPS)
    const nowMs = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
    if (nowMs - _lastMetricsTs >= 100 || !_lastMetricsTs) {
      _lastMetricsTs = nowMs;
      updateMeasureUi(computeMetrics(full1, fullT), computeMetrics(full2, fullT));
    }

    const pal = getScopePalette();
    const slice = extractWindowSlice(scope, windowSec);

    if (mode === "xy") {
      if (slice && slice.ch1.length >= 2) {
        const pxPerVoltX = (w / 9.0) / Math.max(0.1, scope.gainVDiv);
        ctx.strokeStyle = pal.xy;
        ctx.lineWidth = 2.6;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.beginPath();
        for (let i = 0; i < slice.ch1.length; i++) {
          const x = w / 2 + slice.ch1[i] * pxPerVoltX;
          const y = h / 2 - slice.ch2[i] * pxPerVolt;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      if (_dom.curReadout) _dom.curReadout.hidden = true;
    } else {
      // Ligne repère du niveau de déclenchement
      if (scope.trig) {
        const yTrig = h / 2 - (scope.trig.level || 0) * pxPerVolt;
        if (yTrig >= 2 && yTrig <= h - 2) {
          ctx.save();
          ctx.strokeStyle = pal.trigLine;
          ctx.lineWidth = 1.2;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(0, yTrig); ctx.lineTo(w, yTrig);
          ctx.stroke();
          ctx.restore();
          ctx.fillStyle = pal.trig;
          ctx.beginPath();
          ctx.moveTo(0, yTrig - 4);
          ctx.lineTo(7, yTrig);
          ctx.lineTo(0, yTrig + 4);
          ctx.closePath();
          ctx.fill();
        }
      }

      if (slice) {
        const plot = (buf, color) => {
          const len = buf.length;
          if (len < 2) return;
          ctx.strokeStyle = color;
          ctx.lineWidth = 2.8;
          ctx.lineJoin = "round";
          ctx.lineCap = "round";
          ctx.beginPath();
          for (let i = 0; i < len; i++) {
            const x = (i / (len - 1)) * w;
            const y = h / 2 - buf[i] * pxPerVolt;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        };
        plot(slice.ch1, pal.ch1);
        plot(slice.ch2, pal.ch2);
      }

      drawCursors(ctx, w, h, scope, windowSec);
    }

    // Statut déclenchement
    const stTxt = (scope.trig && scope.trig.status) || "AUTO";
    if (_dom.trigStatus && _dom.trigStatus.textContent !== stTxt) {
      _dom.trigStatus.textContent = stTxt;
      _dom.trigStatus.className = "scope-trig-badge is-" + stTxt.toLowerCase();
    }

    // Lignes CH1 / CH2 existantes
    const ch1Last = full1.length ? full1[full1.length - 1] : 0;
    const ch2Last = full2.length ? full2[full2.length - 1] : 0;
    const ch1Txt = `CH1 ${fmt(ch1Last, 2)} V`;
    const ch2Txt = `CH2 ${fmt(ch2Last, 2)} V`;
    if (ch1Txt !== _ch1Cache && _dom.ch1Stat) {
      _ch1Cache = ch1Txt;
      _dom.ch1Stat.textContent = ch1Txt;
    }
    if (ch2Txt !== _ch2Cache && _dom.ch2Stat) {
      _ch2Cache = ch2Txt;
      _dom.ch2Stat.textContent = ch2Txt;
    }
  }

  function resetHold() {
    _lastHoldSlice = null;
  }

  function syncControlsFromState() {
    if (!_scope) return;
    const sc = _scope;
    if (_dom.xyBtn) {
      const isXy = sc.mode === "xy";
      _dom.xyBtn.textContent = isXy ? "XY" : "Y(t)";
      _dom.xyBtn.classList.toggle("active", isXy);
      _dom.xyBtn.setAttribute("aria-pressed", String(isXy));
    }
    if (_dom.trigSrc && sc.trig) _dom.trigSrc.value = sc.trig.source;
    if (_dom.trigEdge && sc.trig) _dom.trigEdge.value = sc.trig.edge;
    if (_dom.trigMode && sc.trig) _dom.trigMode.value = sc.trig.mode;
    if (_dom.trigLvl && sc.trig) {
      _dom.trigLvl.value = sc.trig.level;
      if (_dom.trigLvlVal) _dom.trigLvlVal.textContent = fmt(sc.trig.level, 1) + " V";
    }
    if (_dom.curMode && sc.cursors) _dom.curMode.value = sc.cursors.mode;
  }

  function cacheDom() {
    const g = (id) => document.getElementById(id);
    _dom = {
      canvas: g("scopeCanvas"),
      ch1Stat: g("scopeCh1Stat"),
      ch2Stat: g("scopeCh2Stat"),
      xyBtn: g("scopeXyBtn"),
      trigStatus: g("scopeTrigStatus"),
      trigToggle: g("scopeTrigToggle"),
      trigPanel: g("scopeTrigPanel"),
      trigSrc: g("scopeTrigSrc"),
      trigEdge: g("scopeTrigEdge"),
      trigMode: g("scopeTrigMode"),
      trigLvl: g("scopeTrigLvl"),
      trigLvlVal: g("scopeTrigLvlVal"),
      curMode: g("scopeCurMode"),
      curReadout: g("scopeCurReadout"),
      m1F: g("sm1F"), m1T: g("sm1T"), m1Vpp: g("sm1Vpp"), m1Mean: g("sm1Mean"), m1Rms: g("sm1Rms"),
      m2F: g("sm2F"), m2T: g("sm2T"), m2Vpp: g("sm2Vpp"), m2Mean: g("sm2Mean"), m2Rms: g("sm2Rms")
    };
  }

  function bindPointerCursors() {
    const canvas = _dom.canvas;
    if (!canvas) return;
    const normCoords = (e) => {
      const rect = canvas.getBoundingClientRect();
      return {
        nx: Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width))),
        ny: Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height))),
        rect
      };
    };

    canvas.addEventListener("pointerdown", (e) => {
      if (!_scope) return;
      const sc = _scope;
      if (sc.mode === "xy" || !sc.cursors || sc.cursors.mode === "off") return;
      const { nx, ny, rect } = normCoords(e);
      const showT = sc.cursors.mode === "time" || sc.cursors.mode === "both";
      const showU = sc.cursors.mode === "volt" || sc.cursors.mode === "both";
      const hitPx = 28;
      let best = null, bestDist = hitPx;

      if (showT) {
        const d1 = Math.abs((nx - sc.cursors.t1) * rect.width);
        const d2 = Math.abs((nx - sc.cursors.t2) * rect.width);
        if (d1 < bestDist) { bestDist = d1; best = "t1"; }
        if (d2 < bestDist) { bestDist = d2; best = "t2"; }
      }
      if (showU) {
        const d1 = Math.abs((ny - sc.cursors.u1) * rect.height);
        const d2 = Math.abs((ny - sc.cursors.u2) * rect.height);
        if (d1 < bestDist) { bestDist = d1; best = "u1"; }
        if (d2 < bestDist) { bestDist = d2; best = "u2"; }
      }
      if (best) {
        _activeDrag = best;
        if (typeof canvas.setPointerCapture === "function") canvas.setPointerCapture(e.pointerId);
        e.preventDefault();
      }
    });

    canvas.addEventListener("pointermove", (e) => {
      if (!_activeDrag || !_scope) return;
      const { nx, ny } = normCoords(e);
      const cur = _scope.cursors;
      if (!cur) return;
      if (_activeDrag === "t1" || _activeDrag === "t2") cur[_activeDrag] = nx;
      else cur[_activeDrag] = ny;
      draw();
      e.preventDefault();
    });

    const endDrag = () => { _activeDrag = null; };
    canvas.addEventListener("pointerup", endDrag);
    canvas.addEventListener("pointercancel", endDrag);
  }

  function bindEvents() {
    if (_eventsBound) return;
    _eventsBound = true;
    cacheDom();
    if (_dom.xyBtn) {
      _dom.xyBtn.addEventListener("click", () => {
        if (!_scope) return;
        _scope.mode = _scope.mode === "xy" ? "yt" : "xy";
        syncControlsFromState();
        draw();
      });
    }
    if (_dom.trigToggle && _dom.trigPanel) {
      _dom.trigToggle.addEventListener("click", () => {
        const hidden = _dom.trigPanel.hidden;
        _dom.trigPanel.hidden = !hidden;
        _dom.trigToggle.setAttribute("aria-expanded", String(hidden));
      });
    }
    if (_dom.trigSrc) {
      _dom.trigSrc.addEventListener("change", () => {
        if (!_scope || !_scope.trig) return;
        _scope.trig.source = _dom.trigSrc.value;
        resetHold();
        draw();
      });
    }
    if (_dom.trigEdge) {
      _dom.trigEdge.addEventListener("change", () => {
        if (!_scope || !_scope.trig) return;
        _scope.trig.edge = _dom.trigEdge.value;
        resetHold();
        draw();
      });
    }
    if (_dom.trigMode) {
      _dom.trigMode.addEventListener("change", () => {
        if (!_scope || !_scope.trig) return;
        _scope.trig.mode = _dom.trigMode.value;
        resetHold();
        draw();
      });
    }
    if (_dom.trigLvl) {
      _dom.trigLvl.addEventListener("input", () => {
        if (!_scope || !_scope.trig) return;
        _scope.trig.level = parseFloat(_dom.trigLvl.value) || 0;
        if (_dom.trigLvlVal) _dom.trigLvlVal.textContent = fmt(_scope.trig.level, 1) + " V";
        resetHold();
        draw();
      });
    }
    if (_dom.curMode) {
      _dom.curMode.addEventListener("change", () => {
        if (!_scope || !_scope.cursors) return;
        _scope.cursors.mode = _dom.curMode.value;
        draw();
      });
    }
    bindPointerCursors();
  }

  function init(scopeState) {
    if (!scopeState || typeof scopeState !== "object") return;
    _scope = scopeState;
    _ch1Cache = "";
    _ch2Cache = "";
    if (typeof document !== "undefined") {
      if (!_eventsBound) bindEvents();
      else cacheDom();
    }
    syncControlsFromState();
  }

  function invalidateTheme() {
    _gridTheme = "";
    draw();
  }

  window.STEScope = {
    DIVS_X,
    DIVS_Y,
    init,
    draw,
    invalidateTheme,
    resetHold,
    syncControlsFromState,
    computeMetrics,
    findTriggerTime,
    extractWindowSlice
  };
})();
