"use strict";

/* ==========================================================================
   STE-Lab — Service Worker hors ligne (GitHub Pages / sous-dossier relatif)
   Stratégie : réseau d'abord, cache en secours.
   Cache versionné : toute nouvelle version purge automatiquement les anciens.
   Jamais enregistré en protocole file://.
   ========================================================================== */

const CACHE_NAME = "ste-lab-v33";

const PRECACHE_URLS = [
  "./",
  "./index.html",
  "./assets/logo.webp",
  "./css/fonts.css?v=33",
  "./css/base.css?v=33",
  "./css/desktop.css?v=33",
  "./css/mobile.css?v=33",
  "./js/catalog.js?v=33",
  "./js/theme.js?v=33",
  "./js/sfx.js?v=33",
  "./js/solver.js?v=33",
  "./js/schematic.js?v=33",
  "./js/storage.js?v=33",
  "./js/share.js?v=33",
  "./js/diagnostics.js?v=33",
  "./js/labs-data.js?v=33",
  "./js/labs.js?v=33",
  "./js/measures.js?v=33",
  "./js/report.js?v=33",
  "./js/scope.js?v=33",
  "./js/guide.js?v=33",
  "./js/app.js?v=33"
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
