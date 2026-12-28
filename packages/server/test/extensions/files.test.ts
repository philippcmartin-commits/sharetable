import { beforeEach, describe, expect, it } from 'vitest';
import type { Id, ReadAttachment } from '@sharetable/shared';
import { refused } from '../automationApi/office.ts';
import { source, when } from '../pages/studio.ts';
import { filesWith, TASKS, workshop } from './workshop.ts';
import type { Workshop } from './workshop.ts';

/** Two clients of whom each has the interface only, and a rule that leaves them their own records. What the frame asks for is `packages/extension-kit/test/host/files.test.ts`. */
let w: Workshop;
let files: Id<'field'>;
let page: string;
let own: string;
let others: string;
let unshown: string;
const at = (record: string, file: string): string => `${w.records(w.tasks)}/${record}/fields/${files}/attachments/${file}`;
const get = (who: string, path: string) => w.send(who, 'GET', path);
/** What stands in the file. */
const reads = async (who: string, path: string): Promise<unknown> => (await get(who, path)).body;
async function attach(record: string, name: string): Promise<string> {
  const form = new FormData();
  form.append('file', new Blob([JSON.stringify({ plan: name })]), `${name}.json`);
  return (await w.must('ada', 'POST', `${w.records(w.tasks)}/${record}/fields/${files}/attachments`, form)).id;
}
beforeEach(async () => {
  w = await workshop();
  files = await w.field(w.tasks, 'Files', 'attachment');
  await w.person('noa', null);
  await w.role('noa', 'interface', w.portal, 'viewer');
  await w.recordRule('guest', w.tasks, when(w.notes, 'is', 'Harbour'));
  await w.recordRule('noa', w.tasks, when(w.notes, 'is', 'Lantern'));
  own = await w.add(w.tasks, { [w.name]: 'Signs', [w.notes]: 'Harbour', [w.hours]: 3 });
  others = await w.add(w.tasks, { [w.name]: 'Lamps', [w.notes]: 'Lantern', [w.hours]: 3 });
  unshown = await w.add(w.tasks, { [w.name]: 'Draft', [w.notes]: 'Harbour', [w.hours]: 0 });
  const table = { ...TASKS, fields: [...TASKS.fields, { key: 'files', label: 'Files', types: ['attachment'], optional: true }] };
  const extension = await w.extension();
  await w.release(extension, filesWith({ tables: [table, { ...table, key: 'names' }] }));
  const filter = { filter: when(w.hours, 'gt', 1) };
  const hours = { fieldId: w.hours, shown: false };
  page = await w.page(w.extensionPage(extension, [
    { key: 'tasks', source: source(w.tasks, [w.name, files, hours], filter), fields: { title: [w.name], files: [files] } }, { key: 'names', source: source(w.tasks, [w.name, hours], filter), fields: { title: [w.name] } },
  ], { version: 2 }));
});

describe('a file on a page with an extension', () => {
  it('has an address that works for the client whose record it is, and for nobody else', async () => {
    const [mine, theirs] = [await attach(own, 'Signs'), await attach(others, 'Lamps')];
    for (const [who, record, file] of [['guest', own, mine], ['noa', others, theirs]] as const) {
      const { body } = await w.send(who, 'POST', `${w.records(w.tasks)}/query?page=${page}&item=0`, {});
      expect(body.records.map((one: { id: string }) => one.id)).toEqual([record]);
      const [{ id, url }] = body.records[0].fields[files] as [ReadAttachment];
      expect([id, url]).toEqual([file, expect.stringContaining(`page=${page}&item=0`)]);
      expect(await reads(who, url.replace('/api/v1', ''))).toEqual({ plan: who === 'guest' ? 'Signs' : 'Lamps' });
      await refused(get(who === 'guest' ? 'noa' : 'guest', url.replace('/api/v1', '')), 'notFound');
    }
  });
  it('is refused past the page, by another place of it, by another record, and for a record that the page does not show', async () => {
    const [mine, theirs, hidden] = [await attach(own, 'Signs'), await attach(others, 'Lamps'), await attach(unshown, 'Draft')];
    const door = `?page=${page}&item=0`;
    for (const path of [at(own, mine), `${at(own, mine)}?page=${page}&item=1`, `${at(own, mine)}?page=${page}&item=2`, `${at(own, theirs)}${door}`, `${at(unshown, hidden)}${door}`, `${at(own, hidden)}${door}`]) {
      await refused(get('guest', path), 'notFound');
    }
    expect(await reads('guest', `${at(own, mine)}${door}`)).toEqual({ plan: 'Signs' });
  });
  it('is gone the moment its record belongs to somebody else', async () => {
    const mine = await attach(own, 'Signs');
    const address = `${at(own, mine)}?page=${page}&item=0`;
    expect(await reads('guest', address)).toEqual({ plan: 'Signs' });
    await w.change(own, { [w.notes]: 'Lantern' });
    await refused(get('guest', address), 'notFound');
    expect(await reads('noa', address)).toEqual({ plan: 'Signs' });
  });
});
