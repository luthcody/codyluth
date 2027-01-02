import React from 'react';
import { Metadata } from 'next';
import { clerkIssuer } from '../../lib/accounts';
import { ownerSettings } from '../../lib/games/cloudflare';
import Account from '../login/account';
import Settings from './settings';

export const metadata: Metadata = {
  title: 'Settings | Cody Luth',
  description: "The site's settings.",
  robots: { index: false, follow: false },
};

// Which Clerk app to log in with comes from the Worker's settings, so it's read on each visit.
export const dynamic = 'force-dynamic';

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  const { publishableKey } = ownerSettings();
  return (
    <Account publishableKey={clerkIssuer(publishableKey) ? publishableKey : ''}>
      <Settings>{children}</Settings>
    </Account>
  );
}
