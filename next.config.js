/** @type {import('next').NextConfig} */
const canonicalHost = 'forjados-site-theta.vercel.app';

if (process.env.VERCEL_ENV === 'production') throw new Error('A demonstração fictícia jamais pode ser publicada em produção.');
const nextConfig = {
  env: {NEXT_PUBLIC_SUPABASE_URL:'https://preview.invalid', NEXT_PUBLIC_SUPABASE_ANON_KEY:'demo-only-not-a-key', NEXT_PUBLIC_SITE_URL:'https://preview.invalid'},
  poweredByHeader: false,
  async headers() {
    return [
      { source: '/:path*', headers: [
        { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Referrer-Policy', value: 'no-referrer' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
        { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
      ] },
      { source: '/admin/:path*', headers: [
        { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' },
      ] },
      { source: '/equipe', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' }] },
      { source: '/pagamento', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' }] },
      { source: '/confirmacao', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' }] },
      { source: '/inscricaoequipe', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' }] },
    ];
  },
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
