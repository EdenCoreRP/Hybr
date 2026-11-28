import path from "node:path";
import type { NextConfig } from "next";

const backend = (process.env.BACKEND_INTERNAL_URL ?? "http://127.0.0.1:4000").replace(/\/$/, "");
const repoRoot = path.resolve(process.cwd(), "..");

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  output: "standalone",
  outputFileTracingRoot: repoRoot,
  turbopack: { root: repoRoot },
  // The browser only ever talks to this origin. In a deployment the platform routes /api to the
  // backend service before a request reaches Next, so this rewrite only exists for `next dev`,
  // where nothing else proxies the API.
  async rewrites() {
    if (process.env.NODE_ENV === "production") return [];
    return [{ source: "/api/:path*", destination: `${backend}/api/:path*` }];
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default config;
