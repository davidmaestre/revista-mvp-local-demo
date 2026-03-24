import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@repo/magazine-schema", "@repo/docx-parser", "@repo/renderer", "@repo/shared", "@repo/input-validator"]
};

export default nextConfig;
