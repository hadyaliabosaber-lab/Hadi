/* خدمة العمل دون اتصال — شرح الآجرومية */
const CACHE = "ajurrumiyya-v1";

const ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./assets/css/style.css",
  "./assets/js/data-00-front.js",
  "./assets/js/data-01-kalam.js",
  "./assets/js/data-02-murab-bat.js",
  "./assets/js/data-03-marfu-at.js",
  "./assets/js/data-04-mansubat.js",
  "./assets/js/data-05-makhfudat.js",
  "./assets/js/book.js",
  "./assets/js/app.js",
  "./assets/fonts/amiri.woff2",
  "./assets/fonts/amiri-bold.woff2",
  "./assets/fonts/amiri-harakat.woff2",
  "./assets/fonts/amiri-harakat-bold.woff2",
  "./assets/fonts/arefruqaa.woff2",
  "./assets/fonts/arefruqaa-bold.woff2",
  "./assets/fonts/arefruqaa-harakat.woff2",
  "./assets/fonts/arefruqaa-harakat-bold.woff2",
  "./assets/img/cover-front.jpg",
  "./assets/img/cover-back.jpg",
  "./assets/img/page-frame.jpg",
  "./assets/img/icon.svg",
  "./assets/img/icon-192.png",
  "./assets/img/icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match("./index.html"));
    })
  );
});
