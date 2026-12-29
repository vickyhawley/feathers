const MEMBERS_API = 'https://members-api.parliament.uk/api';
const POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i;
const PARLIAMENTARY_OFFICE = 1;

export type Mp = { name: string; constituency: string; email: string | null };
export type MpLookup =
  | { status: 'found'; mp: Mp }
  | { status: 'invalid-postcode' | 'not-found' | 'vacant' | 'unavailable' };

/** Reads a nested value from an API response without trusting its shape. */
function read(value: unknown, ...path: (string | number)[]): unknown {
  return path.reduce<unknown>(
    (current, key) =>
      typeof current === 'object' && current !== null
        ? (current as Record<string | number, unknown>)[key]
        : undefined,
    value,
  );
}

async function getJson(path: string, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(`${MEMBERS_API}${path}`, { signal });
  if (!response.ok) throw new Error(`Members API returned ${response.status}`);
  return response.json();
}

function findEmail(contacts: unknown): string | null {
  const offices = read(contacts, 'value');
  if (!Array.isArray(offices)) return null;
  const withEmail = offices.filter((office) => {
    const email = read(office, 'email');
    return typeof email === 'string' && /^[^\s@?&,;]+@[^\s@?&,;]+$/.test(email.trim());
  });
  const best =
    withEmail.find((office) => read(office, 'typeId') === PARLIAMENTARY_OFFICE) ?? withEmail[0];
  return best ? String(read(best, 'email')).trim() : null;
}

/** Asks Parliament's public API, from the visitor's own browser, who represents a postcode. */
export async function findMp(postcode: string): Promise<MpLookup> {
  const trimmed = postcode.trim();
  if (!POSTCODE.test(trimmed)) return { status: 'invalid-postcode' };
  const signal = AbortSignal.timeout(12_000);
  try {
    const search = await getJson(
      `/Location/Constituency/Search?searchText=${encodeURIComponent(trimmed)}&take=2`,
      signal,
    );
    const constituency = read(search, 'items', 0, 'value', 'name');
    if (read(search, 'totalResults') !== 1 || typeof constituency !== 'string') {
      return { status: 'not-found' };
    }
    const member = read(search, 'items', 0, 'value', 'currentRepresentation', 'member', 'value');
    const id = read(member, 'id');
    const name = read(member, 'nameDisplayAs');
    if (typeof id !== 'number' || typeof name !== 'string') return { status: 'vacant' };
    const email = findEmail(await getJson(`/Members/${id}/Contact`, signal));
    return { status: 'found', mp: { name, constituency, email } };
  } catch (error) {
    console.error('MP lookup failed', error);
    return { status: 'unavailable' };
  }
}
