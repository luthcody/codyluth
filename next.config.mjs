/** @type {import('next').NextConfig} */
const config = {
  // Bootstrap still uses older Sass features, which would otherwise fill the build log with warnings.
  sassOptions: { quietDeps: true, silenceDeprecations: ['import', 'global-builtin', 'color-functions', 'if-function'] },
};

export default config;
