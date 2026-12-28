import { useDeferredValue, useMemo, useState } from 'react';
import { formatAge } from '@/lib/children/format';
import { buildNameIndex, searchNames } from '@/lib/children/search';
import type { Child } from '@/lib/children/types';
import styles from './angel.module.css';

const MAX_RESULTS = 8;

type NameSearchProps = { names: Child[]; onChoose: (index: number) => void };

export default function NameSearch({ names, onChoose }: NameSearchProps) {
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const nameIndex = useMemo(() => buildNameIndex(names), [names]);
  const matches = useMemo(
    () => searchNames(names, nameIndex, deferredQuery, MAX_RESULTS),
    [names, nameIndex, deferredQuery],
  );
  const hasQuery = deferredQuery.trim().length > 0;

  return (
    <search className={styles.search}>
      <label className="visually-hidden" htmlFor="angel-search">
        Find a name
      </label>
      <input
        id="angel-search"
        type="search"
        placeholder="Find a name"
        autoComplete="off"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {hasQuery && (
        <ul className={styles.results}>
          {matches.map((child) => (
            <li key={child.index}>
              <button
                type="button"
                onClick={() => {
                  onChoose(child.index);
                  setQuery('');
                }}
              >
                <span>{child.englishName}</span>
                <span lang="ar" dir="rtl">{child.arabicName}</span>
                <small>{formatAge(child.age)}</small>
              </button>
            </li>
          ))}
          {matches.length === 0 && <li className={styles.noResults}>No matching names</li>}
        </ul>
      )}
    </search>
  );
}
