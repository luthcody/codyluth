import { Metadata } from 'next';
import PhotosPage from './photos';

export const metadata: Metadata = {
  title: 'Photos | Cody Luth',
  description: 'The faces in the games.',
  robots: { index: false, follow: false },
};

export default function Page() {
  return <PhotosPage />;
}
