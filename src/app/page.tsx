import Link from 'next/link';
import { formatCount } from '@/lib/children/format';
import { loadChildren } from '@/lib/children/load';
import FeatherMark from './components/FeatherMark';
import NamedFeather from './components/NamedFeather';
import SourceNote from './components/SourceNote';
import styles from './page.module.css';

export const revalidate = 86400;

export default async function Home() {
  const children = await loadChildren();
  const [englishName, arabicName] = children[0];
  return (
    <main className={styles.page}>
      <div className={styles.lead}>
        <FeatherMark className={styles.mark} />
        <h1>A feather for every child killed in Gaza</h1>
        <p>
          Since 7 October 2023, {formatCount(children.length)} children have been named. Each one
          has a feather here, with their name on it.
        </p>
        <nav className={styles.links}>
          <Link href="/angel" className={styles.primary}>See the angel</Link>
          <Link href="/names">Read the list of names</Link>
        </nav>
        <SourceNote />
      </div>
      <NamedFeather className={styles.feather} englishName={englishName} arabicName={arabicName} />
    </main>
  );
}
