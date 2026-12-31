import { Metadata } from 'next';
import { ownerSettings } from '../../lib/games/cloudflare';
import { clerkIssuer } from '../../lib/games/owner';
import Owner from './owner';

export const metadata: Metadata = {
  title: 'Owner | Cody Luth',
  description: 'Turn the family games on and off.',
  robots: { index: false, follow: false },
};

// Which Clerk app to sign in with comes from the Worker's settings, so it's read on each visit.
export const dynamic = 'force-dynamic';

export default function OwnerPage() {
  const { publishableKey } = ownerSettings();
  return <Owner publishableKey={clerkIssuer(publishableKey) ? publishableKey : ''} />;
}
