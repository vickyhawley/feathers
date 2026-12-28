import type { Metadata } from 'next';
import AngelStory from '../components/angel/AngelStory';

export const metadata: Metadata = {
  title: 'The angel',
  description: 'An angel whose wings grow by one feather for every child killed in Gaza.',
};

export default function AngelPage() {
  return <AngelStory />;
}
