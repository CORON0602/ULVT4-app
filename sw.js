// 同じ配信元にある別アプリのキャッシュと区別する
const CACHE_PREFIX = "ulvt-cache:" + self.registration.scope + ":";
const RELEASE = "v41";
const CACHE_NAME = CACHE_PREFIX + RELEASE;
const SCOPE = self.registration.scope;
const INDEX_URL = new URL("./index.html", SCOPE).href;

const FILES_TO_CACHE = [
  "./",
  "./index.html",
  "./manifest.json"
];

// インストール時にアプリを保存
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      const requests = FILES_TO_CACHE.map((path) =>
        new Request(new URL(path, SCOPE), { cache: "reload" })
      );
      await cache.addAll(requests);
      const marker = '<meta name="ulvt-release" content="' + RELEASE + '">';
      for (const url of [SCOPE, INDEX_URL]) {
        const page = await cache.match(url);
        if (!page || !(await page.text()).includes(marker)) {
          throw new Error("ULVTの画面とService Workerの配信版が一致しません。");
        }
      }
    })
  );
});

function isAppPage(url) {
  return url.origin === new URL(SCOPE).origin &&
    (url.origin + url.pathname === SCOPE || url.origin + url.pathname === INDEX_URL);
}

self.addEventListener("message", (event) => {
  const type = event.data?.type;
  const client = event.source;
  const port = event.ports[0];
  if (!port || !client || client.type !== "window" ||
      event.origin !== new URL(SCOPE).origin || !isAppPage(new URL(client.url))) return;

  if (type === "ULVT_GET_VERSION") {
    port.postMessage({ release: RELEASE });
  } else if (type === "ULVT_APPROVE_UPDATE" || type === "ULVT_RESET_CHECK") {
    event.waitUntil((async () => {
      try {
        const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
        if (!windows.some((window) => window.id === client.id) ||
            windows.some((window) => window.id !== client.id && window.url.startsWith(SCOPE))) {
          port.postMessage({ error: "別のULVT画面を閉じてから操作してください。" });
          return;
        }
        if (type === "ULVT_APPROVE_UPDATE") await self.skipWaiting();
        port.postMessage({ release: RELEASE });
      } catch {
        port.postMessage({ error: "Service Workerの切り替えを開始できませんでした。" });
      }
    })());
  }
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
    const url = new URL(event.request.url);
    // 承認した画面の再起動では、有効化済みの版をそのまま開く
    if (isAppPage(url) && url.searchParams.get("ulvt-release") === RELEASE) {
      event.respondWith(caches.match(INDEX_URL, { cacheName: CACHE_NAME }).then((cached) =>
        cached || fetch(event.request)
      ));
      return;
    }
    event.respondWith(
      fetch(event.request).catch(() => {
        return caches.match(INDEX_URL, { cacheName: CACHE_NAME });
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
