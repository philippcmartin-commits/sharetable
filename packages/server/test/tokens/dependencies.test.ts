import { expect, it } from 'vitest';
import { must } from '../pentest/studio.ts';
import { CLOSED, namesNothing, twoTables } from './two.ts';

it('tells what uses a field only as far as the token reaches', async () => {
  const world = await twoTables();
  const { ids, base, boss, token, site } = world;
  const of = (id: string): string => `${base}/fields/${id}/dependencies`;
  const [reads, builds, adds] = [await token(['read']), await token(['read', 'structure']), await token(['create'])];

  expect(JSON.stringify(await must(boss, 'GET', of(ids.client))), 'whoever made the token sees the other table').toContain(CLOSED);
  for (const [name, { ask }] of Object.entries({ reads, builds })) {
    const answer = await ask('GET', of(ids.client));
    expect(answer.status, name).toBe(200);
    expect(answer.text, 'and it isn\'t empty').toContain('Client name');
    namesNothing(answer, name, world);
  }
  for (const [name, { ask }] of Object.entries({ reads, builds, adds })) expect((await ask('GET', of(ids.name))).code, `${name}: a field of the closed table`).toBe('notFound');
  expect((await adds.ask('GET', of(ids.title))).code).toBe('notFound');
  await site.stop();
}, 20_000);
