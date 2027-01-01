"use strict";

/* ==========================================================================
   PlatineLab — Service Worker hors ligne (GitHub Pages / sous-dossier relatif)
   Stratégie : réseau d'abord, cache en secours.
   Cache versionné : toute nouvelle version purge automatiquement les anciens.
   Jamais enregistré en protocole file://.
   ========================================================================== */

const CACHE_NAME = "ste-lab-v40";

const PRECACHE_URLS = [
  "./",
  "./index.html",
  "./logo.svg",
  "./assets/logo.webp",
  "./css/fonts.css?v=40",
  "./css/base.css?v=40",
  "./css/desktop.css?v=40",
  "./css/mobile.css?v=40",
  "./js/catalog.js?v=40",
  "./js/theme.js?v=40",
  "./js/sfx.js?v=40",
  "./js/solver.js?v=40",
  "./js/schematic.js?v=40",
  "./js/storage.js?v=40",
  "./js/share.js?v=40",
  "./js/diagnostics.js?v=40",
  "./js/labs-data.js?v=40",
  "./js/labs.js?v=40",
  "./js/measures.js?v=40",
  "./js/report.js?v=40",
  "./js/scope.js?v=40",
  "./js/guide.js?v=40",
  "./js/app.js?v=40"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.protocol !== "http:" && url.protocol !== "https:") return;
  if (url.origin !== self.location.origin) return;

  const fetchOpts = req.mode === "navigate" ? { cache: "no-cache" } : undefined;

  event.respondWith(
    fetch(req, fetchOpts)
      .then((res) => {
        if (res && res.status === 200 && res.type === "basic") {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
        }
        return res;
      })
      .catch(() =>
        caches.match(req).then((cached) => {
          if (cached) return cached;
          if (req.mode === "navigate") {
            return caches.match("./index.html").then((idx) => idx || caches.match("./"));
          }
          return Response.error();
        })
      )
  );
});
