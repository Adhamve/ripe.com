import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Playbook document uploads (up to 15 MB each, several at once).
    serverActions: { bodySizeLimit: "40mb" },
  },
  // PDF text extraction ships its own worker; keep it out of the server bundle.
  serverExternalPackages: ["unpdf"],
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
