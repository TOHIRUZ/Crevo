import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Адрес crevo.uz/@handle и язык интерфейса обрабатывает src/proxy.ts.
};

export default nextConfig;
