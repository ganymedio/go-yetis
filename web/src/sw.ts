/// <reference lib="webworker" />
import { verifyRelease, type SignedRelease } from "../../packages/freeze/src/release-core.ts";
import publicKeyFile from "../release-public.txt?raw";

const worker = self as unknown as ServiceWorkerGlobalScope;
const CACHE = "go-yetis-signed";
const PUBLIC_KEY = publicKeyFile.trim().toLowerCase();

let updateBlocked = false;
let pendingRefresh: Promise<void> | null = null;

worker.addEventListener("install", (event) => {
  event.waitUntil(
    refreshShared().then(() => {
      worker.skipWaiting();
    }),
  );
});

worker.addEventListener("activate", (event) => {
  event.waitUntil(claimAndReload());
});

worker.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== worker.location.origin) return;
  event.respondWith(route(request, url));
});

worker.addEventListener("message", (event) => {
  const source = event.source as Client | null;
  if (event.data?.type === "status") {
    source?.postMessage({ type: updateBlocked ? "blocked" : "ok" });
    return;
  }
  if (event.data?.type === "check") event.waitUntil(refreshShared());
});

function refreshShared(): Promise<void> {
  pendingRefresh ??= refresh().finally(() => {
    pendingRefresh = null;
  });
  return pendingRefresh;
}

async function claimAndReload(): Promise<void> {
  await worker.clients.claim();
  const pages = await worker.clients.matchAll({ type: "window", includeUncontrolled: true });
  await Promise.all(
    pages.map(async (client) => {
      if (!("navigate" in client)) return;
      const page = client as WindowClient;
      if (new URL(page.url).origin !== worker.location.origin) return;
      await page.navigate(page.url).catch(() => undefined);
    }),
  );
}

async function route(request: Request, url: URL): Promise<Response> {
  // A normal reload checks the signed release before the page is shown.
  if (request.mode === "navigate") await refreshShared();
  const cache = await caches.open(CACHE);
  const cached = await cache.match(url.pathname);
  if (cached) return cached;
  if (request.mode === "navigate") {
    const home = await cache.match("/");
    if (home) return home;
  }
  return fetch(request);
}

async function refresh(): Promise<void> {
  try {
    const raw = await fetchBytes("release.json");
    if (!raw) {
      await blockIfSaved();
      return;
    }
    const saved = await savedRelease();
    if (saved && sameBytes(saved, raw)) return;
    const next = await loadSignedRelease(raw);
    if (!next) {
      await blockIfSaved();
      return;
    }
    await store(next);
    updateBlocked = false;
    await tellClients("ok");
  } catch {
    // A failed download leaves the saved copy in place.
  }
}

async function blockIfSaved(): Promise<void> {
  const cache = await caches.open(CACHE);
  if (await cache.match("/")) {
    updateBlocked = true;
    await tellClients("blocked");
  }
}

async function savedRelease(): Promise<ArrayBuffer | null> {
  const cache = await caches.open(CACHE);
  const cached = await cache.match("/release.json");
  if (!cached) return null;
  return cached.arrayBuffer();
}

function sameBytes(left: ArrayBuffer, right: ArrayBuffer): boolean {
  if (left.byteLength !== right.byteLength) return false;
  const a = new Uint8Array(left);
  const b = new Uint8Array(right);
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return false;
  return true;
}

async function loadSignedRelease(raw: ArrayBuffer): Promise<Map<string, ArrayBuffer> | null> {
  let release: SignedRelease;
  try {
    release = JSON.parse(new TextDecoder().decode(raw)) as SignedRelease;
  } catch {
    return null;
  }
  if (!verifyRelease(release, PUBLIC_KEY)) return null;
  const bodies = new Map<string, ArrayBuffer>([["release.json", raw]]);
  for (const file of release.files) {
    const body = await fetchBytes(file.path);
    if (!body || (await sha256Hex(body)) !== file.sha256.toLowerCase()) return null;
    bodies.set(file.path, body);
  }
  return bodies;
}

async function store(bodies: Map<string, ArrayBuffer>): Promise<void> {
  const cache = await caches.open(CACHE);
  const origin = worker.location.origin;
  for (const request of await cache.keys()) await cache.delete(request);
  for (const [filePath, body] of bodies) {
    const response = new Response(body, { headers: { "content-type": contentType(filePath) } });
    await cache.put(new URL(`/${filePath}`, origin), response.clone());
    if (filePath === "index.html") await cache.put(new URL("/", origin), response);
  }
}

async function fetchBytes(filePath: string): Promise<ArrayBuffer | null> {
  const response = await fetch(new URL(`/${filePath}`, worker.location.origin), { cache: "no-store" });
  if (!response.ok) return null;
  return response.arrayBuffer();
}

async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function tellClients(type: "blocked" | "ok"): Promise<void> {
  const clients = await worker.clients.matchAll({ includeUncontrolled: true });
  for (const client of clients) client.postMessage({ type });
}

function contentType(filePath: string): string {
  if (filePath.endsWith(".html")) return "text/html; charset=utf-8";
  if (filePath.endsWith(".js")) return "text/javascript; charset=utf-8";
  if (filePath.endsWith(".css")) return "text/css; charset=utf-8";
  if (filePath.endsWith(".json") || filePath.endsWith(".webmanifest")) return "application/json";
  if (filePath.endsWith(".wasm")) return "application/wasm";
  if (filePath.endsWith(".svg")) return "image/svg+xml";
  if (filePath.endsWith(".png")) return "image/png";
  if (filePath.endsWith(".woff2")) return "font/woff2";
  if (filePath.endsWith(".woff")) return "font/woff";
  return "application/octet-stream";
}
