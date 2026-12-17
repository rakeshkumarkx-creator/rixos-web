import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  basePath: '/portal',
  transpilePackages: ['@rixos/shared-config', '@rixos/shared-types'],
};

export default nextConfig;
