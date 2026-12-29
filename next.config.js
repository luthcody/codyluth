/** @type {import('next').NextConfig} */
module.exports = {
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
