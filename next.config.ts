import os from "node:os";
import type { NextConfig } from "next";

function getDynamicDevHosts(): string[] {
  const hosts = new Set<string>(["localhost", "127.0.0.1", "192.168.18.61", "192.168.18.66"]);

  // ตรวจจับ IPv4 ของเครื่องในวง LAN อัตโนมัติ เพื่อไม่ให้ติดบล็อกเวลา IP เครื่องเปลี่ยน
  try {
    const nets = os.networkInterfaces();
    for (const ifaceList of Object.values(nets)) {
      for (const iface of ifaceList || []) {
        if (
          iface &&
          iface.family === "IPv4" &&
          !iface.internal &&
          iface.address
        ) {
          hosts.add(iface.address);
        }
      }
    }
  } catch {
    // ignore network interface errors
  }

  for (const envUrl of [
    process.env.NEXTAUTH_URL,
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.NEXT_PUBLIC_SITE_URL,
  ]) {
    if (!envUrl) continue;
    try {
      const hostname = new URL(envUrl).hostname;
      if (hostname) hosts.add(hostname);
    } catch {
      // ignore invalid URL
    }
  }

  return Array.from(hosts);
}

const dynamicDevHosts = getDynamicDevHosts();

const config: NextConfig = {
  distDir: ".next-build",
  poweredByHeader: false,
  experimental: {
    serverActions: {
      bodySizeLimit: "5gb",
    },
    proxyClientMaxBodySize: "5gb",
  },
  allowedDevOrigins: dynamicDevHosts,
  images: {
    remotePatterns: dynamicDevHosts.map((hostname) => ({
      protocol: "http" as const,
      hostname,
      port: "3000",
    })),
  },
  async rewrites() {
    return [
      {
        source: "/uploads/avatars/:filename",
        destination: "/api/avatars/:filename",
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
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
