// Shows the pages someone saved on this phone when there is no internet. It never stores anything by itself.
const SAVED = "seen-saved-pages";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  if (e.request.mode === "navigate" && e.request.method === "GET") e.respondWith(fetch(e.request).catch(() => offline(e.request)));
});

async function offline(request) {
  const cache = await caches.open(SAVED);
  const saved = await cache.match(new URL(request.url).pathname);
  if (saved) return saved;
  const links = await Promise.all((await cache.keys()).map(async (k) => {
    const title = decodeURIComponent((await cache.match(k)).headers.get("X-Seen-Title") || "Saved page").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
    return `<a href="${new URL(k.url).pathname}">${title}</a>`;
  }));
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>No internet</title>
<style>body{margin:0;padding:24px 20px;max-width:560px;margin-inline:auto;color:#101b35;font:16px/1.5 system-ui,sans-serif}h1{font-size:32px;line-height:1.2;margin:0 0 8px}a{display:flex;align-items:center;min-height:56px;padding:8px 20px;margin-top:8px;border-radius:16px;background:#eff2f7;color:inherit;font-weight:700;text-decoration:none}</style>
<h1>No internet</h1><p>${links.length ? "These pages are saved on this phone." : "No pages are saved on this phone. Try again when you are connected."}</p>${links.join("")}</html>`,
    { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } });
}
