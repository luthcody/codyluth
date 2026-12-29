import { Metadata } from 'next';
import PhotosPage from './photos';

export const metadata: Metadata = {
  title: 'Family photos | Cody Luth',
  description: 'The faces in the family games.',
  robots: { index: false, follow: false },
};

export default function Page() {
  return <PhotosPage />;
}
