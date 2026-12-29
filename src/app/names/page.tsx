import type { Metadata } from 'next';
import Link from 'next/link';
import NameList from '../components/names/NameList';
import SourceNote from '../components/SourceNote';
import styles from '../components/names/names.module.css';

export const metadata: Metadata = {
  title: 'The names',
  description: 'The names of children killed in Gaza since 7 October 2023, in English and Arabic.',
};

export default function NamesPage() {
  return (
    <main className={styles.page}>
      <nav className={styles.nav}>
        <Link href="/">Angel of Gaza</Link>
        <Link href="/angel">See the angel</Link>
      </nav>
      <header className={styles.intro}>
        <h1>The names of children killed in Gaza</h1>
        <p>Everyone aged 17 or under on the Ministry of Health’s list since 7 October 2023, youngest first.</p>
      </header>
      <p className={styles.act}>
        <Link href="/write">Send the names to your MP</Link>
      </p>
      <NameList />
      <SourceNote />
    </main>
  );
}
