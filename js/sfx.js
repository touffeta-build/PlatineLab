"use strict";

/* ==========================================================================
   PlatineLab / STE-Lab — Petits sons d'interface (Web Audio, < 150 ms)
   Un seul AudioContext partagé, créé uniquement après le premier geste.
   Réglage « Sons » indépendant du buzzer et du bip de continuité.
   ========================================================================== */

(function () {
  const STORAGE_KEY = "ste-lab:sfx:v1";

  let _ctx = null;
  let _noiseBuf = null;
  let _gestureUnlocked = false;
  let _lastSnapMs = 0;
  let _enabled = readEnabled();

  function readEnabled() {
    try {
      const v = window.localStorage ? window.localStorage.getItem(STORAGE_KEY) : null;
      if (v === "0" || v === "false") return false;
      return true;
    } catch (_err) {
      return true;
    }
  }

  function writeEnabled(val) {
    try {
      if (window.localStorage) {
        window.localStorage.setItem(STORAGE_KEY, val ? "1" : "0");
      }
    } catch (_err) {}
  }

  function markGesture() {
    _gestureUnlocked = true;
    if (_ctx && _ctx.state === "suspended") {
      try { _ctx.resume().catch(() => {}); } catch (_err) {}
    }
  }

  function getContext() {
    if (!_gestureUnlocked) return null;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!_ctx) {
      try {
        _ctx = new AC();
      } catch (_err) {
        return null;
      }
    }
    if (_ctx.state === "suspended") {
      try { _ctx.resume().catch(() => {}); } catch (_err) {}
    }
    return _ctx;
  }

  function getNoiseBuffer(ctx) {
    if (_noiseBuf && _noiseBuf.sampleRate === ctx.sampleRate) return _noiseBuf;
    const len = Math.max(1, Math.floor(ctx.sampleRate * 0.14));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    _noiseBuf = buf;
    return buf;
  }

  function playTone(ctx, startTime, duration, freqStart, freqEnd, peakGain, type) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || "sine";
    osc.frequency.setValueAtTime(freqStart, startTime);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), startTime + duration);
    }
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + Math.min(0.008, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.005);
  }

  function playFilteredNoise(ctx, startTime, duration, filterFreq, q, peakGain, filterType) {
    const src = ctx.createBufferSource();
    src.buffer = getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = filterType || "bandpass";
    filter.frequency.setValueAtTime(filterFreq, startTime);
    filter.Q.setValueAtTime(q || 1.2, startTime);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + Math.min(0.004, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(startTime);
    src.stop(startTime + duration + 0.005);
  }

  function play(kind, opt) {
    if (!_enabled || document.hidden) return false;
    const ctx = getContext();
    if (!ctx) return false;

    const t = ctx.currentTime;
    try {
      switch (kind) {
        case "pick":
          // Léger « pop » (~48 ms)
          playTone(ctx, t, 0.048, 300, 540, 0.042, "sine");
          break;
        case "place":
          // « Clac » doux et sec (~75 ms)
          playTone(ctx, t, 0.072, 240, 105, 0.055, "triangle");
          playFilteredNoise(ctx, t, 0.022, 1800, 1.4, 0.032, "bandpass");
          break;
        case "reject": {
          // Ton grave discret (~110 ms)
          const osc = ctx.createOscillator();
          const filt = ctx.createBiquadFilter();
          const gain = ctx.createGain();
          osc.type = "triangle";
          osc.frequency.setValueAtTime(160, t);
          osc.frequency.exponentialRampToValueAtTime(112, t + 0.11);
          filt.type = "lowpass";
          filt.frequency.setValueAtTime(420, t);
          gain.gain.setValueAtTime(0.0001, t);
          gain.gain.linearRampToValueAtTime(0.055, t + 0.01);
          gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
          osc.connect(filt);
          filt.connect(gain);
          gain.connect(ctx.destination);
          osc.start(t);
          osc.stop(t + 0.115);
          break;
        }
        case "rotate":
          // Petit clic net (~34 ms)
          playTone(ctx, t, 0.034, 880, 520, 0.038, "sine");
          playFilteredNoise(ctx, t, 0.014, 2400, 2.0, 0.02, "bandpass");
          break;
        case "remove":
          // Son descendant (~95 ms)
          playTone(ctx, t, 0.095, 430, 185, 0.042, "sine");
          break;
        case "cable":
          // Double « tic » (~86 ms total)
          playTone(ctx, t, 0.028, 1120, 760, 0.04, "triangle");
          playTone(ctx, t + 0.046, 0.036, 1520, 980, 0.046, "triangle");
          break;
        case "switch": {
          // Bascule mécanique (~42 ms)
          const closed = opt !== false;
          playTone(ctx, t, 0.036, closed ? 640 : 510, closed ? 920 : 320, 0.045, "triangle");
          playFilteredNoise(ctx, t, 0.018, closed ? 2600 : 1700, 1.8, 0.028, "bandpass");
          break;
        }
        case "fuse":
          // Fusible grillé : bref « paf » filtré (~130 ms)
          playTone(ctx, t, 0.11, 340, 90, 0.055, "sawtooth");
          playFilteredNoise(ctx, t, 0.125, 1900, 0.85, 0.055, "bandpass");
          break;
        case "snap": {
          // Tout petit « tic » magnétique lors du passage sur un nouvel emplacement (~20 ms, limité à 1 / 65 ms)
          const nowMs = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
          if (nowMs - _lastSnapMs < 65) return false;
          _lastSnapMs = nowMs;
          const jitter = ((Math.random() - 0.5) * 90);
          playTone(ctx, t, 0.02, 1020 + jitter, 680, 0.022, "sine");
          playFilteredNoise(ctx, t, 0.01, 2200, 2.2, 0.012, "bandpass");
          break;
        }
        case "click":
          // Touche d'interface discrète (~24 ms)
          playTone(ctx, t, 0.024, 720, 520, 0.024, "sine");
          break;
        case "flip":
          // Retournement de platine Face A / B (~80 ms)
          playTone(ctx, t, 0.068, 320, 560, 0.036, "triangle");
          playFilteredNoise(ctx, t, 0.045, 1600, 1.1, 0.02, "bandpass");
          break;
        case "undo": {
          // Annuler (descendant) / Rétablir (ascendant) (~56 ms)
          const isRedo = !!opt;
          playTone(ctx, t, 0.026, isRedo ? 460 : 620, isRedo ? 540 : 460, 0.028, "sine");
          playTone(ctx, t + 0.026, 0.03, isRedo ? 620 : 440, isRedo ? 720 : 340, 0.024, "sine");
          break;
        }
        default:
          return false;
      }
      return true;
    } catch (_err) {
      return false;
    }
  }

  function syncButton() {
    const btn = document.getElementById("sfxToggleBtn");
    if (!btn) return;
    btn.classList.toggle("active", _enabled);
    btn.setAttribute("aria-pressed", String(_enabled));
    btn.textContent = _enabled ? "Sons ON" : "Sons OFF";
    btn.title = _enabled
      ? "Couper les petits sons d’interface (indépendant du buzzer et du bip de continuité)"
      : "Activer les petits sons d’interface (indépendant du buzzer et du bip de continuité)";
  }

  function setEnabled(val, silent) {
    _enabled = !!val;
    writeEnabled(_enabled);
    syncButton();
    if (_enabled && !silent) {
      play("switch", true);
    }
  }

  function toggle() {
    setEnabled(!_enabled, false);
  }

  function isEnabled() {
    return _enabled;
  }

  function bindEvents() {
    window.addEventListener("pointerdown", markGesture, { capture: true, passive: true });
    window.addEventListener("keydown", markGesture, { capture: true, passive: true });

    const btn = document.getElementById("sfxToggleBtn");
    if (btn) {
      btn.addEventListener("click", () => {
        markGesture();
        toggle();
      });
    }
    syncButton();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindEvents);
  } else {
    bindEvents();
  }

  window.STESfx = {
    getContext,
    play,
    isEnabled,
    setEnabled,
    toggle
  };
})();
