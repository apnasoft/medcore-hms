/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  devIndicators: false,
  outputFileTracingRoot: process.cwd(),
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  // Ship the seeded SQLite snapshot with the serverless functions so the demo
  // can run on Vercel without an external database.
  outputFileTracingIncludes: {
    "/**": ["./prisma/dev.db"],
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "2mb",
    },
  },
};

export default nextConfig;
