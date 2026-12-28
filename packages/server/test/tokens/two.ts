import { expect } from 'vitest';
import type { TokenRight } from '@sharetable/shared';
import { must, studio } from '../pentest/studio.ts';

export interface Answer { status: number; code: string | undefined; body: any; text: string }
export type Ask = (method: string, path: string, body?: unknown) => Promise<Answer>;
/** In every name and value of the table that isn't in the token. */
export const CLOSED = 'Closed';

/**
 * The studio with a word in everything of its table "Clients", which the token doesn't have. "Projects", which it has, links there, with a
 * lookup and a rollup of it.
 */
export async function twoTables() {
  const world = await studio();
  const { boss, ids, inClients, inProjects, t, site } = world;
  const { url } = site.as('boss');
  await must(boss, 'PATCH', `/bases/${t.base}/tables/${ids.clients}`, { name: `${CLOSED} clients` });
  for (const [id, name] of [[ids.name, 'name'], [ids.status, 'status'], [ids.value, 'value']] as const) await must(boss, 'PATCH', `${inClients}/fields/${id}`, { field: { name: `${CLOSED} ${name}` } });
  await must(boss, 'PATCH', `${inClients}/records`, { records: [{ id: ids.acme, fields: { [ids.name]: `${CLOSED} Acme` } }, { id: ids.shadow, fields: { [ids.name]: `${CLOSED} Shadow` } }] });
  const lookup = await world.field(inProjects, 'lookup', 'Client name', { linkFieldId: ids.client, targetFieldId: ids.name, filter: null });
  const rollup = await world.field(inProjects, 'rollup', 'Worth', { linkFieldId: ids.client, targetFieldId: ids.value, filter: null, formula: 'SUM(values)' });
  const files = await world.field(inProjects, 'attachment', 'Papers', {});
  const back = JSON.parse(String(site.db.prepare('SELECT options FROM fields WHERE id = ?').get(ids.client)?.['options'])).reverseFieldId as string;
  await must(boss, 'PATCH', `${inClients}/fields/${back}`, { field: { name: `${CLOSED} back` } });

  const asker = (secret: string): Ask => async (method, path, body) => {
    const isForm = body instanceof FormData;
    const answer = await fetch(`${url}/api/v1${path}`, {
      method, body: body === undefined ? null : isForm ? body : JSON.stringify(body), headers: { authorization: `Bearer ${secret}`, ...(body === undefined || isForm ? {} : { 'content-type': 'application/json' }) },
    });
    const text = (await answer.text()).replace(/"requestId":"[^"]*"/g, '');
    const parsed = answer.headers.get('content-type')?.includes('json') && text ? JSON.parse(text.replace(/,\s*}/g, '}')) : undefined;
    return { status: answer.status, code: parsed?.error?.code, body: parsed, text };
  };
  const token = async (rights: readonly TokenRight[], tableId = ids.projects) => {
    const { id, secret } = await must(boss, 'POST', '/me/tokens', { name: 'One table', canWrite: false, tables: [{ tableId, rights }] }) as { id: string; secret: string };
    return { id, secret, ask: asker(secret) };
  };
  return { ...world, url, base: `/bases/${t.base}`, lookup, rollup, files, back, asker, token };
}
export type Two = Awaited<ReturnType<typeof twoTables>>;

/** The ID of a field in the settings of a lookup may stand there, as it does for a person without that table. */
export function namesNothing(answer: Answer, what: string, world: Two): void {
  for (const secret of [CLOSED, world.ids.acme, world.ids.shadow, world.back]) expect(answer.text, `${what} names something closed`).not.toContain(secret);
}
