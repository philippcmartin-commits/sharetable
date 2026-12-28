import { constants } from 'node:os';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { aiProgram, only } from '../mcp/client.ts';
import { list, source } from '../pages/studio.ts';
import { house } from '../syncs/house.ts';
import { update } from '../automations/running.ts';
import { script } from '../scripts/world.ts';
import { HIDDEN, shop } from './shop.ts';
import type { Shop } from './shop.ts';

/** Not only people in the app change what a page shows. Whoever or whatever does it counts as the person it acts for: Ada may share, Dora may not. */
let s: Shop;
let page: Id<'page'>;
let link: { id: string; secret: string };
let label: Id<'field'>;
let plain: Id<'field'>;
let round = 0;
beforeAll(async () => {
  s = await shop({ scripts: { priority: constants.priority.PRIORITY_NORMAL } });
  await s.withoutGuest();
  await s.person('dora', 'creator');
  for (const permission of ['automation.edit', 'script.edit', 'token.create']) await s.must('ada', 'PUT', `${s.inBase}/permissions`, { principal: { type: 'user', id: s.people.get('dora') }, scope: { level: 'base', id: s.base }, permission });
  await s.signIn('dora');
  await s.must('ada', 'PATCH', '/ai/settings', { isOn: true, groups: only('read', 'records', 'structure', 'publishing') });
}, 60_000);
beforeEach(async () => {
  round += 1;
  label = await s.field(s.tasks, `Label ${round}`, 'formula', { formula: `{${s.name}} & "!"` });
  plain = await s.field(s.tasks, `Plain ${round}`, 'text');
  page = await s.page(list(source(s.tasks, [s.name, label, plain])), `Page ${round}`);
  link = await s.linkTo([page]);
});
const text = async () => { const { status, text: found } = await s.records(link.secret, {}, { pageId: page }); return status === 200 ? found : 'closed'; };
const tokenOf = async (who: string): Promise<string> => { await s.confirm(who); return (await s.must(who, 'POST', '/me/tokens', { name: `T${round}`, canWrite: true, baseIds: [s.base] })).secret; };
const byToken = async (secret: string, method: string, path: string, body?: unknown) => {
  const answer = await fetch(`${s.running.url}/api/v1${path}`, { method, headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const said = await answer.text();
  return { status: answer.status, body: said ? JSON.parse(said) : undefined };
};
const notes = () => ({ type: 'formula', options: { formula: `{${s.notes}}` } });

describe.each([['ada', true], ['dora', false]] as const)('for %s', (who, moves) => {
  const expected = async (): Promise<void> => { const found = await text(); expect(moves ? found.includes(`${HIDDEN} note`) : found === 'closed').toBe(true); };

  it('a token changes a field and publishes a page like the person, and makes no link', async () => {
    const secret = await tokenOf(who);
    expect((await byToken(secret, 'PATCH', `${s.inBase}/tables/${s.tasks}/fields/${label}`, { field: notes() })).status).toBe(200);
    await expected();
    await s.update(link.id, { pages: await s.seen([page]) });
    const saved = await byToken(secret, 'PATCH', s.at(page), { draft: list(source(s.tasks, [s.name, s.notes])) });
    expect([saved.status, saved.body.linkWarnings.length]).toEqual([200, 1]);
    expect((await byToken(secret, 'POST', `${s.at(page)}/publish`, { ifRevision: saved.body.revision })).status).toBe(200);
    await expected();
    for (const [method, path, body] of [['GET', s.linksAt], ['POST', s.linksAt, { name: 'x', expiresAt: null, pages: await s.seen([page]) }], ['PATCH', `${s.linksAt}/${link.id}`, { isOn: true }]] as const) {
      expect([method, (await byToken(secret, method, path, body)).status]).toEqual([method, 403]);
    }
  });
  it('a program with an AI does the same, and is told what it means', async () => {
    const ai = aiProgram(s.running.url, { authorization: `Bearer ${await tokenOf(who)}` });
    const place = { base_id: s.base, interface_id: s.portal, page_id: page };
    const changed = await ai.call('update_field', { base_id: s.base, table_id: s.tasks, field_id: label, type: 'formula', options: { formula: `{${s.notes}}` } });
    expect([changed.isError, changed.text]).toEqual([false, expect.stringMatching(moves ? /Everybody with a link/ : /left out of its links/)]);
    await expected();
    await s.update(link.id, { pages: await s.seen([page]) });
    const saved = await ai.call('update_page', { ...place, revision: (await ai.call('read_page', place)).data.revision, draft: { source: source(s.tasks, [s.name, s.notes]) } });
    expect([saved.isError, saved.text]).toEqual([false, expect.stringMatching(moves ? /Whoever has a link/ : /left out of its links/)]);
    expect((await ai.call('publish_page', { ...place, revision: saved.data.revision })).isError).toBe(false);
    await expected();
  });
  it('an automation and a script only write values, which a field that is shown is for', async () => {
    const trigger = { type: 'recordCreated', tableId: s.log } as const;
    const steps = [update(s.tasks, { k: 'value', value: s.roof }, { [plain]: { k: 'value', value: `by step ${round}` } }), script(`
      const table = base.getTable('Tasks');
      await table.updateRecordAsync('${s.door}', { 'Plain ${round}': 'by script ${round}' });
      let refused = '';
      try { await table.createFieldAsync('Made ${round}', 'text'); } catch (error) { refused = error.message; }
      if (!refused.includes("can't change tables and fields")) throw new Error(refused || 'It made a field');`)];
    const { id } = await s.must(who, 'POST', `${s.inBase}/automations`, { name: `A ${round}`, draft: { trigger, steps } });
    await s.must(who, 'POST', `${s.inBase}/automations/${id}/publish`, { andSwitchOn: true });
    await s.add(s.log, { [s.entry]: 'go' });
    await s.settled();
    const run = await s.run((await s.runs())[0]!.id);
    expect([run.status, run.steps.map(({ error }) => error)]).toEqual(['succeeded', [null, null]]);
    const found = await text();
    expect([found.includes(`by step ${round}`), found.includes(`by script ${round}`), found.includes(`${HIDDEN} note`)]).toEqual([true, true, false]);
    expect(s.db.prepare('SELECT 1 FROM fields WHERE name = ?').get(`Made ${round}`)).toBeUndefined();
    await s.must('ada', 'DELETE', `${s.inBase}/automations/${id}`);
  });
});

it('a sync that turns a field into a link leaves the page out, also for a keeper with the right, because nobody was asked', async () => {
  const h = await house();
  const { work } = h;
  work.db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('viewLinks', 'true')").run();
  const firms = await h.table(work.base, 'Firms', [{ name: 'Firm', type: 'text', options: {} }]);
  const to = await h.field(work.base, work.tasks, { name: 'For', type: 'link', options: { tableId: firms.id } });
  await work.add(work.tasks, { [work.name]: 'Poster', [to]: [await work.add(firms.id, { [firms.fields[0]!]: 'Birch' })] });
  const copy = await h.sync([work.name, to]);
  const inClients = `/bases/${h.clients}/interfaces`;
  const { id: portal } = await work.must('ada', 'POST', inClients, { name: 'Portal' });
  const draft = await work.must('ada', 'POST', `${inClients}/${portal}/pages`, { name: 'Jobs', draft: list(source(copy.tableId as Id<'table'>, [copy.of(work.name), copy.of(to)])) });
  await work.must('ada', 'POST', `${inClients}/${portal}/pages/${draft.id}/publish`, { ifRevision: draft.revision });
  const { versions } = await work.must('ada', 'POST', `${inClients}/${portal}/view-links/preview`, { pages: [{ pageId: draft.id }] });
  const { secret } = await work.must('ada', 'POST', `${inClients}/${portal}/view-links`, { name: 'L', expiresAt: null, pages: versions });
  const look = async (): Promise<string> => {
    const answer = await fetch(`${work.running.url}/api/v1/view/records`, { method: 'POST', headers: { origin: work.running.url, 'content-type': 'application/json' }, body: JSON.stringify({ secret, pageId: draft.id, tableId: copy.tableId, asked: {} }) });
    return answer.status === 200 ? answer.text() : 'closed';
  };
  expect(await look()).toContain('Birch');
  // What the source says anew comes along: that are values.
  await work.add(work.tasks, { [work.name]: `Sign ${newId('option')}` });
  await h.settled();
  expect(await look()).toContain('Sign');
  await h.sync([firms.fields[0]!], { from: firms.id });
  expect(JSON.parse(String(work.db.prepare('SELECT json_array(type) AS type FROM fields WHERE id = ?').get(copy.of(to))?.['type']))).toEqual(['link']);
  expect(await look()).toBe('closed');
}, 60_000);
