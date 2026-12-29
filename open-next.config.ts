import { defineCloudflareConfig } from '@opennextjs/cloudflare';
import staticAssetsIncrementalCache from '@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache';

const config = {
  // Serve pages as they were built, instead of rendering them again for each visit. This keeps
  // processing time down, which Cloudflare's free plan limits.
  ...defineCloudflareConfig({ incrementalCache: staticAssetsIncrementalCache, enableCacheInterception: true }),
  buildCommand: 'npx next build', // "npm run build" runs OpenNext, so it can't be used here
};

export default config;
