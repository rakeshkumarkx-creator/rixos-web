import path from 'path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  basePath: '/portal',
  outputFileTracingRoot: path.join(__dirname, '../..'),
  transpilePackages: ['@rixos/shared-config', '@rixos/shared-types'],
};

export default nextConfig;
