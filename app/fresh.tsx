'use client';

import { useEffect } from 'react';

const KEY = 'site:reloaded';
const WAIT_MS = 60_000; // a release takes a minute or two to reach every server, so don't reload in a loop
const CHECK_MS = 5 * 60_000;

/**
 * Loads the page again to pick up a new release. A page left open across a release still runs the
 * old code, and the files it would load next are gone. False when it already tried a moment ago.
 */
export function reloadOnce() {
  try {
    const last = Number(sessionStorage.getItem(KEY)) || 0;
    if (Date.now() - last < WAIT_MS) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    return false; // can't remember having tried, so don't risk a loop
  }
  window.location.reload();
  return true;
}

/** Whether an error looks like a file of an older release that is no longer there. */
export const isStale = (error: unknown) =>
  /ChunkLoadError|Loading (CSS )?chunk|Failed to load chunk|dynamically imported module|Importing a module script failed|error loading dynamically/i.test(
    `${(error as Error)?.name} ${(error as Error)?.message}`,
  );

async function newerRelease() {
  const mine = process.env.NEXT_PUBLIC_BUILD;
  if (!mine) return false;
  try {
    const response = await fetch('/api/version', { cache: 'no-store' });
    if (!response.ok) return false;
    const { build } = (await response.json()) as { build?: string };
    return !!build && build !== mine;
  } catch {
    return false;
  }
}

/**
 * Keeps open pages on the current release. A phone catches up when it's picked up again, which is
 * when nobody is in the middle of typing or drawing. Any screen, a TV included, catches up as soon
 * as it fails to load a file that a new release took away.
 */
export function Fresh() {
  useEffect(() => {
    let last = Date.now();
    const onVisible = async () => {
      if (document.hidden || Date.now() - last < CHECK_MS) return;
      last = Date.now();
      if (await newerRelease()) reloadOnce();
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      if (isStale(event.reason)) reloadOnce();
    };
    // A script or style of this site that fails to load: the release it belonged to is gone.
    const onError = (event: Event) => {
      const target = event.target as (HTMLScriptElement & HTMLLinkElement) | null;
      const address = target?.src || target?.href || '';
      if (address.includes('/_next/static/')) newerRelease().then((newer) => newer && reloadOnce());
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('unhandledrejection', onRejection);
    window.addEventListener('error', onError, true);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('unhandledrejection', onRejection);
      window.removeEventListener('error', onError, true);
    };
  }, []);
  return null;
}
