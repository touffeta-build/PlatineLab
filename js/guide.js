"use strict";

/* ==========================================================================
   STE-Lab — Guide première visite en 3 étapes (Cahier 5/5)
   - Poser · Câbler · Mesurer
   - Non bloquant, passable à tout moment, accessible au clavier
   - Peut être revu depuis « Outils » (bouton #guideOpenBtn)
   ========================================================================== */

(function () {
  const SEEN_KEY = "ste_lab_guide_seen_v1";

  const STEPS = [
    {
      title: "1. Poser un module",
      body: "Choisissez un composant (par exemple Lampe 6 V) dans Modules STE, puis touchez une case verte sur la platine pour le poser.",
      highlight: ".library-panel"
    },
    {
      title: "2. Câbler le circuit",
      body: "Touchez une borne d’instrument (+V rouge ou GND noir) puis un plot sur la platine pour tirer un cordon. Cliquez sur un cordon pour le retirer.",
      highlight: "#psuCard .jacks-row"
    },
    {
      title: "3. Mesurer & observer",
      body: "Vérifiez que l’alimentation est sur ON : la lampe s’allume et le multimètre affiche les valeurs réelle et idéale.",
      highlight: "#dmmCard"
    }
  ];

  let _step = 0;
  let _open = false;
  let _highlightedEl = null;
  let _dom = {};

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

  function clearHighlight() {
    if (_highlightedEl) {
      _highlightedEl.classList.remove("guide-focus-ring");
      _highlightedEl = null;
    }
  }

  function applyHighlight(selector) {
    clearHighlight();
    if (!selector || typeof document.querySelector !== "function") return;
    const el = document.querySelector(selector);
    if (el) {
      el.classList.add("guide-focus-ring");
      _highlightedEl = el;
    }
  }

  function renderStep() {
    if (!_dom.card) return;
    const info = STEPS[_step] || STEPS[0];
    if (_dom.progress) _dom.progress.textContent = `Étape ${_step + 1} / ${STEPS.length}`;
    if (_dom.title) _dom.title.textContent = info.title;
    if (_dom.body) _dom.body.textContent = info.body;
    if (_dom.prevBtn) _dom.prevBtn.disabled = _step === 0;
    if (_dom.nextBtn) {
      const isLast = _step === STEPS.length - 1;
      _dom.nextBtn.textContent = isLast ? "Terminer" : "Suivant";
    }
    if (_dom.dots) {
      const dots = _dom.dots.querySelectorAll(".guide-dot");
      for (let i = 0; i < dots.length; i++) {
        dots[i].classList.toggle("is-current", i === _step);
        dots[i].setAttribute("aria-current", i === _step ? "step" : "false");
      }
    }
    applyHighlight(info.highlight);
  }

  function open(startStep = 0) {
    if (!_dom.card) cacheDom();
    if (!_dom.card) return;
    _step = Math.max(0, Math.min(STEPS.length - 1, startStep | 0));
    _open = true;
    _dom.card.hidden = false;
    renderStep();
    if (_dom.nextBtn && typeof _dom.nextBtn.focus === "function") {
      _dom.nextBtn.focus({ preventScroll: true });
    }
  }

  function close(persist = true) {
    if (!_dom.card) return;
    _open = false;
    _dom.card.hidden = true;
    clearHighlight();
    if (persist) markSeen();
  }

  function cacheDom() {
    const g = (id) => document.getElementById(id);
    _dom = {
      card: g("guideCard"),
      progress: g("guideProgress"),
      title: g("guideTitle"),
      body: g("guideBody"),
      dots: g("guideDots"),
      skipBtn: g("guideSkipBtn"),
      prevBtn: g("guidePrevBtn"),
      nextBtn: g("guideNextBtn"),
      openBtn: g("guideOpenBtn")
    };
  }

  function bindEvents() {
    cacheDom();
    if (_dom.openBtn) {
      _dom.openBtn.addEventListener("click", () => open(0));
    }
    if (_dom.skipBtn) {
      _dom.skipBtn.addEventListener("click", () => close(true));
    }
    if (_dom.prevBtn) {
      _dom.prevBtn.addEventListener("click", () => {
        if (_step > 0) {
          _step -= 1;
          renderStep();
        }
      });
    }
    if (_dom.nextBtn) {
      _dom.nextBtn.addEventListener("click", () => {
        if (_step < STEPS.length - 1) {
          _step += 1;
          renderStep();
        } else {
          close(true);
        }
      });
    }
    document.addEventListener("keydown", (e) => {
      if (_open && e.key === "Escape") {
        e.preventDefault();
        close(true);
      }
    });

    if (!readSeen()) {
      open(0);
    }
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bindEvents);
    else bindEvents();
  }

  window.STEGuide = {
    STEPS,
    open,
    close,
    isOpen: () => _open,
    getStep: () => _step
  };
})();
