import type { ReleaseCount } from './types';

/**
 * "As of" dates for each Ministry of Health list release.
 * The API only gives release numbers, so new releases need a date added here:
 * https://data.techforpalestine.org/docs/killed-in-gaza/
 */
const RELEASE_AS_OF: Record<number, string> = {
  1: '2024-01-05',
  2: '2024-03-29',
  3: '2024-04-30',
  4: '2024-06-30',
  5: '2024-08-31',
  6: '2025-03-23',
  7: '2025-06-15',
  8: '2025-07-15',
  9: '2025-07-31',
  10: '2026-05-07',
  11: '2026-11-25',
};

const dateFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

export function formatDate(isoDate: string): string | null {
  const parsed = new Date(`${isoDate}T00:00:00Z`);
  return isoDate && !Number.isNaN(parsed.getTime()) ? dateFormat.format(parsed) : null;
}

export function releaseLabel(release: number): string {
  return formatDate(RELEASE_AS_OF[release] ?? '') ?? `List update ${release}`;
}

export function countByRelease(releases: number[]): ReleaseCount[] {
  const addedByRelease = new Map<number, number>();
  for (const release of releases) {
    addedByRelease.set(release, (addedByRelease.get(release) ?? 0) + 1);
  }
  let cumulative = 0;
  return [...addedByRelease.entries()]
    .sort(([releaseA], [releaseB]) => releaseA - releaseB)
    .map(([release, added]) => {
      cumulative += added;
      return { release, added, cumulative };
    });
}
