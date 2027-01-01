import { beforeAll, describe, expect, it } from 'vitest';
import type { Id, PageView } from '@toastable/shared';
import { shop } from '../viewLinks/shop.ts';
import type { Shop } from '../viewLinks/shop.ts';
import { dashboard, list, source, studio } from './studio.ts';
import type { Studio } from './studio.ts';

/** Which fields stand beside each other in an open record. Only looks, but it names fields, and nobody may hear of one that they don't see. */
let o: Studio;
let [state, reason, town, secret] = [] as unknown as Id<'field'>[] as [Id<'field'>, Id<'field'>, Id<'field'>, Id<'field'>];
beforeAll(async () => {
  o = await studio();
  [state, reason, town, secret] = [await o.field(o.tasks, 'State', 'text'), await o.field(o.tasks, 'Reason', 'text'), await o.field(o.tasks, 'Town', 'text'), await o.field(o.tasks, 'Secret', 'text')];
}, 60_000);
const rowsIn = ({ config }: Pick<PageView, 'config'>) => (config as unknown as { source: { rows?: string[][] } }).source.rows;
const from = (rows: string[][], ...unseen: Id<'field'>[]) => source(o.tasks, [o.name, state, reason, town, ...unseen.map((fieldId) => ({ fieldId, shown: false }))], { rows });
const record = (rows: string[][], ...unseen: Id<'field'>[]) => ({ type: 'record', source: from(rows, ...unseen), buttons: [] });

describe('the rows of an open record', () => {
  it('go to readers as they were made, also for a list on a dashboard', async () => {
    const rows = [[state, o.name], [reason]];
    expect(rowsIn(await o.read(await o.page(record(rows))))).toEqual(rows);
    const item = { kind: 'list', source: from(rows), layout: { as: 'grid', group: [], rowHeight: 'short' } };
    const { config } = await o.read(await o.page(dashboard(item)));
    expect((config as unknown as { items: { source: object }[] }).items[0]?.source).toMatchObject({ rows });
  });
  it('are not there where nobody made any', async () => {
    const plain = list(source(o.tasks, [o.name, state]));
    const { id, config } = await o.draft(plain);
    expect(JSON.stringify([config, await o.readDraft(id)])).not.toContain('"rows"');
    expect(String(o.db.prepare('SELECT draft FROM pages WHERE id = ?').get(id)?.['draft'])).not.toContain('"rows"');
    expect(JSON.stringify(await o.read(await o.page(plain)))).not.toContain('"rows"');
  });
  it('name no field that the page only uses, and close up', async () => {
    const read = await o.read(await o.page(record([[state, secret], [reason], [o.name, town]], secret)));
    expect(rowsIn(read)).toEqual([[state], [reason], [o.name, town]]);
    expect(JSON.stringify(read)).not.toContain(secret);
  });
  it('name no field that a rule hides from this reader', async () => {
    const id = await o.page(record([[state, reason], [town]]));
    await o.person('late', null);
    await o.role('late', 'interface', o.portal, 'viewer');
    await o.fieldRule('late', reason, 'hidden');
    await o.fieldRule('late', town, 'hidden');
    const read = await o.read(id, 'late');
    expect(rowsIn(read)).toEqual([[state]]);
    for (const hidden of [reason, town]) expect(JSON.stringify(read)).not.toContain(hidden);
    expect(rowsIn(await o.read(id))).toEqual([[state, reason], [town]]);
  });
  it('name no field that was deleted, and the draft can still be saved with it', async () => {
    const gone = await o.field(o.tasks, 'Gone', 'text');
    const config = { type: 'record', source: source(o.tasks, [o.name, state, gone], { rows: [[gone, state], [o.name]] }), buttons: [] };
    const id = await o.page(config);
    await o.remove(o.tasks, gone);
    const read = await o.read(id);
    expect(rowsIn(read)).toEqual([[state], [o.name]]);
    expect(JSON.stringify(read)).not.toContain(gone);
    expect((await o.save(id, { ...config, description: 'Still here' })).status).toBe(200);
  });
  it.each([
    ['a field that isn\'t on the page', () => [[state, secret]], 'is used but not in the list of fields'], ['a field twice', () => [[state], [reason, state]], 'twice'],
    ['a field twice in one row', () => [[state, state]], 'twice'], ['five in a row', () => [[o.name, state, reason, town, secret]], ''], ['an empty row', () => [[state], []], ''],
    ['something that is no ID', () => [['State']], ''], ['a button, which only looks like a field in the window', () => [['fld~go']], ''],
  ])('refuse %s', async (_, rows, says) => {
    const { status, body } = await o.send('ada', 'POST', `${o.inPortal}/pages`, { name: 'Page', draft: record(rows()) });
    expect(status).toBe(400);
    expect(JSON.stringify(body)).toContain(says);
  });
});

describe('through a link', () => {
  let s: Shop;
  let go: Id<'field'>;
  beforeAll(async () => { s = await shop(); go = await s.field(s.tasks, 'Go', 'button', { label: 'Go', color: 'blue', automationId: null }); }, 60_000);
  const page = (rows?: string[][]) => ({
    type: 'record', buttons: [], source: source(s.tasks, [s.name, s.stage, s.files, go, { fieldId: s.owner, shown: false }], rows ? { rows } : {}),
  });
  it('a stranger gets them without what the page only uses, without buttons, and without what a rule for everyone hides', async () => {
    const id = await s.page(page([[s.owner, s.stage], [go], [s.name, s.files]]));
    const { secret: link } = await s.linkTo([id]);
    const first = await s.look(link, id);
    expect(rowsIn(first.body)).toEqual([[s.stage], [s.name, s.files]]);
    for (const hidden of [s.owner, go]) expect(first.text).not.toContain(hidden);
    s.db.prepare("INSERT INTO field_rules (id, principal_type, principal_id, field_id, access) VALUES ('rulAAAAAAAAAAAAAA', 'everyone', '', ?, 'hidden')").run(s.files);
    // The rule closes the link until somebody says yes to it again; what comes then is cut by it.
    const { secret: anew } = await s.linkTo([id]);
    const second = await s.look(anew, id);
    expect(rowsIn(second.body)).toEqual([[s.stage], [s.name]]);
    expect(second.text).not.toContain(s.files);
    await s.dropRules();
  });
  it('other rows close no link, but another field does', async () => {
    const id = await s.page(page());
    const { secret: link } = await s.linkTo([id]);
    // By somebody who may not share it, so nothing says yes on the way.
    await s.person('dora', 'creator');
    const change = async (config: object) => { await s.save(id, config, 'dora'); expect((await s.publish(await s.readDraft(id), 'dora')).status).toBe(200); };
    for (const rows of [[[s.name, s.stage]], [[s.stage], [s.files, s.name]]]) {
      await change(page(rows));
      const { status, body } = await s.look(link, id);
      expect([status, rowsIn(body)]).toEqual([200, rows]);
    }
    await change({ ...page(), source: source(s.tasks, [s.name, s.stage, s.files, s.notes]) });
    expect((await s.look(link, id)).status).toBe(404);
  });
});
