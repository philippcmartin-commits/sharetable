import { beforeAll, describe, expect, it } from 'vitest';
import { newId } from '@toastable/shared';
import type { FilterGroup, Id } from '@toastable/shared';
import { list, source, when } from '../pages/studio.ts';
import { helpers } from './board.ts';
import type { Helpers } from './board.ts';

/** For strangers "show only if" is no matter of looks: what a condition hides they can neither read nor change (decision 036). */
let s: Helpers;
let extra: Id<'field'>;
let kind: Id<'field'>;
let page: Id<'page'>;
let secret: string;
const only = (fieldId: Id<'field'>, showIf: FilterGroup, more: object = {}) => ({ fieldId, showIf, editable: true, ...more });
const config = (showIf = when(kind, 'is', 'open')) =>
  list(source(s.tasks, [{ fieldId: s.name, editable: true }, { fieldId: kind, editable: true }, only(extra, showIf), only(s.files, showIf, { editable: false })], { allowCreate: true }));
beforeAll(async () => {
  s = await helpers();
  kind = await s.field(s.tasks, 'Kind', 'text');
  extra = await s.field(s.tasks, 'Extra', 'text');
  await s.change(s.roof, { [kind]: 'open', [extra]: 'seen by all' });
  await s.change(s.door, { [kind]: 'shut', [extra]: 'zebra' });
  page = await s.page(config(), 'With conditions');
  ({ secret } = await s.linkTo([page], { mayChange: true, mayDelete: false }));
}, 60_000);
const place = () => ({ pageId: page });
const plain = ({ body: { error } }: { body: { error: object } }) => JSON.stringify({ ...error, requestId: '' });

