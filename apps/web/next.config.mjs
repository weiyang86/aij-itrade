import environment from "../../scripts/runtime-environment.cjs";

const runtime = environment.loadRuntimeEnvironment();
const sourceRoot = environment.repositoryRoot;
const isolatedDistDir = process.env.AIJ_NEXT_DIST_DIR;
if (isolatedDistDir !== undefined && !/^\.next-[a-z0-9-]{1,32}$/.test(isolatedDistDir)) throw new Error("AIJ_NEXT_DIST_DIR must be a local isolated .next-* directory");

/** @type {import('next').NextConfig} */
const nextConfig = {
  ...(isolatedDistDir ? { distDir: isolatedDistDir } : {}),
  outputFileTracingRoot: sourceRoot,
  turbopack: { root: sourceRoot },
  env: { NEXT_PUBLIC_API_URL: runtime.apiUrl, AIJ_API_SERVICE: runtime.serviceId }
};

export default nextConfig;
