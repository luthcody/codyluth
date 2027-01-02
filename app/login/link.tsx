'use client';

import Link from 'next/link';
import { useRememberedLogin } from './remember';

/** "Log in" in the site's menu, or "Settings" on a device where someone already has. */
export default function LoginLink({ className }: { className: string }) {
  return useRememberedLogin() ? (
    <Link href="/settings/games" className={className}>
      Settings
    </Link>
  ) : (
    <Link href="/login" className={className}>
      Log in
    </Link>
  );
}
