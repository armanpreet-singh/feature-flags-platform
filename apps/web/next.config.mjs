import { fileURLToPath } from "node:url";
import path from "node:path";

/** @type {import("next").NextConfig} */
const nextConfig = {
  output: "standalone",
  outputFileTracingRoot: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.."),
  transpilePackages: ["@feature-flags/contracts"],
};

export default nextConfig;
