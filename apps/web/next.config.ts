import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Публичный адрес страницы автора crevo.uz/@handle обслуживает маршрут /c/[handle].
  async rewrites() {
    return [{ source: '/@:handle', destination: '/c/:handle' }];
  },
};

export default nextConfig;
