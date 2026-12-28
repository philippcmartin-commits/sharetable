import { beforeAll, describe, expect, it } from 'vitest';
import type { AirtableLook, LeftOut } from '@sharetable/shared';
import { sendJson } from '../web/client.ts';
import { id, inventedBase, T } from './base.ts';
import { TOKEN } from './fake.ts';
import { BASE, importing } from './office.ts';
import type { ImportOffice } from './office.ts';

let o: ImportOffice;
let look: AirtableLook;
let asked: string[];
beforeAll(async () => {
  o = await importing(inventedBase(40), { asEvents: true });
  look = await o.look();
  asked = o.airtable.asked.map(({ path, tool }) => tool ?? path);
});

describe('the dry run', () => {
  it('reads the tables and the list of automations, and no record', () => {
    expect(asked).toEqual(['/v0/meta/whoami', '/v0/meta/bases', `/v0/meta/bases/${BASE}/tables`, '/mcp', '/mcp', 'list_automations']);
    expect(o.airtable.wrong).toEqual([]);
  });
  it('says what is there', () => {
    expect(look).toMatchObject({
      base: { id: BASE, name: 'Invented base' }, tables: [{ name: 'Projects', fields: 42, views: 3 }, { name: 'Tasks', fields: 5, views: 1 }, { name: 'Rooms', fields: 2, views: 0 }],
      automations: 1, mayRead: { records: true, comments: true }, recordsPerSecond: 400, commentedPerSecond: 4, more: 0,
    });
  });
  it('says the same about tables, fields and views as the import does', async () => {
    const move = await o.over(await o.start());
    const about = ({ left }: { left: LeftOut[] }): string[] => left.filter(({ what }) => !['automation', 'step', 'person'].includes(what)).map(({ where, what, how, why }) => [where, what, how, why].join(' | ')).sort();
    expect(about(look).length).toBeGreaterThan(15);
    expect(about(look)).toEqual(about(await o.report(move.baseId!)));
  });
  it('leaves nothing here', () => { expect(o.running.parts.store.db.prepare("SELECT count(*) AS n FROM bases WHERE name = 'Invented base'").get()).toEqual({ n: 1 }); });
  it('says what the token may not read', async () => {
    o.airtable.state.scopes = ['schema.bases:read'];
    expect((await o.look()).mayRead).toEqual({ records: false, comments: false });
    o.airtable.state.scopes = ['schema.bases:read', 'data.records:read', 'data.recordComments:read'];
  });
  it('works without automations', async () => {
    o.airtable.state.fault = ({ tool }, response) => { if (!tool) return false; sendJson(response, {}, 403); return true; };
    const without = await o.look();
    o.airtable.state.fault = null;
    expect(without.automations).toBeNull();
    expect(without.left).toContainEqual(expect.objectContaining({ where: 'Automations', how: 'missing' }));
  });
});

describe('refusals', () => {
  const send = (path: string, body: object) => o.ada.send('POST', `${o.inside}/${path}`, body);
  it('the list of bases', async () => { expect((await send('bases', { token: TOKEN })).body).toEqual({ bases: [{ id: BASE, name: 'Invented base' }] }); });
  it('a wrong token, a base that it can’t see', async () => {
    const wrong = await send('bases', { token: 'patWrongOne.000000' });
    expect(wrong).toMatchObject({ status: 422, code: 'invalidValue', body: { error: { path: ['token'] } } });
    expect(await send('look', { ...o.body, baseId: id('app', 'Elsewhere') })).toMatchObject({ status: 422, body: { error: { path: ['baseId'] } } });
    expect(JSON.stringify(wrong.body)).not.toContain('patWrongOne');
  });
  it.each([['bases', { token: 'has a space in it' }], ['bases', { token: 'line\r\nX-Evil: 1' }], ['bases', { token: 7 }], ['look', { token: TOKEN, baseId: '../../meta', timeZone: 'UTC' }], ['import', { token: TOKEN, baseId: BASE, timeZone: 'Nowhere', comments: true }], ['bases', { token: TOKEN, more: 1 }]])('%s with %j is not sent on', async (path, body) => {
    const before = o.airtable.asked.length;
    const reply = await send(path, body);
    expect(reply.status).toBeGreaterThanOrEqual(400);
    expect(reply.status).toBeLessThan(500);
    expect(o.airtable.asked).toHaveLength(before);
    expect(JSON.stringify(reply.body)).not.toContain(TOKEN.slice(4, 30));
  });
  it('a server that doesn’t answer: soon, and without a guess', async () => {
    o.airtable.state.fault = (_one, response) => { response.destroy(); return true; };
    const reply = await send('look', o.body);
    o.airtable.state.fault = null;
    expect(reply).toMatchObject({ status: 503, code: 'busy' });
    expect(o.airtable.clock.waits.slice(-10).reduce((sum, ms) => sum + ms, 0)).toBeLessThan(40_000);
  });
  it('tables whose description is damaged', async () => {
    const answers = [{ tables: [{ id: 7 }, { id: T.tasks, name: 'Only this', fields: [{ id: 'x' }, { id: 'fldInvented00001', name: 'Name', type: '__proto__', options: { __proto__: null, choices: 7 } }], views: [null, { id: 'v', name: 'V', type: 'constructor' }] }] }, { tables: [] }];
    for (const answer of answers) {
      o.airtable.state.fault = ({ path }, response) => { if (!path.endsWith('/tables')) return false; sendJson(response, answer); return true; };
      const { tables, left } = await o.look();
      expect(tables).toEqual(answer.tables.length > 0 ? [{ name: 'Only this', fields: 1, views: 1 }] : []);
      if (answer.tables.length > 0) expect(left.filter(({ why }) => why.includes('can’t be read'))).toHaveLength(3);
    }
    o.airtable.state.fault = null;
  });
});
