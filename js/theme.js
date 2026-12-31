"use strict";

/* ==========================================================================
   PlatineLab / STE-Lab — Mode sombre « cahier de nuit »
   Suit prefers-color-scheme au premier passage, puis mémorise le choix.
   Le script inline dans <head> applique data-theme avant le premier rendu.
   ========================================================================== */

(function () {
  const STORAGE_KEY = "ste-lab:theme:v1";

  const SUN_SVG =
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<circle cx="12" cy="12" r="4"/>' +
    '<line x1="12" y1="2" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="22"/>' +
    '<line x1="4.93" y1="4.93" x2="7.05" y2="7.05"/><line x1="16.95" y1="16.95" x2="19.07" y2="19.07"/>' +
    '<line x1="2" y1="12" x2="5" y2="12"/><line x1="19" y1="12" x2="22" y2="12"/>' +
    '<line x1="4.93" y1="19.07" x2="7.05" y2="16.95"/><line x1="16.95" y1="7.05" x2="19.07" y2="4.93"/>' +
    '</svg>';

  const MOON_SVG =
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>' +
    '</svg>';

  function readSavedTheme() {
    try {
      const v = window.localStorage ? window.localStorage.getItem(STORAGE_KEY) : null;
      return v === "dark" || v === "light" ? v : null;
    } catch (_err) {
      return null;
    }
  }

  function saveTheme(theme) {
    try {
      if (window.localStorage) {
        window.localStorage.setItem(STORAGE_KEY, theme);
      }
    } catch (_err) {}
  }

  function systemPrefersDark() {
    return !!(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
  }

  function isDark() {
    return document.documentElement.getAttribute("data-theme") === "dark";
  }

  function syncButton() {
    const btn = document.getElementById("themeToggleBtn");
    if (!btn) return;
    const dark = isDark();
    btn.setAttribute("aria-pressed", String(dark));
    btn.setAttribute("aria-label", dark ? "Passer en mode clair" : "Passer en mode sombre");
    btn.title = dark ? "Revenir au cahier clair" : "Passer au mode sombre « cahier de nuit »";
    btn.innerHTML = dark ? (SUN_SVG + "<span>Jour</span>") : (MOON_SVG + "<span>Nuit</span>");
  }

  function applyTheme(theme, persist) {
    const dark = theme === "dark";
    if (dark) {
      document.documentElement.setAttribute("data-theme", "dark");
    } else {
      document.documentElement.removeAttribute("data-theme");
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute("content", dark ? "#16181F" : "#F8F6F0");
    if (persist) saveTheme(dark ? "dark" : "light");
    syncButton();
    if (window.STEScope && typeof window.STEScope.invalidateTheme === "function") {
      window.STEScope.invalidateTheme();
    }
    if (window.STESchematic && typeof window.STESchematic.render === "function") {
      window.STESchematic.render();
    }
  }

  function toggle() {
    const next = isDark() ? "light" : "dark";
    applyTheme(next, true);
    if (window.STESfx && typeof window.STESfx.play === "function") {
      window.STESfx.play("switch", next === "dark");
    }
  }

  function bindEvents() {
    const btn = document.getElementById("themeToggleBtn");
    if (btn) btn.addEventListener("click", toggle);
    syncButton();

    if (window.matchMedia) {
      const mq = window.matchMedia("(prefers-color-scheme: dark)");
      const onChange = (e) => {
        if (readSavedTheme() === null) {
          applyTheme(e.matches ? "dark" : "light", false);
        }
      };
      if (typeof mq.addEventListener === "function") mq.addEventListener("change", onChange);
      else if (typeof mq.addListener === "function") mq.addListener(onChange);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindEvents);
  } else {
    bindEvents();
  }

  window.STETheme = {
    isDark,
    setTheme: (t) => applyTheme(t === "dark" ? "dark" : "light", true),
    toggle
  };
})();
