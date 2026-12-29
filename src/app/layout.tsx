import type { Metadata } from 'next';
import { Newsreader, Noto_Naskh_Arabic } from 'next/font/google';
import './globals.css';

const textFont = Newsreader({ variable: '--font-text', subsets: ['latin', 'latin-ext'] });
const arabicFont = Noto_Naskh_Arabic({ variable: '--font-arabic', subsets: ['arabic'] });

export const metadata: Metadata = {
  title: { default: 'Angel of Gaza', template: '%s | Angel of Gaza' },
  description: 'A feather for every child killed in Gaza since 7 October 2023.',
  // The picture shown with shared links is opengraph-image.jpg, beside this file.
  openGraph: { siteName: 'Angel of Gaza', type: 'website', locale: 'en_GB' },
  twitter: { card: 'summary_large_image' },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${textFont.variable} ${arabicFont.variable}`}>
      <body>{children}</body>
    </html>
  );
}
