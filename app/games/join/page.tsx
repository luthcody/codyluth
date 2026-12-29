import { Metadata } from 'next';
import Join from './join';

export const metadata: Metadata = {
  title: 'Joining | Cody Luth',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default function JoinPage() {
  return <Join />;
}
