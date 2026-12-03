/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    serverComponentsExternalPackages: ["sharp", "mongoose", "pino", "pdf-lib"],
  },
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
