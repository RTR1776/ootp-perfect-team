import type { NextConfig } from "next";
import path from "path";

const config: NextConfig = {
  // Claude's sandbox cannot delete inside .next, so a build from there goes
  // to a fresh directory: NEXT_DIST_DIR=.next-check npx next build
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  // Dev-only badge; bottom-left sat on top of the sidebar footer.
  devIndicators: { position: "bottom-right" },
  // Pin the workspace root to this app dir; multiple lockfiles exist above it.
  turbopack: {
    root: path.resolve(__dirname),
  },
  // The solver behind Optimise, the weekly board check and the best league team finds its own .wasm next to itself (src/lib/highs-load.ts).
  serverExternalPackages: ["highs"],
  outputFileTracingIncludes: {
    "/api/model": ["./node_modules/highs/build/highs.wasm"],
    "/api/league-card/scan": ["./node_modules/highs/build/highs.wasm"],
  },
  // Old v1 routes (retired 2026-08-27) land on the builder. /draft is not one
  // of them any more: the Draft Board (141da61) lives there.
  async redirects() {
    return ["/tournaments", "/lineup", "/roster", "/lab"].map((source) => ({
      source,
      destination: "/build",
      permanent: false,
    })).concat([{ source: "/card/:path*", destination: "/build", permanent: false }]);
  },
};

export default config;
