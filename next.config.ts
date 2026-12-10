import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Auth-protected pages read cookies on every request, so keep rendering dynamic.
  cacheComponents: false,
  experimental: {
    serverActions: { bodySizeLimit: "10mb" }, // allow photo/PDF uploads of medical records
  },
};

export default nextConfig;
