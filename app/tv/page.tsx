import { Metadata } from 'next';
import Tv from './tv';

export const metadata: Metadata = {
  title: 'Family Guess Who on TV | Cody Luth',
  description: 'The live game, for everyone in the room.',
  robots: { index: false, follow: false },
};

export default function TvPage() {
  return <Tv />;
}
