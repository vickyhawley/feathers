import { loadChildren } from '@/lib/children/load';
import { releaseLabel } from '@/lib/children/releases';

export const dynamic = 'force-static';
export const revalidate = 86400;

/** Quotes a cell, and stops spreadsheets running text that looks like a formula. */
function cell(value: string | number): string {
  const text = String(value);
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function GET() {
  const children = await loadChildren();
  const rows = children.map(([englishName, arabicName, age, dateOfBirth, sex, release]) =>
    [englishName, arabicName, age, dateOfBirth, sex === 'f' ? 'Girl' : 'Boy', releaseLabel(release)]
      .map(cell)
      .join(','),
  );
  const header = ['Name', 'Name in Arabic', 'Age', 'Date of birth', 'Sex', 'First named in list up to']
    .map(cell)
    .join(',');
  // The byte order mark makes Excel read the Arabic names correctly.
  return new Response(`\uFEFF${[header, ...rows].join('\r\n')}\r\n`, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="children-killed-in-gaza.csv"',
    },
  });
}
