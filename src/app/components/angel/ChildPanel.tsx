import { useEffect, useRef } from 'react';
import { formatAge } from '@/lib/children/format';
import { formatDate, releaseLabel } from '@/lib/children/releases';
import type { Child } from '@/lib/children/types';
import styles from './angel.module.css';

export default function ChildPanel({ child, onClose }: { child: Child; onClose: () => void }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const born = formatDate(child.dateOfBirth);

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, [child]);

  return (
    <section className={styles.panel} aria-labelledby="child-name">
      <button type="button" className={styles.panelClose} onClick={onClose}>
        Close
      </button>
      <h2 id="child-name" ref={headingRef} tabIndex={-1} className={styles.panelName}>
        {child.englishName}
      </h2>
      <p className={styles.panelArabic} lang="ar" dir="rtl">
        {child.arabicName}
      </p>
      <dl className={styles.panelFacts}>
        <div>
          <dt>Age</dt>
          <dd>
            {child.sex === 'f' ? 'Girl' : 'Boy'}, {formatAge(child.age).toLowerCase()}
          </dd>
        </div>
        {born && (
          <div>
            <dt>Born</dt>
            <dd>{born}</dd>
          </div>
        )}
        <div>
          <dt>First named in the list up to</dt>
          <dd>{releaseLabel(child.release)}</dd>
        </div>
      </dl>
    </section>
  );
}
