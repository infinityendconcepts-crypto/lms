import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep native / worker-based packages external so tesseract.js can resolve its
  // worker thread and WASM core at runtime on the Node server.
  serverExternalPackages: ["tesseract.js", "sharp"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
