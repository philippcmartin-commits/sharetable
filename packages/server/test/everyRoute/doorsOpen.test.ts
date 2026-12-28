import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MARK, newSite, upload } from './cast.ts';
import type { Reply, Site } from './cast.ts';
import { UNSEEN, addDoors, roleOnPortal } from './doors.ts';
import type { Doors } from './doors.ts';

let site: Site;
let doors: Doors;
/** Through the open page, as somebody who has nothing but a role on the interface. */
let ask: (method: string, path: string, body?: unknown) => Promise<Reply>;
let secrets: string[];
beforeEach(async () => {
  site = await newSite();
  doors = await addDoors(site);
  roleOnPortal(site.db, site.t, 'editor');
  secrets = [UNSEEN, site.t.notesField, doors.attic, doors.second, `${MARK} Projects`, `${MARK} Notes`];
  ask = async (method, path, body) => {
    const reply = await site.send('pageOnly', method, `${site.t.inTable}${path}?page=${doors.open}`, body);
    for (const secret of secrets) expect(reply.text, `${method} ${path}`).not.toContain(secret);
    return reply;
  };
});
afterEach(() => site.stop());
const must = async (reply: Promise<Reply>): Promise<any> => { const { status, body, text } = await reply; expect(status, text).toBe(200); return body; };
const names = (records: { fields: Record<string, unknown> }[]) => records.map((record) => record.fields[site.t.nameField]);

