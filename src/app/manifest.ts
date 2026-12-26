import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "CivicRoute | Civic Issue Triage & Jurisdiction Routing",
    short_name: "CivicRoute",
    description:
      "Photo-to-jurisdiction civic reporting anchored on Cumming and Forsyth County using PostGIS boundaries, Gemini 2.5 Flash vision, and pgvector policy routing.",
    start_url: "/",
    display: "standalone",
    background_color: "#F7F5F0",
    theme_color: "#145A46",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
