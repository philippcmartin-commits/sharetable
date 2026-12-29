import { beforeAll, describe, expect, it } from 'vitest';
import { newId } from '@toastable/shared';
import { dashboard, list, overview, source, when } from '../pages/studio.ts';
import { HIDDEN, shop } from './shop.ts';
import type { Id } from '@toastable/shared';
import type { Shop } from './shop.ts';

/** Whoever has the link is nobody we know, and asks for whatever they like. */
let s: Shop;
let secret: string;
beforeAll(async () => { s = await shop(); ({ secret } = await s.linkTo()); }, 60_000);

const names = (body: { records: { fields: Record<string, unknown> }[] }) => body.records.map((record) => record.fields[s.name]);

describe('a stranger with a link', () => {
  it('sees the records and the shown fields of the page, and nothing that says what else there is', async () => {
    const [opened, page, records, one] = [await s.open(secret), await s.look(secret), await s.records(secret), await s.record(secret, s.roof)];
    expect(opened.body).toEqual({ pass: null, name: 'Portal', pages: [{ id: s.jobsPage, name: 'Jobs', type: 'list' }] });
    expect(names(records.body)).toEqual(['Roof', 'Door']);
    expect(records.body.head.count).toBe(2);
    expect(Object.keys(one.body.fields).sort()).toEqual([...s.shown].sort());
    expect(one.body).toMatchObject({ number: 0, createdAt: '', fields: { [s.total]: 42 } });
    expect(page.body.parts[0].table).toMatchObject({ name: '', description: '', permissions: ['record.read'], views: [] });
    const stage = page.body.parts[0].table.fields.find((field: { id: string }) => field.id === s.stage);
    expect(stage.options.options.map((option: { name: string }) => option.name)).toEqual(['Drawing', 'Building']);
    const all = [opened, page, records, one].map(({ text }) => text).join('\n');
    const hidden = [HIDDEN, 'Tasks', 'Studio', '7770777', s.base, s.workspaceId, s.portal, s.clients, s.harbour, s.tower, s.other, s.owner, s.price, s.notes, s.secretFiles, s.secretPlan, s.otherPlan, s.log, String(s.options[`${HIDDEN} lost to a rival`])];
    for (const word of hidden) expect(all, word).not.toContain(word);
    expect(all).not.toMatch(/\bAda\b|\bWork\b/);
  });
  it('gets no button of the table, and no address that one opens', async () => {
    const opens = await s.field(s.tasks, 'Opens', 'button', { label: 'Map', color: 'blue', automationId: null, address: { formula: `"https://maps.example/" & {${s.name}}` } });
    const page = await s.page(list(source(s.tasks, [s.name, opens])), 'With a button');
    const link = await s.linkTo([page]);
    const place = { pageId: page };
    const all = [await s.look(link.secret, page), await s.records(link.secret, {}, place), await s.record(link.secret, s.roof, place)];
    expect(Object.keys(all[2]?.body.fields)).toEqual([s.name]);
    for (const { text } of all) for (const word of ['maps.example', opens, 'Map']) expect(text).not.toContain(word);
  });
  it('gets no button of the page either, and no address of one', async () => {
    const page = await s.page(list(source(s.tasks, [s.name]), { buttons: [{ id: 'look', label: 'Map', address: { formula: `"https://maps.example/" & {${s.name}}`, timeZone: 'UTC' } }] }), 'With an address');
    const link = await s.linkTo([page]);
    const place = { pageId: page };
    const all = [await s.look(link.secret, page), await s.records(link.secret, {}, place), await s.record(link.secret, s.roof, place)];
    expect(all.map(({ status }) => status)).toEqual([200, 200, 200]);
    for (const { text } of all) for (const word of ['maps.example', 'Map', '"look"']) expect(text).not.toContain(word);
  });
  it('gets nothing of a field that a condition hides, and never learns the condition', async () => {
    const hiding = (id: string) => ({ fieldId: s.total, showIf: when(id as Id<'field'>, 'contains', 'Roof') }) as never;
    const page = await s.page(list(source(s.tasks, [s.name, hiding(s.name)])), 'With a condition');
    const link = await s.linkTo([page]);
    const place = { pageId: page };
    const [look, records, roof, door] = [await s.look(link.secret, page), await s.records(link.secret, {}, place), await s.record(link.secret, s.roof, place), await s.record(link.secret, s.door, place)];
    expect(look.text).not.toMatch(/showIf|contains/);
    expect([roof.body.hides, roof.body.fields[s.total]]).toEqual([[], 42]);
    expect(door.body.hides).toEqual([s.total]);
    expect(door.body.fields).toEqual({ [s.name]: 'Door' });
    expect(records.body.records.find((one: { id: string }) => one.id === s.door).fields).toEqual({ [s.name]: 'Door' });
    // A rule for everybody hides the field that decides. Then nobody can say, and a stranger gets less and not more.
    const second = await s.page(list(source(s.tasks, [s.name, { fieldId: s.notes, shown: false }, hiding(s.notes)])), 'With a hidden field');
    const other = await s.linkTo([second]);
    expect((await s.record(other.secret, s.roof, { pageId: second })).body.fields[s.total]).toBe(42);
  });
  it('gets no page, record, table or part that is not on the link, and the same answer as for one that never was', async () => {
    const beside = await s.page(list(source(s.tasks, [s.notes])), 'Beside');
    const missing = (await s.look(secret, newId('page'))).body;
    const plain = ({ error }: { error: object }) => ({ ...error, requestId: '' });
    expect(plain((await s.look(secret, beside)).body)).toEqual(plain(missing));
    const none = plain((await s.record(secret, newId('record'))).body);
    for (const id of [s.other, s.harbour]) expect(plain((await s.record(secret, id)).body)).toEqual(none);
    const noTable = plain((await s.records(secret, {}, { tableId: newId('table') })).body);
    for (const tableId of [s.clients, s.log]) expect(plain((await s.records(secret, {}, { tableId })).body)).toEqual(noTable);
    expect((await s.records(secret, {}, { item: 0 })).code).toBe('notFound');
    expect((await s.records(secret, {}, { pageId: beside })).code).toBe('notFound');
    expect((await s.records(secret, { keep: [s.other], near: { id: s.other, lead: 0 } })).text).not.toContain(s.other);
  });
  it('learns nothing about hidden fields by filter, sort, group, summary, colour or search', async () => {
    const plain = ({ body: { error } }: { body: { error: object } }) => ({ ...error, requestId: '' });
    const asks = (field: string) => [
      { filter: { match: 'all', items: [{ field, operator: 'isNotEmpty' }] } }, { sort: [{ field, direction: 'asc' }] }, { group: [{ field, direction: 'asc' }] },
      { summaries: [{ field, kind: 'filled' }] }, { colors: [{ match: 'all', items: [{ field, operator: 'isNotEmpty' }] }] },
    ];
    for (const hidden of [s.notes, s.price, s.owner, s.budget, `${HIDDEN} price`]) {
      for (const [index, asked] of asks(hidden).entries()) {
        const [closed, missing] = [await s.records(secret, asked), await s.records(secret, asks(hidden.startsWith('fld') ? newId('field') : 'Nothing')[index])];
        expect([hidden, index, closed.status]).toEqual([hidden, index, 404]);
        // The answer names what was asked for, which is all that differs.
        expect(JSON.stringify(plain(closed)).replaceAll(hidden, '')).toBe(JSON.stringify(plain(missing)).replaceAll(/fld\w+|Nothing/g, ''));
      }
    }
    for (const word of [HIDDEN, 'note on', 'Harbour', '21']) expect((await s.records(secret, { search: word })).body.records, word).toEqual([]);
    expect(names((await s.records(secret, { search: 'roo' })).body)).toEqual(['Roof']);
  });
  it('gets the names in a link field and no way on to that table', async () => {
    const linked = await s.page(list(source(s.tasks, [s.name, s.owner], { filter: when(s.owner, 'hasAnyOf', [s.harbour]) })), 'With clients');
    const link = await s.linkTo([linked]);
    const place = { pageId: linked };
    expect((await s.record(link.secret, s.roof, place)).body.fields[s.owner]).toEqual([{ id: s.harbour, name: 'Harbour' }]);
    expect((await s.records(link.secret, {}, { ...place, tableId: s.clients })).code).toBe('notFound');
    expect((await s.record(link.secret, s.harbour, { ...place, tableId: s.clients })).code).toBe('notFound');
    expect((await s.look(link.secret, linked)).text).not.toContain(HIDDEN + ' budget');
    // Rules for everyone on the other table hold here too.
    await s.must('ada', 'PUT', `${s.inBase}/record-rules`, { principal: { type: 'everyone' }, tableId: s.clients, records: when(s.client, 'is', 'Somebody') });
    const closed = await s.record(link.secret, s.roof, place);
    expect(closed.text).not.toContain('Harbour');
    await s.dropRules();
  });
  it('gets numbers of a dashboard as they stand there, and can only narrow them by what is shown', async () => {
    const count = { kind: 'number', source: s.jobs(), measure: { how: 'count', fieldId: null } };
    const board = await s.page(dashboard(count, { ...count, source: source(s.clients, [s.budget]), measure: { how: 'sum', fieldId: s.budget } }), 'Numbers');
    const link = await s.linkTo([board]);
    const item = (index: number, filter: object | null = null) => s.post('/view/item', { secret: link.secret, pageId: board, item: index, asked: { filter } });
    expect((await item(0)).body).toMatchObject({ value: 2, count: 2 });
    expect((await item(0, when(s.name, 'is', 'Roof'))).body).toMatchObject({ value: 1 });
    expect((await item(0, when(s.price, 'is', 21))).status).not.toBe(200);
    expect((await item(0, when(s.owner, 'hasAnyOf', [s.tower]))).status).not.toBe(200);
    expect((await item(1)).body).toMatchObject({ value: 7770777 + 8880888 });
    expect((await item(7)).code).toBe('notFound');
    // The number is there, and what it is made of only as far as the page shows it.
    expect((await s.records(link.secret, {}, { pageId: board, item: 0, tableId: s.clients })).code).toBe('notFound');
  });
  it('sees in an overview only pages of the link', async () => {
    const start = await s.page(overview(s.jobsPage, await s.page(list(s.jobs()), `${HIDDEN} page`)), 'Start');
    const link = await s.linkTo([start, s.jobsPage]);
    const seen = await s.look(link.secret, start);
    expect(seen.body.config.pageIds).toEqual([s.jobsPage]);
    expect(seen.text).not.toContain(HIDDEN);
  });
  it('is bound by rules for everyone on fields and records', async () => {
    await s.must('ada', 'PUT', `${s.inBase}/field-rules`, { principal: { type: 'everyone' }, fieldId: s.total, access: 'hidden' });
    await s.must('ada', 'PUT', `${s.inBase}/record-rules`, { principal: { type: 'everyone' }, tableId: s.tasks, records: when(s.name, 'is', 'Door') });
    const seen = await s.records(secret);
    expect([names(seen.body), seen.body.head.count, Object.keys(seen.body.records[0].fields).includes(s.total)]).toEqual([['Door'], 1, false]);
    expect((await s.record(secret, s.roof)).code).toBe('notFound');
    await s.dropRules();
  });
  it('gets neither a number nor an order from a field that a rule hides from everyone, and the page still filters by it', async () => {
    const hidden = (fieldId: Id<'field'>) => ({ fieldId, shown: false });
    const sum = { kind: 'number', source: source(s.tasks, [s.name, hidden(s.price)]), measure: { how: 'sum', fieldId: s.price } };
    const chart = { kind: 'chart', source: source(s.tasks, [s.name, hidden(s.price)]), measure: { how: 'count', fieldId: null }, shape: 'bar', groupBy: s.price, splitBy: null, interval: null };
    const board = await s.page(dashboard(sum, chart, { ...sum, measure: { how: 'count', fieldId: null } }), 'Hidden numbers');
    const sorted = (direction: string) => s.page(list(source(s.tasks, [s.name, hidden(s.price)], { sort: [{ fieldId: s.price, direction }], filter: when(s.price, 'lt', 30) })), `Sorted ${direction}`);
    const [up, down] = [await sorted('asc'), await sorted('desc')];
    await s.change(s.other, { [s.price]: 5 });
    const link = await s.linkTo([board, up, down]);
    const item = (index: number) => s.post('/view/item', { secret: link.secret, pageId: board, item: index, asked: { filter: null } });
    const all = async (pageId: string) => (await s.records(link.secret, {}, { pageId })).body.records.map((record: { id: string }) => record.id);
    expect([(await item(0)).body.value, await all(up), await all(down)]).toEqual([21 + 34 + 5, [s.other, s.roof], [s.roof, s.other]]);
    await s.must('ada', 'PUT', `${s.inBase}/field-rules`, { principal: { type: 'everyone' }, fieldId: s.price, access: 'hidden' });
    expect([(await item(0)).code, (await item(1)).code, (await item(2)).body.value]).toEqual(['notFound', 'notFound', 3]);
    const { config, problems, parts } = (await s.look(link.secret, board)).body;
    expect([config.items.map(({ kind }: { kind: string }) => kind), problems.map(({ path }: { path: unknown }) => path)]).toEqual([['text', 'text', 'number'], [['items', 0], ['items', 1]]]);
    expect(problems[0].message).toMatch(/can't be shown/);
    expect(JSON.stringify(parts)).not.toContain(s.price);
    // The filter goes on keeping "Door" out. The order is the same for both, whatever the price is.
    expect((await all(up)).toSorted()).toEqual([s.other, s.roof].toSorted());
    expect(await all(down)).toEqual(await all(up));
    expect((await s.records(link.secret, { sort: [{ field: s.price, direction: 'asc' }] }, { pageId: up })).status).not.toBe(200);
    await s.dropRules();
    await s.change(s.other, { [s.price]: 21 });
  });
  it('learns from nothing that somebody has changed a field that is not shown', async () => {
    const seen = async () => { const { list: _list, ...head } = (await s.records(secret)).body.head; const { readAt: _readAt, ...one } = (await s.record(secret, s.roof)).body; return JSON.stringify([head, (await s.records(secret)).body.records, one, (await s.look(secret)).body]); };
    const before = await seen();
    s.clock.ms += 1000;
    await s.change(s.roof, { [s.notes]: `${HIDDEN} once more` });
    expect(await seen()).toBe(before);
  });
  it('is asked for the exact shape of a request, and learns nothing from mistakes', async () => {
    for (const body of [{ secret }, { secret, pageId: s.jobsPage, viewId: newId('view') }, { secret, pageId: s.jobsPage, draft: true }]) expect((await s.post('/view/page', body)).code).toBe('invalidRequest');
    expect((await s.records(secret, { viewId: newId('view') })).code).toBe('invalidRequest');
    const answer = await fetch(`${s.running.url}/api/v1/view/page?page=${s.jobsPage}`, { method: 'POST', headers: { origin: s.running.url, 'content-type': 'application/json' }, body: JSON.stringify({ secret, pageId: s.jobsPage }) });
    expect(answer.status).toBe(400);
    expect((await s.post('/view/open', { secret }, { origin: 'https://elsewhere.example' })).code).toBe('wrongCsrfToken');
  });
});
