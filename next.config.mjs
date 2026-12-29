/** @type {import('next').NextConfig} */
const config = {
  // Names this release, so a page left open can tell when a newer one is live (app/fresh.tsx).
  env: { NEXT_PUBLIC_BUILD: String(Date.now()) },

  // Bootstrap still uses older Sass features, which would otherwise fill the build log with warnings.
  sassOptions: { quietDeps: true, silenceDeprecations: ['import', 'global-builtin', 'color-functions', 'if-function'] },

  async redirects() {
    return [
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'codyluth.com' }],
        destination: 'https://www.codyluth.com/:path*',
        permanent: true,
      },
    ];
  },
};

export default config;