describe('through the page', () => {
  it('records, history, files, comments and buttons work, with the fields and records of the page and nothing else', async () => {
    const { t, send } = site;
    const one = `/records/${t.record}`;
    expect(names((await must(ask('POST', '/records/query', {}))).records)).toEqual([`${MARK} House`]);
    const listed = await must(ask('POST', '/records/list', { summaries: [{ field: t.nameField, kind: 'filled' }] }));
    expect([listed.head.count, listed.head.summaries]).toEqual([1, [1]]);
    const read = await must(ask('GET', one));
    expect(Object.keys(read.fields).sort()).toEqual([t.nameField, t.filesField, t.button].sort());

    const [file] = read.fields[t.filesField];
    expect(file.url).toContain(`?page=${doors.open}`);
    expect((await send('pageOnly', 'GET', file.url.replace('/api/v1', ''))).status).toBe(200);
    expect((await send('pageOnly', 'GET', file.url.replace('/api/v1', '').split('?')[0])).code).toBe('notFound');
    const added = await must(ask('POST', `${one}/fields/${t.filesField}/attachments`, upload()));
    expect((await send('pageOnly', 'GET', added.url.replace('/api/v1', ''))).status).toBe(200);

    await must(ask('PATCH', '/records', { records: [{ id: t.record, fields: { [t.nameField]: 'House 2' } }] }));
    // The note was written before, and nobody says that something is left out.
    const { entries } = await must(ask('GET', `${one}/history`));
    expect(new Set(entries.flatMap((entry: { changes: object }) => Object.keys(entry.changes)))).toEqual(new Set([t.nameField, t.filesField]));
    await must(ask('POST', `${one}/history/restore`, { entry: entries[0].id, fieldId: t.nameField, side: 'before' }));
    expect(names([await must(ask('GET', one))])).toEqual([`${MARK} House`]);

    const { id } = await must(ask('POST', `${one}/comments`, { text: 'Mine' }));
    await must(ask('PATCH', `${one}/comments/${id}`, { text: 'Mine too' }));
    await must(ask('GET', `${one}/comments/${id}/versions`));
    await must(ask('PUT', `${one}/comments/${id}/reactions`, { emoji: '👍', on: true }));
    expect((await must(ask('GET', `${one}/comments`))).comments).toHaveLength(2);
    await must(ask('DELETE', `${one}/comments/${id}`));

    const { runId } = await must(ask('POST', `${one}/clicks`, { fieldId: t.button }));
    await must(ask('GET', `${one}/clicks/${runId}`));
    const readOnly = doors.page(t.portal, doors.list({ fields: doors.list().source.fields.map((field) => ({ ...field, editable: field.fieldId !== t.button })) }));
    expect((await send('pageOnly', 'POST', `${t.inTable}${one}/clicks?page=${readOnly}`, { fieldId: t.button })).code).toBe('notAllowed');
    await must(ask('POST', '/records/delete', { ids: [t.record] }));
    expect((await ask('GET', one)).code).toBe('notFound');
  });
  it('nothing that somebody chooses can lean on a field that is not shown: it answers like a field that never was', async () => {
    const { t } = site;
    // An error names the field as the request did.
    secrets = [UNSEEN, doors.attic, doors.second];
    const by = (field: string) => ({
      filter: [{ filter: { match: 'all', items: [{ field, operator: 'contains', value: 'Under' }] } }], sort: [{ sort: [{ field, direction: 'asc' }] }], fields: [{ fields: [field] }],
      group: [{ group: [{ field, direction: 'asc' }] }], colors: [{ colors: [{ match: 'all', items: [{ field, operator: 'isEmpty' }] }] }], summaries: [{ summaries: [{ field, kind: 'filled' }] }],
    });
    const refusal = ({ code, body }: Reply) => [code, body.error.message, body.error.path];
    for (const hidden of [t.notesField, `${MARK} Notes`]) {
      const [mine, never] = [Object.values(by(hidden)).flat(), Object.values(by('fldAAAAAAAAAAAAAA')).flat()];
      for (const [at, body] of mine.entries()) expect(refusal(await ask('POST', '/records/list', body))).toEqual(refusal(await ask('POST', '/records/list', never[at])));
      for (const body of mine.slice(0, 3)) expect((await ask('POST', '/records/query', body)).code).toBe('notFound');
      for (const [method, body] of [['PATCH', { records: [{ id: t.record, fields: { [hidden]: 'x' } }] }], ['POST', { records: [{ fields: { [hidden]: 'x' } }] }]] as const) expect((await ask(method, '/records', body)).code).toBe('notFound');
    }
    expect((await must(ask('POST', '/records/query', { search: UNSEEN }))).records).toEqual([]);
    expect((await ask('POST', '/records/query', { viewId: t.view })).status).not.toBe(200);
  });
  it('a record that leaves the page by the change of the person is saved and not answered, and one that would never be on it is not created', async () => {
    const { t, db } = site;
    expect((await ask('POST', '/records', { records: [{ fields: { [t.nameField]: 'Garden' } }] })).code).toBe('notAllowed');
    expect((await must(ask('PATCH', '/records', { records: [{ id: t.record, fields: { [t.nameField]: 'Garden' } }] }))).records).toEqual([]);
    expect(String(db.prepare('SELECT cells FROM records WHERE id = ?').get(t.record)?.['cells'])).toContain('Garden');
    for (const [method, path, body] of [['GET', `/records/${t.record}`], ['GET', `/records/${t.record}/history`], ['GET', `/records/${t.record}/comments`], ['PATCH', '/records', { records: [{ id: t.record, fields: { [t.nameField]: 'House' } }] }]] as const) {
      expect((await ask(method, path, body)).code).toBe('notFound');
    }
  });
  it('a list or cursor from one page is unknown on another, although both show the same', async () => {
    const { t, send } = site;
    const twin = doors.page(t.portal, doors.list());
    const [first, second] = [`${t.inTable}/records/list?page=${doors.open}`, `${t.inTable}/records/list?page=${twin}`];
    const { head } = await must(send('pageOnly', 'POST', first, {}));
    expect((await send('pageOnly', 'POST', first, { list: head.list })).status).toBe(200);
    expect((await send('pageOnly', 'POST', second, { list: head.list })).body.error.path).toEqual(['list']);
  });
  it('an idempotency key belongs to the door as well', async () => {
    const { t, as } = site;
    const twin = doors.page(t.portal, doors.list());
    const { url, headers } = as('pageOnly');
    const create = async (page: string): Promise<any> => (await fetch(`${url}/api/v1${t.inTable}/records?page=${page}`, {
      method: 'POST', headers: { origin: url, ...headers, 'content-type': 'application/json', 'idempotency-key': 'one' }, body: JSON.stringify({ records: [{ fields: { [t.nameField]: 'House 3' } }] }),
    })).json();
    const first = await create(doors.open);
    expect((await create(doors.open)).records).toEqual(first.records);
    expect((await create(twin)).error.code).toBe('idempotencyMismatch');
  });
  it('an export has the fields and records of the page, is named after it, and belongs to its door', async () => {
    const { t, db, send } = site;
    roleOnPortal(db, t, 'owner');
    const { id } = await must(ask('POST', '/exports', { viewId: null }));
    let state = await must(ask('GET', `/exports/${id}/state`));
    while (state.status === 'running') state = await must(ask('GET', `/exports/${id}/state`));
    expect([state.status, state.records]).toEqual(['ready', 1]);
    expect(state.filename).toContain(`Page ${doors.open}`);
    const file = await ask('GET', `/exports/${id}`);
    expect(file.text.trim().split('\n')).toHaveLength(2);
    const twin = doors.page(t.portal, doors.list());
    for (const door of [`?page=${twin}`, `?page=${doors.open}&draft=1`, '']) for (const what of ['', '/state']) expect((await send('pageOnly', 'GET', `${t.inTable}/exports/${id}${what}${door}`)).code).toBe('notFound');
    // The page shows other records now, and the file still has the ones of before.
    db.prepare('UPDATE pages SET published = ? WHERE id = ?').run(JSON.stringify(doors.list({ filter: null })), doors.open);
    secrets = [];
    expect((await ask('GET', `/exports/${id}`)).code).toBe('notFound');
    const entries = db.prepare("SELECT details FROM audit_log WHERE action IN ('export', 'downloadExport') AND json_extract(details, '$.result') = 'done'").all();
    expect(entries.length).toBe(2);
    for (const { details } of entries) expect(JSON.parse(String(details)).pageId).toBe(doors.open);
  });
  it('an Owner who looks as this person sees the same and changes nothing', async () => {
    const { t, send } = site;
    await must(send('boss', 'POST', `/bases/${t.base}/view-as`, { userId: t.people.pageOnly }));
    const look = (body: object = {}) => send('boss', 'POST', `${t.inTable}/records/query?page=${doors.open}`, body);
    expect((await must(look())).records).toEqual((await must(ask('POST', '/records/query', {}))).records);
    expect((await send('boss', 'POST', `${t.inTable}/records/query?page=${doors.open}&draft=1`, {})).code).toBe('notFound');
    expect((await send('boss', 'POST', `${t.inTable}/records/query`, {})).code).toBe('notFound');
    expect((await send('boss', 'PATCH', `${t.inTable}/records?page=${doors.open}`, { records: [{ id: t.record, fields: {} }] })).code).toBe('notAllowed');
  });
});

it('the order of the page counts when the request names none, also by a field that is not shown', async () => {
  const { t, send } = site;
  await must(send('boss', 'POST', `${t.inTable}/records`, { records: [['House B', '1'], ['House C', '3'], ['House D', '2']].map(([name, note]) => ({ fields: { [t.nameField]: name, [t.notesField]: note } })) }));
  const source = doors.list().source;
  const page = doors.page(t.portal, doors.list({ fields: [...source.fields, { ...source.fields[0], fieldId: t.notesField, editable: false, shown: false }], sort: [{ fieldId: t.notesField, direction: 'desc' }] }));
  const order = async (what: 'query' | 'list', body: object) => names((await must(send('pageOnly', 'POST', `${t.inTable}/records/${what}?page=${page}`, body))).records);
  for (const what of ['query', 'list'] as const) {
    expect(await order(what, {})).toEqual([`${MARK} House`, 'House C', 'House D', 'House B']);
    expect(await order(what, { sort: [{ field: t.nameField, direction: 'asc' }] })).toEqual(['House B', 'House C', 'House D', `${MARK} House`]);
  }
});
