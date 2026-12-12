import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: [
    process.env.REPLIT_DEV_DOMAIN ?? "localhost",
    "*.replit.dev",
    "*.spock.replit.dev",
    "127.0.0.1",
  ],
  images: {
    unoptimized: true,
  },
  experimental: {
    serverActions: { bodySizeLimit: "5mb" },
  },
};

export default nextConfig;
