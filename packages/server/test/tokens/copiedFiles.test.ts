import { expect, it } from 'vitest';
import type { TokenRight } from '@sharetable/shared';
import { must } from '../pentest/studio.ts';
import { twoTables } from './two.ts';

const pdf = (): FormData => { const form = new FormData(); form.append('file', new Blob(['%PDF-1.4 x'], { type: 'application/pdf' }), 'plan.pdf'); return form; };

it('a token without the right for files adds none by duplicating the field that holds them', async () => {
  const { ids, inProjects, files, token, asker, boss, site } = await twoTables();
  const whole = asker((await must(boss, 'POST', '/me/tokens', { name: 'Whole', canWrite: true, baseIds: [site.t.base] })).secret);
  const { id } = (await whole('POST', `${inProjects}/records/${ids.bright}/fields/${files}/attachments`, pdf())).body;
  await must(boss, 'PATCH', `${inProjects}/records`, { records: [{ id: ids.bright, fields: { [files]: [id] } }] });
  const stored = () => Number(site.db.prepare('SELECT count(*) AS n FROM attachments').get()?.['n']);
  const tries = async (rights: readonly TokenRight[]) => {
    const { ask } = await token(rights);
    const before = stored();
    const direct = await ask('PATCH', `${inProjects}/records`, { records: [{ id: ids.bright, fields: { [files]: [] } }] });
    const { status } = await ask('POST', `${inProjects}/fields/${files}/duplicate`, {});
    return { direct: direct.status, duplicate: status, more: stored() - before };
  };
  const [without, control] = [await tries(['read', 'change', 'structure']), await tries(['read', 'files', 'structure'])];
  await site.stop();
  expect(without.direct, 'changing the cell is refused').toBe(403);
  expect(without).toMatchObject({ duplicate: 403, more: 0 });
  expect(control).toMatchObject({ duplicate: 200, more: 1 });
}, 20_000);
