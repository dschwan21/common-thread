/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: [
    "@common-thread/schema",
    "@common-thread/fixtures",
    "@common-thread/ui",
    "@common-thread/graph",
    "@common-thread/diff"
  ],
};

export default nextConfig;
