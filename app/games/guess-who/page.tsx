import { Suspense } from 'react';
import { Metadata } from 'next';
import GuessWho from './guess-who';

export const metadata: Metadata = {
  title: 'Family Guess Who | Cody Luth',
  description: 'Two teams, one mystery family member each.',
  robots: { index: false, follow: false },
};

export default function GuessWhoPage() {
  return (
    <Suspense fallback={<p>Loading...</p>}>
      <GuessWho />
    </Suspense>
  );
}
