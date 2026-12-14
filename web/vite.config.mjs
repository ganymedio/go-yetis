import fs from "node:fs";
import { createRequire } from "node:module";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { contentSecurityPolicy } from "./csp.mjs";

const requireFromWalrus = createRequire(new URL("./node_modules/@mysten/walrus/package.json", import.meta.url));
const walrusWasm = requireFromWalrus.resolve("@mysten/walrus-wasm/web/walrus_wasm_bg.wasm");

const documentHeaders = {
  "Content-Security-Policy": contentSecurityPolicy,
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "Permissions-Policy": "geolocation=(self), camera=(self)",
  "Cache-Control": "no-cache",
};

function readObjectId(path) {
  if (!fs.existsSync(path)) return undefined;
  try {
    const parsed = JSON.parse(fs.readFileSync(path, "utf8"));
    const objectId = parsed.object_id ?? parsed.objectId;
    return typeof objectId === "string" && objectId.startsWith("0x") ? objectId : undefined;
  } catch {
    return undefined;
  }
}

function walrusWasmFile() {
  const serve = (req, res, next) => {
    const path = req.url?.split("?")[0];
    if (path !== "/walrus_wasm_bg.wasm") return next();
    res.setHeader("content-type", "application/wasm");
    fs.createReadStream(walrusWasm).pipe(res);
  };
  return {
    name: "walrus-wasm-file",
    configureServer(server) {
      server.middlewares.use(serve);
    },
    configurePreviewServer(server) {
      server.middlewares.use(serve);
    },
    closeBundle() {
      fs.copyFileSync(walrusWasm, "out/walrus_wasm_bg.wasm");
    },
  };
}

function walrusSite() {
  let objectId;
  return {
    name: "walrus-site",
    buildStart() {
      objectId = readObjectId("ws-resources.json") ?? readObjectId("out/ws-resources.json");
    },
    closeBundle() {
      const config = {
        routes: { "/*": "/index.html" },
        headers: {
          "/*": documentHeaders,
          "/index.html": documentHeaders,
          "/sw.js": { "Cache-Control": "no-cache" },
        },
      };
      if (objectId) config.object_id = objectId;
      fs.writeFileSync("out/ws-resources.json", `${JSON.stringify(config, null, 2)}\n`);
    },
  };
}

export default defineConfig({
  envPrefix: "NEXT_PUBLIC_",
  plugins: [react(), walrusWasmFile(), walrusSite()],
  build: {
    outDir: "out",
    emptyOutDir: true,
  },
  server: {
    port: 3000,
    headers: documentHeaders,
  },
  preview: {
    port: 3000,
    headers: documentHeaders,
  },
});
