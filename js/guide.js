"use strict";

/* ==========================================================================
   PlatineLab — Visite guidée à la première visite (8 étapes)
   - Remplace l'ancien guide en 3 étapes
   - Fond assombri avec découpe SVG, contour crayonné et flèche dessinée à la main
   - Coordonnées exactes calées sur le calque fixed (sans décalage scrollbar)
   - Respecte les barres collantes (header PC / télémétrie + onglets mobile)
   - Suivi dynamique au redimensionnement, au défilement et à la rotation
   - Sur mobile, ouvre automatiquement le bon onglet avant chaque étape
   - Démarre après l'écran de chargement, une seule fois, jamais sur un lien #ste=
   - Navigation clavier (Échap, Flèche gauche, Flèche droite, Tab)
   - Lecture seule : ne modifie jamais le montage
   ========================================================================== */

(function () {
  const SEEN_KEY = "ste_lab_guide_seen_v2";
  const SHARE_HASH_PREFIX = "#ste=";
  const SVG_NS = "http://www.w3.org/2000/svg";

  const STEPS = [
    {
      id: "library",
      title: "Bibliothèque",
      body: "Choisissez un composant dans « Modules STE » pour le préparer.",
      target: ".library-panel",
      mobileTab: "components"
    },
    {
      id: "board",
      title: "Platine",
      body: "Glissez le composant sur la platine, ou touchez-le puis touchez une case.",
      target: "#leyboldChassis",
      mobileTab: "board"
    },
    {
      id: "cables",
      title: "Cordons",
      body: "Choisissez « Rouge », « Bleu » ou « Noir », puis reliez deux bornes.",
      target: ".tool-group.three",
      mobileTab: "tools"
    },
    {
      id: "psu",
      title: "Alimentation",
      body: "Appuyez sur « ON » pour allumer et réglez la tension avec le curseur.",
      target: "#psuCard",
      mobileTab: "instruments"
    },
    {
      id: "dmm",
      title: "Multimètre",
      body: "Choisissez un mode (V DC, V AC, mA, Ω) pour lire la valeur réelle et l’idéale.",
      target: "#dmmCard",
      mobileTab: "instruments"
    },
    {
      id: "scope",
      title: "Oscilloscope",
      body: "Branchez CH1, CH2 et GND pour voir le signal et ajustez « Base » ou « Calibre ».",
      target: "#scopeCard",
      mobileTab: "instruments"
    },
    {
      id: "examples",
      title: "Montages types et TP",
      body: "Utilisez « Montages types… » ou « TP » pour partir d’un exemple.",
      target: "#presetSelect",
      extraTargets: ["#labsBtn"],
      mobileTab: "tools"
    },
    {
      id: "tools",
      title: "Outils et réglages",
      body: "Retrouvez « Annuler », « Montages » (sauvegarde), « Sons » et « Nuit/Jour » (mode sombre).",
      target: ".history-group",
      extraTargets: ["#savedBtn", "#sfxToggleBtn", "#themeToggleBtn"],
      mobileTab: "tools"
    }
  ];

  let _step = 0;
  let _open = false;
  let _rafId = 0;
  let _settleTimers = [];
  let _lastFocused = null;
  let _listenersBound = false;
  let _dom = {};

  function isMobileView() {
    if (typeof window === "undefined") return false;
    if (typeof window.__STE_IS_MOBILE === "boolean") return window.__STE_IS_MOBILE;
    return window.matchMedia ? window.matchMedia("(max-width: 820px)").matches : window.innerWidth <= 820;
  }

  function prefersReducedMotion() {
    try {
      return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    } catch (_) {
      return false;
    }
  }

  function hasShareHash() {
    try {
      return typeof window !== "undefined" &&
        window.location &&
        typeof window.location.hash === "string" &&
        window.location.hash.startsWith(SHARE_HASH_PREFIX);
    } catch (_) {
      return false;
    }
  }

  function playUiClick() {
    if (window.STESfx && typeof window.STESfx.play === "function") {
      window.STESfx.play("click");
    }
  }

  function readSeen() {
    try {
      return localStorage.getItem(SEEN_KEY) === "1";
    } catch (_) {
      return false;
    }
  }

  function markSeen() {
    try {
      localStorage.setItem(SEEN_KEY, "1");
    } catch (_) {}
  }

  function createSvgEl(tag, attrs) {
    const el = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        el.setAttribute(k, String(v));
      }
    }
    return el;
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function getViewport() {
    // Aligner exactement l'espace de coordonnées du SVG sur le calque fixed (sans la largeur de scrollbar)
    if (_dom.overlay && typeof _dom.overlay.getBoundingClientRect === "function") {
      const or = _dom.overlay.getBoundingClientRect();
      if (or.width > 1 && or.height > 1) {
        return { w: or.width, h: or.height };
      }
    }
    const de = document.documentElement;
    return {
      w: Math.max(1, (de && de.clientWidth) || window.innerWidth || 1024),
      h: Math.max(1, (de && de.clientHeight) || window.innerHeight || 768)
    };
  }

  function isFixedOrSticky(el) {
    if (!el || typeof window.getComputedStyle !== "function") return false;
    let cur = el;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      const pos = window.getComputedStyle(cur).position;
      if (pos === "fixed" || pos === "sticky") return true;
      cur = cur.parentElement;
    }
    return false;
  }

  function getSafeTopInset() {
    let inset = 0;
    const selectors = isMobileView()
      ? [".mobile-telemetry-bar", ".mobile-tabs"]
      : ["header"];
    for (let i = 0; i < selectors.length; i++) {
      const el = document.querySelector(selectors[i]);
      if (!el || typeof el.getBoundingClientRect !== "function") continue;
      const r = el.getBoundingClientRect();
      const pos = typeof window.getComputedStyle === "function"
        ? window.getComputedStyle(el).position
        : "static";
      if ((pos === "sticky" || pos === "fixed") && r.bottom > 0 && r.top <= 4) {
        inset = Math.max(inset, r.bottom);
      }
    }
    return inset;
  }

  function isVisibleRect(r) {
    return !!r && r.width > 1 && r.height > 1;
  }

  function clipToScrollAncestors(el, r) {
    if (!el || typeof window.getComputedStyle !== "function") return r;
    let left = r.left;
    let top = r.top;
    let right = r.right;
    let bottom = r.bottom;
    let cur = el.parentElement;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      const st = window.getComputedStyle(cur);
      const clipsX = st.overflowX === "hidden" || st.overflowX === "auto" || st.overflowX === "scroll" || st.overflowX === "clip";
      const clipsY = st.overflowY === "hidden" || st.overflowY === "auto" || st.overflowY === "scroll" || st.overflowY === "clip";
      if ((clipsX || clipsY) && typeof cur.getBoundingClientRect === "function") {
        const cr = cur.getBoundingClientRect();
        if (isVisibleRect(cr)) {
          if (clipsX) {
            left = Math.max(left, cr.left);
            right = Math.min(right, cr.right);
          }
          if (clipsY) {
            top = Math.max(top, cr.top);
            bottom = Math.min(bottom, cr.bottom);
          }
        }
      }
      cur = cur.parentElement;
    }
    if (right - left <= 2 || bottom - top <= 2) return null;
    return { left, top, right, bottom, width: right - left, height: bottom - top };
  }

  function getElementRect(selector) {
    if (!selector || typeof document.querySelector !== "function") return null;
    const el = document.querySelector(selector);
    if (!el || typeof el.getBoundingClientRect !== "function") return null;
    const raw = el.getBoundingClientRect();
    if (!isVisibleRect(raw)) return null;
    const clipped = clipToScrollAncestors(el, raw);
    if (!clipped) return null;
    return {
      el,
      left: clipped.left,
      top: clipped.top,
      right: clipped.right,
      bottom: clipped.bottom,
      width: clipped.width,
      height: clipped.height
    };
  }

  function switchMobileTab(tab) {
    if (!tab || !isMobileView()) return;
    if (typeof window.STESetMobileTab === "function") {
      // false = ne pas déclencher le clic sonore automatique pendant la visite
      window.STESetMobileTab(tab, false);
      return;
    }
    const btn = document.querySelector(`.mob-tab-btn[data-tab="${tab}"]`);
    if (btn && typeof btn.click === "function") {
      btn.click();
    } else if (document.body && document.body.dataset) {
      document.body.dataset.mobTab = tab;
    }
  }

  function ensureTargetVisible(info) {
    const el = typeof document.querySelector === "function" ? document.querySelector(info.target) : null;
    if (!el || typeof el.getBoundingClientRect !== "function") return;
    // Ne jamais faire défiler la page pour un élément déjà fixé / collant (header, barre latérale sticky)
    if (isFixedOrSticky(el)) return;

    const r = el.getBoundingClientRect();
    if (!isVisibleRect(r)) return;

    const vp = getViewport();
    const safeTop = getSafeTopInset();
    const margin = 12;
    const needsScroll = r.top < safeTop + margin || r.bottom > vp.h - margin;
    if (!needsScroll) return;

    const tall = r.height > (vp.h - safeTop - margin * 2) * 0.72;
    const targetScrollY = tall
      ? (window.scrollY || 0) + r.top - safeTop - margin
      : (window.scrollY || 0) + r.top - safeTop - Math.max(margin, (vp.h - safeTop - r.height) / 2);

    if (typeof window.scrollTo === "function") {
      try {
        window.scrollTo({
          top: Math.max(0, Math.round(targetScrollY)),
          behavior: prefersReducedMotion() ? "auto" : "smooth"
        });
      } catch (_) {
        window.scrollTo(0, Math.max(0, Math.round(targetScrollY)));
      }
    }
  }

  function padRect(r, pad, vp) {
    const minEdge = 6;
    const left = clamp(r.left - pad, minEdge, Math.max(minEdge, vp.w - minEdge - 8));
    const top = clamp(r.top - pad, minEdge, Math.max(minEdge, vp.h - minEdge - 8));
    const right = clamp(r.right + pad, left + 8, Math.max(left + 8, vp.w - minEdge));
    const bottom = clamp(r.bottom + pad, top + 8, Math.max(top + 8, vp.h - minEdge));
    return { left, top, right, bottom, width: right - left, height: bottom - top };
  }

  function buildSketchRectPath(r, seed, vp) {
    const x1 = r.left;
    const y1 = r.top;
    const x2 = r.right;
    const y2 = r.bottom;
    const w = r.width;
    const h = r.height;
    const j = (n) => Math.sin(seed * 7.3 + n * 13.7) * 1.4;
    const bowX = clamp(h * 0.015, 1.0, 2.8);
    const bowY = clamp(w * 0.01, 1.0, 2.8);
    const cx = (val) => clamp(val, 2, vp.w - 2).toFixed(1);
    const cy = (val) => clamp(val, 2, vp.h - 2).toFixed(1);
    const ov = 2;
    return [
      `M ${cx(x1 - ov)} ${cy(y1 + j(1))}`,
      `Q ${cx(x1 + w * 0.5)} ${cy(y1 - bowY + j(2))} ${cx(x2 + ov)} ${cy(y1 + j(3))}`,
      `M ${cx(x2 + j(4))} ${cy(y1 - ov)}`,
      `Q ${cx(x2 + bowX + j(5))} ${cy(y1 + h * 0.5)} ${cx(x2 + j(6))} ${cy(y2 + ov)}`,
      `M ${cx(x2 + ov)} ${cy(y2 + j(7))}`,
      `Q ${cx(x1 + w * 0.5)} ${cy(y2 + bowY + j(8))} ${cx(x1 - ov)} ${cy(y2 + j(9))}`,
      `M ${cx(x1 + j(10))} ${cy(y2 + ov)}`,
      `Q ${cx(x1 - bowX + j(11))} ${cy(y1 + h * 0.5)} ${cx(x1 + j(12))} ${cy(y1 - ov)}`
    ].join(" ");
  }

  function unionRects(rects) {
    if (!rects.length) return null;
    let left = rects[0].left;
    let top = rects[0].top;
    let right = rects[0].right;
    let bottom = rects[0].bottom;
    for (let i = 1; i < rects.length; i++) {
      left = Math.min(left, rects[i].left);
      top = Math.min(top, rects[i].top);
      right = Math.max(right, rects[i].right);
      bottom = Math.max(bottom, rects[i].bottom);
    }
    return { left, top, right, bottom, width: right - left, height: bottom - top };
  }

  function overlapArea(a, b) {
    const x = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
    const y = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    return x * y;
  }

  function computeBubblePlacement(targetRects, cardW, cardH, vp) {
    const margin = vp.w <= 820 ? 10 : 16;
    const gap = vp.w <= 820 ? 18 : 26;
    const safeTop = Math.max(margin, getSafeTopInset() + 8);
    const avoid = unionRects(targetRects);

    if (!avoid) {
      return {
        left: clamp(Math.round((vp.w - cardW) / 2), margin, Math.max(margin, vp.w - cardW - margin)),
        top: clamp(Math.round((vp.h - cardH) / 2), safeTop, Math.max(margin, vp.h - cardH - margin))
      };
    }

    const centerX = (avoid.left + avoid.right) / 2;
    const centerY = (avoid.top + avoid.bottom) / 2;
    const candidates = [];

    const makeCand = (side, rawLeft, rawTop) => {
      const left = clamp(rawLeft, margin, Math.max(margin, vp.w - cardW - margin));
      const top = clamp(rawTop, margin, Math.max(margin, vp.h - cardH - margin));
      const box = { left, top, right: left + cardW, bottom: top + cardH };
      let ov = 0;
      for (let i = 0; i < targetRects.length; i++) {
        ov += overlapArea(box, targetRects[i]);
      }
      const fitsClean = rawTop >= margin && rawTop + cardH <= vp.h - margin &&
                        rawLeft >= margin && rawLeft + cardW <= vp.w - margin;
      return { side, left, top, ov, fitsClean };
    };

    if (vp.w <= 820) {
      const horizCenter = (vp.w - cardW) / 2;
      candidates.push(makeCand("bottom", horizCenter, avoid.bottom + gap));
      candidates.push(makeCand("top", horizCenter, avoid.top - cardH - gap));
      // Dernier recours sur téléphone lorsque l'élément occupe presque toute la hauteur
      candidates.push(makeCand("bottom-dock", horizCenter, vp.h - cardH - margin));
    } else {
      candidates.push(makeCand("bottom", centerX - cardW / 2, avoid.bottom + gap));
      candidates.push(makeCand("right", avoid.right + gap, centerY - cardH / 2));
      candidates.push(makeCand("left", avoid.left - cardW - gap, centerY - cardH / 2));
      candidates.push(makeCand("top", centerX - cardW / 2, avoid.top - cardH - gap));
    }

    // Pour un élément dans le bandeau du haut (header), privilégier le placement juste dessous
    if (avoid.bottom <= safeTop + 80) {
      const bIdx = candidates.findIndex(c => c.side === "bottom");
      if (bIdx > 0) {
        const [b] = candidates.splice(bIdx, 1);
        candidates.unshift(b);
      }
    }

    candidates.sort((a, b) => {
      if (a.ov === 0 && b.ov > 0) return -1;
      if (b.ov === 0 && a.ov > 0) return 1;
      if (a.ov !== b.ov) return a.ov - b.ov;
      if (a.fitsClean && !b.fitsClean) return -1;
      if (b.fitsClean && !a.fitsClean) return 1;
      return 0;
    });

    const chosen = candidates[0];
    return {
      left: Math.round(chosen.left),
      top: Math.round(chosen.top),
      side: chosen.side
    };
  }

  function nearestPoints(bubbleBox, targetBox) {
    const bCx = (bubbleBox.left + bubbleBox.right) / 2;
    const bCy = (bubbleBox.top + bubbleBox.bottom) / 2;
    const tCx = (targetBox.left + targetBox.right) / 2;
    const tCy = (targetBox.top + targetBox.bottom) / 2;

    const dx = tCx - bCx;
    const dy = tCy - bCy;
    let start;
    let end;

    if (Math.abs(dx) > Math.abs(dy)) {
      if (dx > 0) {
        start = { x: bubbleBox.right + 4, y: clamp(tCy, bubbleBox.top + 18, bubbleBox.bottom - 18) };
        end = { x: targetBox.left - 5, y: clamp(tCy, targetBox.top + 8, targetBox.bottom - 8) };
      } else {
        start = { x: bubbleBox.left - 4, y: clamp(tCy, bubbleBox.top + 18, bubbleBox.bottom - 18) };
        end = { x: targetBox.right + 5, y: clamp(tCy, targetBox.top + 8, targetBox.bottom - 8) };
      }
    } else {
      if (dy > 0) {
        start = { x: clamp(tCx, bubbleBox.left + 22, bubbleBox.right - 22), y: bubbleBox.bottom + 4 };
        end = { x: clamp(tCx, targetBox.left + 10, targetBox.right - 10), y: targetBox.top - 5 };
      } else {
        start = { x: clamp(tCx, bubbleBox.left + 22, bubbleBox.right - 22), y: bubbleBox.top - 4 };
        end = { x: clamp(tCx, targetBox.left + 10, targetBox.right - 10), y: targetBox.bottom + 5 };
      }
    }

    return { start, end };
  }

  function buildHandArrow(start, end) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 14) return null;

    const nx = -dy / dist;
    const ny = dx / dist;
    const curve = clamp(dist * 0.2, 8, 28) * (dx >= 0 ? -1 : 1);
    const ctrlX = (start.x + end.x) / 2 + nx * curve;
    const ctrlY = (start.y + end.y) / 2 + ny * curve;

    const tx = end.x - ctrlX;
    const ty = end.y - ctrlY;
    const tLen = Math.hypot(tx, ty) || 1;
    const ux = tx / tLen;
    const uy = ty / tLen;
    const headLen = clamp(dist * 0.26, 9, 14);
    const wing = 0.56;

    const ax1 = end.x - headLen * (ux * Math.cos(wing) - uy * Math.sin(wing));
    const ay1 = end.y - headLen * (ux * Math.sin(wing) + uy * Math.cos(wing));
    const ax2 = end.x - headLen * (ux * Math.cos(-wing) - uy * Math.sin(-wing));
    const ay2 = end.y - headLen * (ux * Math.sin(-wing) + uy * Math.cos(-wing));

    const shaft = `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} Q ${ctrlX.toFixed(1)} ${ctrlY.toFixed(1)} ${end.x.toFixed(1)} ${end.y.toFixed(1)}`;
    const head = `M ${ax1.toFixed(1)} ${ay1.toFixed(1)} L ${end.x.toFixed(1)} ${end.y.toFixed(1)} L ${ax2.toFixed(1)} ${ay2.toFixed(1)}`;
    return { shaft, head };
  }

  function renderOverlay(targetRects, bubbleBox) {
    const svg = _dom.svg;
    if (!svg) return;
    const vp = getViewport();
    svg.setAttribute("viewBox", `0 0 ${vp.w} ${vp.h}`);
    svg.setAttribute("preserveAspectRatio", "none");
    svg.setAttribute("width", String(Math.round(vp.w)));
    svg.setAttribute("height", String(Math.round(vp.h)));

    while (svg.firstChild) svg.removeChild(svg.firstChild);

    const defs = createSvgEl("defs");
    const mask = createSvgEl("mask", { id: "guideCutoutMask" });
    mask.appendChild(createSvgEl("rect", { x: 0, y: 0, width: vp.w, height: vp.h, fill: "#FFFFFF" }));
    for (let i = 0; i < targetRects.length; i++) {
      const r = targetRects[i];
      mask.appendChild(createSvgEl("rect", {
        x: r.left.toFixed(1),
        y: r.top.toFixed(1),
        width: r.width.toFixed(1),
        height: r.height.toFixed(1),
        rx: 10,
        ry: 10,
        fill: "#000000"
      }));
    }
    defs.appendChild(mask);
    svg.appendChild(defs);

    svg.appendChild(createSvgEl("rect", {
      x: 0,
      y: 0,
      width: vp.w,
      height: vp.h,
      mask: "url(#guideCutoutMask)",
      class: "guide-dim-rect"
    }));

    for (let i = 0; i < targetRects.length; i++) {
      const r = targetRects[i];
      const pathA = buildSketchRectPath(r, (_step + 1) * 3 + i, vp);
      const pathB = buildSketchRectPath({
        left: r.left - 1,
        top: r.top - 1,
        right: r.right + 1,
        bottom: r.bottom + 1,
        width: r.width + 2,
        height: r.height + 2
      }, (_step + 1) * 11 + i, vp);

      svg.appendChild(createSvgEl("path", { d: pathA, class: "guide-pencil-ring-halo" }));
      svg.appendChild(createSvgEl("path", { d: pathA, class: "guide-pencil-ring" }));
      svg.appendChild(createSvgEl("path", { d: pathB, class: "guide-pencil-ring-soft" }));
    }

    if (targetRects.length > 0 && bubbleBox) {
      let bestTarget = targetRects[0];
      let bestDist = Infinity;
      const bCx = (bubbleBox.left + bubbleBox.right) / 2;
      const bCy = (bubbleBox.top + bubbleBox.bottom) / 2;
      for (let i = 0; i < targetRects.length; i++) {
        const t = targetRects[i];
        const tCx = (t.left + t.right) / 2;
        const tCy = (t.top + t.bottom) / 2;
        const d = Math.hypot(tCx - bCx, tCy - bCy);
        if (d < bestDist) {
          bestDist = d;
          bestTarget = t;
        }
      }

      if (overlapArea(bubbleBox, bestTarget) < 120) {
        const pts = nearestPoints(bubbleBox, bestTarget);
        const arrow = buildHandArrow(pts.start, pts.end);
        if (arrow) {
          svg.appendChild(createSvgEl("path", { d: arrow.shaft, class: "guide-arrow-halo" }));
          svg.appendChild(createSvgEl("path", { d: arrow.head, class: "guide-arrow-halo" }));
          svg.appendChild(createSvgEl("path", { d: arrow.shaft, class: "guide-arrow-stroke" }));
          svg.appendChild(createSvgEl("path", { d: arrow.head, class: "guide-arrow-stroke" }));
        }
      }
    }
  }

  function updateLayout() {
    if (!_open || !_dom.card || !_dom.overlay) return;
    const info = STEPS[_step] || STEPS[0];
    const vp = getViewport();
    const pad = vp.w <= 820 ? 4 : 6;

    const rawTargets = [];
    const primary = getElementRect(info.target);
    if (primary) rawTargets.push(primary);
    if (Array.isArray(info.extraTargets)) {
      for (let i = 0; i < info.extraTargets.length; i++) {
        const ex = getElementRect(info.extraTargets[i]);
        if (ex) rawTargets.push(ex);
      }
    }

    const paddedTargets = rawTargets.map((r) => padRect(r, pad, vp));

    _dom.card.style.left = "0px";
    _dom.card.style.top = "0px";
    _dom.card.style.right = "auto";
    _dom.card.style.bottom = "auto";
    const cardRect = _dom.card.getBoundingClientRect();
    const margin = vp.w <= 820 ? 10 : 16;
    const cardW = Math.min(cardRect.width || 320, vp.w - margin * 2);
    const cardH = Math.min(cardRect.height || 160, vp.h - margin * 2);

    const pos = computeBubblePlacement(paddedTargets, cardW, cardH, vp);
    _dom.card.style.left = `${pos.left}px`;
    _dom.card.style.top = `${pos.top}px`;

    const bubbleBox = {
      left: pos.left,
      top: pos.top,
      right: pos.left + cardW,
      bottom: pos.top + cardH,
      width: cardW,
      height: cardH
    };

    renderOverlay(paddedTargets, bubbleBox);
  }

  function clearSettleTimers() {
    for (let i = 0; i < _settleTimers.length; i++) {
      clearTimeout(_settleTimers[i]);
    }
    _settleTimers = [];
  }

  function scheduleSettlePasses() {
    clearSettleTimers();
    const delays = [120, 280, 460];
    for (let i = 0; i < delays.length; i++) {
      _settleTimers.push(setTimeout(() => {
        if (_open) updateLayout();
      }, delays[i]));
    }
  }

  function scheduleLayout() {
    if (!_open) return;
    if (_rafId) cancelAnimationFrame(_rafId);
    _rafId = requestAnimationFrame(() => {
      _rafId = 0;
      updateLayout();
    });
  }

  function onOrientationChange() {
    scheduleLayout();
    scheduleSettlePasses();
  }

  function trapFocus(e) {
    if (e.key !== "Tab" || !_dom.card) return;
    const focusables = Array.from(_dom.card.querySelectorAll("button:not([disabled])"));
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  function onKeyDown(e) {
    if (!_open) return;
    if (e.key === "Escape") {
      e.preventDefault();
      playUiClick();
      close(true);
    } else if (e.key === "ArrowRight") {
      if (_step < STEPS.length - 1) {
        e.preventDefault();
        playUiClick();
        goToStep(_step + 1);
      }
    } else if (e.key === "ArrowLeft") {
      if (_step > 0) {
        e.preventDefault();
        playUiClick();
        goToStep(_step - 1);
      }
    } else if (e.key === "Tab") {
      trapFocus(e);
    }
  }

  function attachOpenListeners() {
    if (_listenersBound) return;
    _listenersBound = true;
    window.addEventListener("resize", scheduleLayout, { passive: true });
    window.addEventListener("scroll", scheduleLayout, { capture: true, passive: true });
    window.addEventListener("orientationchange", onOrientationChange, { passive: true });
    document.addEventListener("keydown", onKeyDown);
  }

  function detachOpenListeners() {
    if (!_listenersBound) return;
    _listenersBound = false;
    window.removeEventListener("resize", scheduleLayout);
    window.removeEventListener("scroll", scheduleLayout, { capture: true });
    window.removeEventListener("orientationchange", onOrientationChange);
    document.removeEventListener("keydown", onKeyDown);
  }

  function renderStep() {
    if (!_dom.card) return;
    const info = STEPS[_step] || STEPS[0];

    if (isMobileView() && info.mobileTab) {
      switchMobileTab(info.mobileTab);
    }

    if (_dom.progress) _dom.progress.textContent = `${_step + 1} / ${STEPS.length}`;
    if (_dom.title) _dom.title.textContent = info.title;
    if (_dom.body) _dom.body.textContent = info.body;
    if (_dom.prevBtn) _dom.prevBtn.disabled = _step === 0;
    if (_dom.nextBtn) {
      _dom.nextBtn.textContent = _step === STEPS.length - 1 ? "Terminer" : "Suivant";
    }

    ensureTargetVisible(info);
    updateLayout();
    scheduleLayout();
    scheduleSettlePasses();
  }

  function goToStep(index) {
    if (!_open) return;
    const next = clamp(index | 0, 0, STEPS.length - 1);
    if (next === _step) return;
    _step = next;
    renderStep();
  }

  function open(startStep = 0) {
    if (!_dom.card) cacheDom();
    if (!_dom.card || !_dom.overlay) return;
    _lastFocused = document.activeElement;
    _step = clamp(startStep | 0, 0, STEPS.length - 1);
    _open = true;
    _dom.overlay.hidden = false;
    _dom.card.hidden = false;
    document.body.classList.add("guide-tour-open");
    attachOpenListeners();
    renderStep();
    if (_dom.nextBtn && typeof _dom.nextBtn.focus === "function") {
      try {
        _dom.nextBtn.focus({ preventScroll: true });
      } catch (_) {
        _dom.nextBtn.focus();
      }
    }
  }

  function close(persist = true) {
    if (!_dom.card) return;
    _open = false;
    _dom.card.hidden = true;
    if (_dom.overlay) _dom.overlay.hidden = true;
    document.body.classList.remove("guide-tour-open");
    if (_rafId) {
      cancelAnimationFrame(_rafId);
      _rafId = 0;
    }
    clearSettleTimers();
    detachOpenListeners();
    if (persist) markSeen();
    if (_lastFocused && typeof _lastFocused.focus === "function") {
      try {
        _lastFocused.focus({ preventScroll: true });
      } catch (_) {}
      _lastFocused = null;
    }
  }

  function maybeAutoOpen() {
    if (readSeen() || hasShareHash()) return;
    open(0);
  }

  function scheduleAutoOpen() {
    if (readSeen() || hasShareHash()) return;
    const loader = window.STELoader;
    if (loader && typeof loader.isDone === "function" && !loader.isDone()) {
      window.addEventListener("ste:loader-done", () => {
        if (!readSeen() && !hasShareHash()) {
          requestAnimationFrame(() => open(0));
        }
      }, { once: true });
    } else {
      requestAnimationFrame(maybeAutoOpen);
    }
  }

  function cacheDom() {
    const g = (id) => document.getElementById(id);
    _dom = {
      overlay: g("guideOverlay"),
      svg: g("guideOverlaySvg"),
      card: g("guideCard"),
      progress: g("guideProgress"),
      title: g("guideTitle"),
      body: g("guideBody"),
      skipBtn: g("guideSkipBtn"),
      prevBtn: g("guidePrevBtn"),
      nextBtn: g("guideNextBtn"),
      openBtn: g("guideOpenBtn")
    };
  }

  function bindEvents() {
    cacheDom();
    if (_dom.openBtn) {
      _dom.openBtn.addEventListener("click", () => {
        playUiClick();
        open(0);
      });
    }
    if (_dom.skipBtn) {
      _dom.skipBtn.addEventListener("click", () => {
        playUiClick();
        close(true);
      });
    }
    if (_dom.prevBtn) {
      _dom.prevBtn.addEventListener("click", () => {
        if (_step > 0) {
          playUiClick();
          goToStep(_step - 1);
        }
      });
    }
    if (_dom.nextBtn) {
      _dom.nextBtn.addEventListener("click", () => {
        playUiClick();
        if (_step < STEPS.length - 1) {
          goToStep(_step + 1);
        } else {
          close(true);
        }
      });
    }

    scheduleAutoOpen();
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bindEvents);
    else bindEvents();
  }

  window.STEGuide = {
    STEPS,
    SEEN_KEY,
    open,
    close,
    goToStep,
    reposition: scheduleLayout,
    isOpen: () => _open,
    getStep: () => _step
  };
})();
