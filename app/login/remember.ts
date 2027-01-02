import { useSyncExternalStore } from 'react';

const KEY = 'site:logged-in';
const CHANGED = 'site:login';

/** Notes on this device whether someone is logged in, so the menu can say so without loading Clerk on every page. It opens nothing. */
export function rememberLogin(loggedIn: boolean) {
  try {
    if (loggedIn) localStorage.setItem(KEY, '1');
    else localStorage.removeItem(KEY);
  } catch {
    return; // the menu just keeps saying "Log in"
  }
  window.dispatchEvent(new Event(CHANGED));
}

function watch(changed: () => void) {
  window.addEventListener(CHANGED, changed);
  window.addEventListener('storage', changed);
  return () => {
    window.removeEventListener(CHANGED, changed);
    window.removeEventListener('storage', changed);
  };
}

const read = () => {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
};

export const useRememberedLogin = () => useSyncExternalStore(watch, read, () => false);
