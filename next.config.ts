import withMDX from "@next/mdx";
import type { NextConfig } from "next";
import { buildSecurityHeaders } from "./src/lib/security-headers";

const withMDXConfig = withMDX({
  extension: /\.mdx?$/,
});

/** @type {import('next').NextConfig} */
const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Gói đúng phần cần chạy (server.js + node_modules đã trace) thay vì cả
  // node_modules 1.4 GB — image Docker từ ~1.5 GB xuống ~150-200 MB.
  output: "standalone",
  compiler: {
    emotion: true,
  },
  pageExtensions: ["js", "jsx", "ts", "tsx", "md", "mdx"],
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
  // HSTS / nosniff / Referrer-Policy (D-455 F8) nằm cùng danh sách: src/lib/security-headers.ts.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: buildSecurityHeaders(),
      },
    ];
  },
};

export default withMDXConfig(nextConfig);
