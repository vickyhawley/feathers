'use client';
import { memo, useDeferredValue, useMemo, useState } from 'react';
import { formatAge, formatCount } from '@/lib/children/format';
import { buildNameIndex, searchNames } from '@/lib/children/search';
import type { Child } from '@/lib/children/types';
import { useChildren } from '@/lib/children/useChildren';
import styles from './names.module.css';

const ALL_AGES = 'all';
const AGES = Array.from({ length: 18 }, (_, age) => age);

export default function NameList() {
  const { state, retry } = useChildren();
  if (state.status === 'loading') return <p className={styles.status} role="status">Loading the names</p>;
  if (state.status === 'error') {
    return (
      <div className={styles.status} role="alert">
        <p>The names could not be loaded. Check your connection and try again.</p>
        <button type="button" onClick={retry}>Try again</button>
      </div>
    );
  }
  return <Names names={state.children} />;
}

function Names({ names }: { names: Child[] }) {
  const [query, setQuery] = useState('');
  const [age, setAge] = useState(ALL_AGES);
  const deferredQuery = useDeferredValue(query);
  const deferredAge = useDeferredValue(age);
  const nameIndex = useMemo(() => buildNameIndex(names), [names]);

  const matches = useMemo(() => {
    const found = searchNames(names, nameIndex, deferredQuery);
    return deferredAge === ALL_AGES
      ? found
      : found.filter((child) => child.age === Number(deferredAge));
  }, [names, nameIndex, deferredQuery, deferredAge]);

  return (
    <>
      <search className={styles.filters}>
        <label>
          <span>Name</span>
          <input
            type="search"
            autoComplete="off"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <label>
          <span>Age</span>
          <select value={age} onChange={(event) => setAge(event.target.value)}>
            <option value={ALL_AGES}>All ages</option>
            {AGES.map((option) => (
              <option key={option} value={option}>{option === 0 ? 'Under 1' : option}</option>
            ))}
          </select>
        </label>
        <p role="status">
          {formatCount(matches.length)} {matches.length === 1 ? 'child' : 'children'}
        </p>
      </search>
      {matches.length === 0 ? (
        <p className={styles.status}>No names match. Try fewer letters or another spelling.</p>
      ) : (
        <AgeGroups matches={matches} />
      )}
    </>
  );
}

/** Memoised so typing stays quick while thousands of rows update in the background. */
const AgeGroups = memo(function AgeGroups({ matches }: { matches: Child[] }) {
  const groups = useMemo(
    () =>
      AGES.map((age) => ({
        age,
        members: matches
          .filter((child) => child.age === age)
          .sort((childA, childB) => childA.englishName.localeCompare(childB.englishName, 'en')),
      })).filter((group) => group.members.length > 0),
    [matches],
  );

  return groups.map(({ age, members }) => (
    <section key={age} className={styles.group} aria-labelledby={`age-${age}`}>
      <h2 id={`age-${age}`}>
        {formatAge(age)} <span>{formatCount(members.length)}</span>
      </h2>
      <ul>
        {members.map((child) => (
          <li key={child.index}>
            <span>{child.englishName}</span>
            <span lang="ar" dir="rtl">{child.arabicName}</span>
          </li>
        ))}
      </ul>
    </section>
  ));
});
