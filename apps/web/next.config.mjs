/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: [
    "@common-thread/schema",
    "@common-thread/fixtures",
    "@common-thread/ui",
    "@common-thread/graph",
    "@common-thread/diff",
  ],
  webpack: (config, { isServer, webpack }) => {
    config.resolve.extensionAlias = {
      ...(config.resolve.extensionAlias ?? {}),
      ".js": [".ts", ".tsx", ".js", ".jsx"],
      ".mjs": [".mts", ".mjs"],
      ".cjs": [".cts", ".cjs"],
    };

    if (!isServer) {
      // @common-thread/schema re-exports FileBackedRepository (server-only) which
      // references node:fs/node:path; stub node:* builtins for browser bundles.
      config.plugins.push(
        new webpack.NormalModuleReplacementPlugin(/^node:/, (resource) => {
          resource.request = resource.request.replace(/^node:/, "");
        }),
      );
      config.resolve.fallback = {
        ...(config.resolve.fallback ?? {}),
        fs: false,
        path: false,
        crypto: false,
      };
    }

    return config;
  },
};

export default nextConfig;
