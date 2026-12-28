import 'server-only';
import type { ChildTuple } from './types';

const SOURCE_URL = 'https://data.techforpalestine.org/api/v3/killed-in-gaza.min.json';
const MAX_CHILD_AGE = 17;
const MEMORY_TTL_MS = 60 * 60 * 1000;
const FIELDS = ['en_name', 'ar_name', 'age', 'dob', 'sex', 'update'] as const;

let cached: { loadedAt: number; children: Promise<ChildTuple[]> } | null = null;

function parseChildren(payload: unknown): ChildTuple[] {
  if (!Array.isArray(payload) || !Array.isArray(payload[0])) {
    throw new Error('Names list is not in the expected format');
  }
  const [header, ...rows] = payload as unknown[][];
  const [enAt, arAt, ageAt, dobAt, sexAt, updateAt] = FIELDS.map((field) => {
    const position = header.indexOf(field);
    if (position === -1) throw new Error(`Names list has no "${field}" field`);
    return position;
  });

  const children: ChildTuple[] = [];
  let latestRelease = 1;
  for (const row of rows) {
    const update = row[updateAt];
    if (typeof update === 'number') latestRelease = Math.max(latestRelease, update);
  }
  for (const row of rows) {
    const age = row[ageAt];
    if (typeof age !== 'number' || age < 0 || age > MAX_CHILD_AGE) continue;
    const update = row[updateAt];
    children.push([
      String(row[enAt] ?? '').trim(),
      String(row[arAt] ?? '').trim(),
      Math.floor(age),
      String(row[dobAt] ?? ''),
      row[sexAt] === 'f' ? 'f' : 'm',
      // The source uses -1 for names it has not yet matched to a release.
      typeof update === 'number' && update > 0 ? update : latestRelease,
    ]);
  }
  if (children.length === 0) throw new Error('Names list contained no children');
  return children.sort((childA, childB) => childA[5] - childB[5]);
}

async function fetchChildren(): Promise<ChildTuple[]> {
  const response = await fetch(SOURCE_URL, { signal: AbortSignal.timeout(45_000) });
  if (!response.ok) throw new Error(`Names list request failed: ${response.status}`);
  const payload: unknown = await response.json();
  return parseChildren(payload);
}

/**
 * The source is over Next's 2 MB fetch-cache limit, so it is memoised here and
 * the routes that use it are cached as rendered output. Failures throw, which
 * leaves the last good page in place instead of caching an empty one.
 */
export function loadChildren(): Promise<ChildTuple[]> {
  if (cached && Date.now() - cached.loadedAt < MEMORY_TTL_MS) return cached.children;
  const children = fetchChildren();
  cached = { loadedAt: Date.now(), children };
  children.catch(() => {
    cached = null;
  });
  return children;
}
