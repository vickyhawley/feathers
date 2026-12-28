import type { Child } from './types';

/** Folds case, accents, Arabic vowel marks and common Arabic letter variants. */
export function normaliseName(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f\u0640\u064b-\u065f\u0670]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/['’`-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export type NameIndex = string[];

export function buildNameIndex(children: Child[]): NameIndex {
  return children.map(
    (child) => `${normaliseName(child.englishName)} | ${normaliseName(child.arabicName)}`,
  );
}

/** Every typed word must appear somewhere in the name, in any order. */
export function searchNames(
  children: Child[],
  nameIndex: NameIndex,
  query: string,
  limit = Infinity,
): Child[] {
  const words = normaliseName(query).split(' ').filter(Boolean);
  if (words.length === 0) return limit === Infinity ? children : [];
  const matches: Child[] = [];
  for (const child of children) {
    if (words.every((word) => nameIndex[child.index].includes(word))) {
      matches.push(child);
      if (matches.length >= limit) break;
    }
  }
  return matches;
}
