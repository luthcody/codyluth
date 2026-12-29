import { Suspense } from 'react';
import { Metadata } from 'next';
import Play from './play';

export const metadata: Metadata = {
  title: 'Family games | Cody Luth',
  robots: { index: false, follow: false },
};

export default function PlayPage() {
  return (
    <Suspense fallback={<p>Loading...</p>}>
      <Play />
    </Suspense>
  );
}
