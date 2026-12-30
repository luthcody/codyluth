import { Metadata } from 'next';
import Draw from './draw';

export const metadata: Metadata = {
  title: 'Draw for the TV | Cody Luth',
  description: 'Draw something and it shows up on the TV.',
  robots: { index: false, follow: false },
};

export default function DrawPage() {
  return <Draw />;
}
