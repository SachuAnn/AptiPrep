import type { NextConfig } from 'next';

const config: NextConfig = {
  basePath: '/welcome',
  output: 'export',
  trailingSlash: true,
  skipTrailingSlashRedirect: true,
  devIndicators: false,
};

export default config;
