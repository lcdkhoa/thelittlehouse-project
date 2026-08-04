import withMDX from "@next/mdx";
import type { NextConfig } from "next";
import { buildContentSecurityPolicy } from "./src/lib/csp";

const withMDXConfig = withMDX({
  extension: /\.mdx?$/,
});

/** @type {import('next').NextConfig} */
const nextConfig: NextConfig = {
  reactStrictMode: true,
  compiler: {
    emotion: true,
  },
  pageExtensions: ["js", "jsx", "ts", "tsx", "md", "mdx"],
  // Ensure environment variables are available at build time
  env: {
    DATABASE_URL: process.env.DATABASE_URL,
  },
  // Webpack configuration for TypeORM
  webpack: (config, { isServer }) => {
    if (isServer) {
      config.externals.push("typeorm");
    }
    return config;
  },
  devIndicators: false,
  // CSP tối thiểu — CHỈ frame-src (allowlist nhúng) + frame-ancestors (chặn
  // clickjacking). Xem src/lib/csp.ts trước khi thêm bất kỳ chỉ thị nào.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [{ key: "Content-Security-Policy", value: buildContentSecurityPolicy() }],
      },
    ];
  },
};

export default withMDXConfig(nextConfig);
