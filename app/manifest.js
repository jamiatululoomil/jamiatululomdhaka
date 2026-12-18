export default function manifest() {
  return {
    name: "Jamiatul Ulumil Islamia Dhaka",
    short_name: "JIUD",
    description: "Website for Jamiatul Ulumil Islamia Dhaka",
    id: "/",
    start_url: "/login",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#ffffff",
    theme_color: "#008B45",
    icons: [
      {
        src: "/logo.svg",
        sizes: "192x192",
        type: "image/svg+xml",
        purpose: "any",
      },
      {
        src: "/logo.svg",
        sizes: "512x512",
        type: "image/svg+xml",
        purpose: "any maskable",
      },
    ],
  };
}
