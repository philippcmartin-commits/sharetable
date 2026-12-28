import { beforeEach, describe, expect, it } from 'vitest';
import type { Id } from '@sharetable/shared';
import { refused } from '../automationApi/office.ts';
import { list, source, studio, when } from './studio.ts';
import type { Studio } from './studio.ts';

let o: Studio;
let link: Id<'field'>;
let [open, task]: Id<'record'>[] = [];
/** Ada owns the base. Bo is an editor of both tables, Guest changes tasks through the page and has no role on the base. */
beforeEach(async () => {
  o = await studio();
  link = await o.link(o.tasks, o.log, 'Entries');
  open = await o.add(o.log, { [o.entry]: 'Open door' });
  task = await o.add(o.tasks, { [o.name]: 'a', [link]: [open] });
  await o.role('guest', 'interface', o.portal, 'editor');
  await o.person('bo', 'editor');
});
const send = (who: string, links: object[], more: object = {}, query = '', field: string = link) => o.send(who, 'POST', `${o.records(o.tasks)}/${task}/fields/${field}/new${query}`, { links, ...more });
const entries = async () => (await o.column(o.log, o.entry)).toSorted();
const linked = async () => (await o.column(o.tasks, link) as ({ name: string }[] | null)[])[0]?.map((one) => one.name);
const page = (linkChoices: object | null) => o.page(list(source(o.tasks, [o.name, { fieldId: link, editable: true, linkChoices: linkChoices as never }])));
const mayAdd = async (id: string, who: string) => (await o.must(who, 'POST', `${o.at(id)}/choices`, { fieldId: link })).mayAdd;

describe('new records from a link field', () => {
  it('are made and linked in the order of the request, all or none', async () => {
    const { body } = await send('bo', [{ name: ' New one ' }, { id: open }, { name: 'Another' }]);
    expect(await linked()).toEqual(['New one', 'Open door', 'Another']);
    expect(body.records[0].fields[link]).toEqual([{ id: body.created[0], name: 'New one' }, { id: open, name: 'Open door' }, { id: body.created[1], name: 'Another' }]);
    await refused(send('bo', [{ name: 'Never' }, { id: 'recAAAAAAAAAAAAAA' }]), 'notFound');
    await refused(send('bo', Array.from({ length: 51 }, () => ({ name: 'Never' }))), 'invalidRequest');
    expect(await entries()).toEqual(['Another', 'New one', 'Open door']);
  });
  it('need the right to make records there and to change the link here', async () => {
    const readsLog = async (who: string, role: string) => { await o.person(who, null); await o.role(who, 'table', o.tasks, 'editor'); await o.role(who, 'table', o.log, role); };
    await readsLog('cy', 'viewer');
    await refused(send('cy', [{ name: 'Never' }]), 'notAllowed');
    await o.fieldRule('bo', link, 'readOnly');
    await refused(send('bo', [{ name: 'Never' }]), 'notAllowed');
    await o.fieldRule('bo', link, 'hidden');
    await refused(send('bo', [{ name: 'Never' }]), 'notFound');
    await refused(send('ada', [{ name: 'Never' }], {}, '', o.name), 'invalidValue');
    expect(await entries()).toEqual(['Open door']);
  });
  it('are not made if the person could not see them, or if somebody else was faster', async () => {
    await o.recordRule('bo', o.log, when(o.entry, 'contains', 'open'));
    await refused(send('bo', [{ name: 'Never' }]), 'notAllowed');
    expect((await send('bo', [{ name: 'Open too' }])).status).toBe(200);
    await refused(send('ada', [{ name: 'Never' }], { ifRevision: 1 }), 'conflict');
    expect(await entries()).toEqual(['Open door', 'Open too']);
  });
  it('a field for one record takes one', async () => {
    const single = await o.field(o.tasks, 'Main entry', 'link', { tableId: o.log, single: true });
    await refused(send('bo', [{ name: 'Never' }, { id: open }], {}, '', single), 'invalidValue');
    expect((await send('bo', [{ name: 'Only' }], {}, '', single)).status).toBe(200);
    expect(await entries()).toEqual(['Only', 'Open door']);
  });
});

describe('on a page', () => {
  it('only somebody with a role of their own on that table makes one, and only one that the page offers', async () => {
    const id = await page(when(o.entry, 'contains', 'open'));
    await o.role('bo', 'interface', o.portal, 'editor');
    expect([await mayAdd(id, 'bo'), await mayAdd(id, 'guest'), await mayAdd(await page(null), 'bo')]).toEqual([true, false, false]);
    expect((await send('guest', [{ id: open }], {}, `?page=${id}`)).status).toBe(200);
    await refused(send('guest', [{ name: 'Open to all' }], {}, `?page=${id}`), 'notFound');
    await refused(send('bo', [{ name: 'Shut' }], {}, `?page=${id}`), 'notAllowed');
    expect((await send('bo', [{ id: open }, { name: 'Open to all' }], {}, `?page=${id}`)).status).toBe(200);
    expect([await linked(), await entries()]).toEqual([['Open door', 'Open to all'], ['Open door', 'Open to all']]);
  });
  it('not where the first field can not be written by name', async () => {
    const id = await page(when(o.entry, 'isNotEmpty'));
    await o.role('bo', 'interface', o.portal, 'editor');
    await o.fieldRule('bo', o.entry, 'readOnly');
    expect(await mayAdd(id, 'bo')).toBe(false);
    await refused(send('bo', [{ name: 'Never' }], {}, `?page=${id}`), 'notAllowed');
  });
});
