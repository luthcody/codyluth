import { Metadata } from 'next';
import Games from './games';

export const metadata: Metadata = {
  title: 'Games | Cody Luth',
  description: 'Games to play together.',
  robots: { index: false, follow: false },
};

export default function GamesPage() {
  return <Games />;
}
