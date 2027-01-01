import path from "node:path";

import { createMDX } from "fumadocs-mdx/next";

// A fully static site served under /docs by the APIGate Worker (docs/developer-docs.md): `next build` writes out/,
// scripts copy it into ../backend/public/docs/ for the release build.
/** @type {import('next').NextConfig} */
const config = {
  output: "export",
  basePath: "/docs",
  trailingSlash: true,
  images: { unoptimized: true },
  reactStrictMode: true,
  turbopack: { root: path.resolve(import.meta.dirname, "..") },
};

export default createMDX()(config);
