import { loadChildren } from '@/lib/children/load';
import type { ChildrenPayload } from '@/lib/children/types';

export const dynamic = 'force-static';
export const revalidate = 86400;

export async function GET() {
  const payload: ChildrenPayload = { children: await loadChildren() };
  return Response.json(payload);
}
