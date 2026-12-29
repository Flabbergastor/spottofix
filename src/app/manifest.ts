import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "SpotToFix | Local Issue Reporting & Routing",
    short_name: "SpotToFix",
    description:
      "Snap a photo and pin a local street, park, or utility issue anywhere in the US. SpotToFix matches the right local office and tracks neighbor confirmations.",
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
