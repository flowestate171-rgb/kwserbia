import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  serverExternalPackages: ["@react-pdf/renderer", "sharp"],
  // The PDF route reads these fonts from disk; make sure they ship with the deployment.
  outputFileTracingIncludes: { "/api/searches/[id]/pdf": ["./src/assets/fonts/**"] },
  partialPrefetching: true,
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
