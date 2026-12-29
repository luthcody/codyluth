import nextVitals from 'eslint-config-next/core-web-vitals';
import { defineConfig, globalIgnores } from 'eslint/config';

const config = defineConfig([
  ...nextVitals,
  { rules: { 'react-hooks/set-state-in-effect': 'warn' } },
  globalIgnores(['.next/**', '.open-next/**', '.wrangler/**', 'next-env.d.ts']),
]);

export default config;
