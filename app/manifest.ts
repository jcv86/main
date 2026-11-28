import type { MetadataRoute } from "next"

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Despega Tu Carrera",
    short_name: "DTC",
    description:
      "Retoma tu recorrido, tus informes y tu práctica de entrevistas en Despega Tu Carrera.",
    id: "/",
    scope: "/",
    start_url: "/despega/recorrido",
    display: "standalone",
    background_color: "#080B14",
    theme_color: "#080B14",
    icons: [
      {
        src: "/pwa/dtc-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/pwa/dtc-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/pwa/dtc-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/pwa/dtc-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
    ],
    categories: ["education", "productivity", "business"],
    lang: "es-CL",
    dir: "ltr",
  }
}
