import type { Metadata } from 'next';
import { Newsreader, Noto_Naskh_Arabic } from 'next/font/google';
import './globals.css';

const textFont = Newsreader({ variable: '--font-text', subsets: ['latin', 'latin-ext'] });
const arabicFont = Noto_Naskh_Arabic({ variable: '--font-arabic', subsets: ['arabic'] });

export const metadata: Metadata = {
  title: { default: 'Feathers', template: '%s | Feathers' },
  description: 'A feather for every child killed in Gaza since 7 October 2023.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${textFont.variable} ${arabicFont.variable}`}>
      <body>{children}</body>
    </html>
  );
}