describe('a stranger who may change something', () => {
  it('doesn\'t get the value, and never the condition', async () => {
    const [look, all, door] = [await s.look(secret, page), await s.records(secret, {}, place()), await s.record(secret, s.door, place())];
    expect(look.text).not.toContain('showIf');
    for (const { text } of [look, all, door]) expect(text).not.toContain('zebra');
    expect(door.body).toMatchObject({ hides: expect.arrayContaining([extra, s.files]) });
    expect(Object.keys(door.body.fields).sort()).toEqual([s.name, kind].sort());
  });
  it('can\'t find it out by filter, search, group or summary: it counts as empty', async () => {
    const found = async (asked: object) => (await s.records(secret, asked, place())).body.records.map(({ id }: { id: string }) => id);
    const asks = (operator: string, value?: string) => ({ filter: { match: 'all', items: [{ field: extra, operator, ...(value ? { value } : {}) }] } });
    expect(await found(asks('contains', 'zebra'))).toEqual([]);
    expect(await found({ search: 'zebra' })).toEqual([]);
    expect(await found(asks('isNotEmpty'))).toEqual([s.roof]);
    expect(await found(asks('isEmpty'))).toContain(s.door);
    for (const asked of [{ group: [{ field: extra, direction: 'asc' }] }, { sort: [{ field: extra, direction: 'asc' }] }]) expect((await s.records(secret, asked, place())).text).not.toContain('zebra');
    const { body } = await s.records(secret, { summaries: [{ field: extra, kind: 'filled' }] }, place());
    expect(JSON.stringify(body.head)).toContain('1');
  });
  it('can\'t write into it, and hears the same as of a field that never was', async () => {
    const never = newId('field');
    const [hidden, missing] = [await s.write(secret, s.door, { [extra]: 'mine' }, place()), await s.write(secret, s.door, { [never]: 'mine' }, place())];
    expect([hidden.status, plain(hidden).replaceAll(extra, '')]).toEqual([404, plain(missing).replaceAll(never, '')]);
    // Not in one go with what would show it either: nobody has seen what stands there.
    expect((await s.write(secret, s.door, { [kind]: 'open', [extra]: 'mine' }, place())).status).toBe(404);
    expect(await s.cells(s.door)).toMatchObject({ [extra]: 'zebra', [kind]: 'shut' });
  });
  it('can once a change has made the condition true, and no longer afterwards', async () => {
    const shown = await s.write(secret, s.door, { [kind]: 'open' }, place());
    expect([shown.body.record.hides, shown.body.record.fields[extra]]).toEqual([[], 'zebra']);
    expect((await s.write(secret, s.door, { [extra]: 'striped' }, place())).status).toBe(200);
    const gone = await s.write(secret, s.door, { [kind]: 'shut' }, place());
    expect(gone.body.record.hides).toContain(extra);
    expect(gone.text).not.toContain('striped');
    expect(await s.cells(s.door)).toMatchObject({ [extra]: 'striped' });
    await s.change(s.door, { [extra]: 'zebra' });
  });
  it('fills it in for a new record only where that shows it, and otherwise nothing is made', async () => {
    const before = s.count();
    expect((await s.create(secret, { [kind]: 'shut', [extra]: 'mine' }, place())).status).toBe(404);
    expect(s.count()).toBe(before);
    const made = await s.create(secret, { [kind]: 'open', [extra]: 'mine' }, place());
    expect([made.status, made.body.record.fields[extra]]).toEqual([200, 'mine']);
  });
  it('opens no file of it any more, also with an address from before', async () => {
    const { url } = (await s.record(secret, s.roof, place())).body.fields[s.files][0];
    expect((await s.file(url)).status).toBe(200);
    await s.change(s.roof, { [kind]: 'shut' });
    expect((await s.file(url)).status).toBe(404);
    await s.change(s.roof, { [kind]: 'open' });
  });
});
describe('what somebody said yes to', () => {
  it('has the condition in it: another one closes the page until it is confirmed', async () => {
    await s.person('dora', 'creator');
    const own = await s.page(config(), 'Approved');
    const link = await s.linkTo([own], { mayChange: true, mayDelete: false });
    const status = async () => (await s.records(link.secret, {}, { pageId: own })).status;
    expect(await status()).toBe(200);
    // The formula behind a condition counts like its own words.
    const deciding = await s.field(s.tasks, 'Deciding', 'formula', { formula: `{${kind}}` });
    const behind = await s.page(list(source(s.tasks, [s.name, { fieldId: deciding, shown: false }, only(extra, when(deciding, 'is', 'open'))])), 'Behind');
    const other = await s.linkTo([behind], { mayChange: true, mayDelete: false });
    const change = await s.send('dora', 'PATCH', `${s.inBase}/tables/${s.tasks}/fields/${deciding}`, { acceptLoss: true, field: { type: 'formula', options: { formula: '"open"' } } });
    expect(change.status).toBe(200);
    expect((await s.records(other.secret, {}, { pageId: behind })).status).toBe(404);
    const draft = await s.save(own, config(when(kind, 'isNotEmpty')));
    expect((await s.publish(draft.body)).status).toBe(200);
    expect(await status()).toBe(404);
  });
});
describe('a table that is shared from a view', () => {
  it('keeps the conditions of the view, also with a field that isn\'t shared', async () => {
    const at = `${s.inBase}/table-links`;
    const view = (await s.must('ada', 'POST', `${s.inBase}/tables/${s.tasks}/views`, {
      name: 'Shared', config: { type: 'grid', filter: null, sort: [], color: null, group: [], rowHeight: 'short', fields: [{ fieldId: extra, hidden: false, showIf: when(kind, 'is', 'open') }] },
    })).id;
    const asked = { name: 'From a view', tables: [{ tableId: s.tasks, fieldIds: [s.name, extra], viewId: view }], mayChange: true, mayCreate: false, mayDelete: false };
    await s.confirm();
    const { version } = (await s.send('ada', 'POST', `${at}/preview`, asked)).body;
    const made = await s.send('ada', 'POST', at, { ...asked, version, expiresAt: null });
    expect(made.status).toBe(200);
    const [first] = (await s.open(made.body.secret)).body.pages;
    const all = await s.records(made.body.secret, {}, { pageId: first.id });
    expect(all.text).toContain('seen by all');
    expect(all.text).not.toMatch(/zebra|shut/);
  });
});
