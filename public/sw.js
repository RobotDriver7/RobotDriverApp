const CACHE = "huenit-shell-v53";
const SHELL = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/logo.svg",
  "/logo-wordmark.svg",
  "/og.jpg",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/samples/star.svg",
  "/tour-preview-arm-3d.jpg",
  "/samples/demo-square.gcode",
  "/fonts/Inter-Regular.ttf",
  "/fonts/Inter-Medium.ttf",
  "/fonts/Inter-SemiBold.ttf",
  "/fonts/HuenitSans.ttf",
  "/fonts/HuenitSerif.ttf",
  "/fonts/HuenitMono.ttf",
  "/corner-stop.svg",
  "/corner-stop.stl",
  "/camera/bridge.py",
  "/camera/menu.py",
  "/camera/main.py",
  "/camera/stock-main.py",
  "/camera/README.md",
  "/camera/LICENSE-MIT.txt",
  "/k210-model-conversion.md",
  "/models/mobilenet/model.json",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)));
});

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.pathname.startsWith("/download/") || url.pathname.startsWith("/api/")) {
    event.respondWith(fetch(event.request));
    return;
  }
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        return response;
      })
      .catch(() => caches.match(event.request).then((cached) => cached || caches.match("/index.html") || caches.match("/"))),
  );
});
