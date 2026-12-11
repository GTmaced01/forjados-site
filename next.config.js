/** @type {import('next').NextConfig} */
const canonicalHost = 'forjados-site-theta.vercel.app';

const nextConfig = {
  async redirects() {
    return [
      'forjados-site-medeiros-dev1.vercel.app',
      'forjados-site-git-main-medeiros-dev1.vercel.app',
    ].map((host) => ({
      source: '/:path*',
      has: [{ type: 'host', value: host }],
      destination: `https://${canonicalHost}/:path*`,
      permanent: true,
    }));
  },
};

module.exports = nextConfig;
