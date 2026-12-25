import type { MetadataRoute } from "next"

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "GCI Portal · Government College Ibadan",
    short_name: "GCI Portal",
    description: "Fees, results, hostel, school store and buttery cards for Government College Ibadan.",
    start_url: "/dashboard?source=pwa",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f7f7f7",
    theme_color: "#002F67",
    categories: ["education", "finance"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Pay fees", url: "/my/fees", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Results", url: "/my/results", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Buttery card", url: "/my/wallet", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  }
}
