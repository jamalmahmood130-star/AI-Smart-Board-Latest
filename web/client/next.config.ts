import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  agentRules: false,
  experimental: { agentUpgrade: false },
  async rewrites() {
    const upstream = process.env.SMART_BOARD_API ?? "http://127.0.0.1:8000";
    return [{ source: "/api/:path*", destination: upstream + "/api/:path*" }];
  },
};
export default config;
