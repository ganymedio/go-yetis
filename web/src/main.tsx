import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Providers } from "./app/providers";
import { Game } from "./components/Game";
import "@fontsource/lilita-one";
import "@fontsource/silkscreen/400.css";
import "maplibre-gl/dist/maplibre-gl.css";
import "./app/globals.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing root");

createRoot(root).render(
  <StrictMode>
    <Providers>
      <Game />
    </Providers>
  </StrictMode>,
);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController) window.location.reload();
  });
  navigator.serviceWorker.register("/sw.js").catch(() => {
    // The page still works when a portal already owns the service worker.
  });
}
