// 同じ配信元にある別アプリのキャッシュと区別する
const CACHE_PREFIX = "ulvt-cache:" + self.registration.scope + ":";
const CACHE_NAME = CACHE_PREFIX + "v25";

const FILES_TO_CACHE = [
  "./",
  "./index.html",
  "./manifest.json"
];

// インストール時にアプリを保存
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      const requests = FILES_TO_CACHE.map((path) =>
        new Request(new URL(path, self.registration.scope), { cache: "reload" })
      );
      return cache.addAll(requests);
    }).then(() => self.skipWaiting())
  );
});

// 新しいバージョンに更新
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((names) => {
      return Promise.all(
        names
          .filter((name) =>
            name !== CACHE_NAME &&
            name.startsWith(CACHE_PREFIX) &&
            /^v\d+$/.test(name.slice(CACHE_PREFIX.length))
          )
          .map((name) => caches.delete(name))
      );
    }).then(() => self.clients.claim())
  );
});

// 通信できない場合は保存済みファイルを使用
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request).catch(() => {
        const indexUrl = new URL("./index.html", self.registration.scope).href;
        return caches.match(indexUrl, { cacheName: CACHE_NAME });
      })
    );
    return;
  }

  event.respondWith(
    caches.match(event.request, { cacheName: CACHE_NAME }).then((cached) => {
      return cached || fetch(event.request);
    })
  );
});
