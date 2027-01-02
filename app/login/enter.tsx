'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** Takes someone who has logged in to the settings. */
export default function Enter() {
  const router = useRouter();
  useEffect(() => router.replace('/settings/games'), [router]);
  return <p role="status">Loading...</p>;
}
