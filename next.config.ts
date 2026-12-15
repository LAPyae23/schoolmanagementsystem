import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every page here is per-user and reads the session cookie, so the app
  // renders dynamically and does not use Cache Components.
  cacheComponents: false,
  serverExternalPackages: ["@electric-sql/pglite"],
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
