import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { ServiceWorker } from "../components/ServiceWorker";
import { Providers } from "./providers";
import "@fontsource/lilita-one";
import "@fontsource/silkscreen/400.css";
import "maplibre-gl/dist/maplibre-gl.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Go Yetis",
  description: "Walk to a public place, prove you are nearby, and catch a Yeti on Sui.",
  applicationName: "Go Yetis",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Go Yetis",
    statusBarStyle: "black-translucent",
  },
  icons: {
    icon: [
      { url: "/favicon.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [{ url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#141c33",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <ServiceWorker />
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
