import type { Metadata } from 'next';
import Link from 'next/link';
import { formatCount } from '@/lib/children/format';
import { loadChildren } from '@/lib/children/load';
import SourceNote from '../components/SourceNote';
import WriteToMp from '../components/write/WriteToMp';
import styles from '../components/write/write.module.css';

export const revalidate = 86400;

export const metadata: Metadata = {
  title: 'Send the names to your MP',
  description: 'Find your MP and send them the names of the children killed in Gaza.',
};

export default async function WritePage() {
  const children = await loadChildren();
  return (
    <main className={styles.page}>
      <nav className={styles.nav}>
        <Link href="/">Angel of Gaza</Link>
        <Link href="/names">Read the list</Link>
      </nav>
      <header className={styles.intro}>
        <h1>Send the names to your MP</h1>
        <p>
          Enter your UK postcode to find your MP. We’ll write an email with a link to all{' '}
          {formatCount(children.length)} names. You can change it, then send it from your own email.
        </p>
      </header>
      <WriteToMp childCount={children.length} />
      <SourceNote />
    </main>
  );
}
