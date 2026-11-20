import type { NextConfig } from "next";
const config: NextConfig = {
  distDir: ".next-build",
  poweredByHeader: false,
  allowedDevOrigins: [
    "192.168.18.89",
    "192.168.18.189",
    "localhost",
    "127.0.0.1",
  ],
  images: {
    remotePatterns: [
      {
        protocol: "http",
        hostname: "192.168.18.89",
        port: "3000",
      },
      {
        protocol: "http",
        hostname: "192.168.18.189",
        port: "3000",
      },
      {
        protocol: "http",
        hostname: "localhost",
        port: "3000",
      },
      {
        protocol: "http",
        hostname: "127.0.0.1",
        port: "3000",
      },
    ],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      {
        source: "/pdfs/:path*",
        headers: [
          { key: "Content-Disposition", value: "inline" },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      },
    ];
  },
};

export default config;
