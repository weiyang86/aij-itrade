import environment from "../../scripts/runtime-environment.cjs";

const runtime = environment.loadRuntimeEnvironment();

/** @type {import('next').NextConfig} */
const nextConfig = {
  outputFileTracingRoot: runtime.repositoryRoot,
  turbopack: { root: runtime.repositoryRoot },
  env: { NEXT_PUBLIC_API_URL: runtime.apiUrl }
};

export default nextConfig;
