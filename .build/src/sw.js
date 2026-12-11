const C = "physioplus-__VERSION__";
const CORE = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./icon-maskable-512.png", "./fonts/Geist-Variable.woff2", "./fonts/GeistMono-Variable.woff2", "./exercices.js", "./lib/jspdf.umd.min.js", "./lib/qrcode.js", "./lib/pdf-fonts.js"];
self.addEventListener("install", e => { e.waitUntil(caches.open(C).then(c => c.addAll(CORE))); self.skipWaiting(); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const r = e.request; const u = new URL(r.url); if (r.method !== "GET" || u.origin !== location.origin || u.pathname.includes("/videos/")) return;
  e.respondWith(fetch(r).then(res => { if (res.ok) { const cp = res.clone(); caches.open(C).then(c => c.put(r, cp)); } return res; })
    .catch(() => caches.match(r).then(m => m || (r.mode === "navigate" ? caches.match("./index.html") : Response.error()))));
});
