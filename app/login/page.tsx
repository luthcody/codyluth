import { Metadata } from 'next';
import { clerkIssuer } from '../../lib/accounts';
import { ownerSettings } from '../../lib/games/cloudflare';
import Account from './account';
import Enter from './enter';

export const metadata: Metadata = {
  title: 'Log in | Cody Luth',
  description: "Log in to the site's settings.",
  robots: { index: false, follow: false },
};

// Which Clerk app to log in with comes from the Worker's settings, so it's read on each visit.
export const dynamic = 'force-dynamic';

export default function LoginPage() {
  const { publishableKey } = ownerSettings();
  return (
    <Account publishableKey={clerkIssuer(publishableKey) ? publishableKey : ''}>
      <Enter />
    </Account>
  );
}
