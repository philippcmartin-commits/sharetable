import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Id, PageDraft, PublishPlan } from '@sharetable/shared';
import { PASSWORD } from '../accounts/world.ts';
import type { Reply } from '../app/client.ts';
import { refused } from '../automationApi/office.ts';
import { ask } from '../forms/house.ts';
import { dashboard, list, source } from '../pages/studio.ts';
import { agency, is } from './agency.ts';
import type { Agency } from './agency.ts';

let a: Agency;
/** The page with invoices, which nobody has published yet. */
let billing: PageDraft;
let projects: Id<'page'>;
const bills = () => list(source(a.invoices, [a.number, a.sum]));
const publish = (one: Pick<PageDraft, 'id' | 'revision'>, open?: string[], who = 'ada'): Promise<Reply> => a.send(who, 'POST', `${a.at(one.id)}/publish`, { ifRevision: one.revision, ...(open ? { open } : {}) });
const restore = (id: string, open?: string[], who = 'ada'): Promise<Reply> => a.send(who, 'POST', `${a.inBase}/trash/restore`, { id, ...(open ? { open } : {}) });
const asks = async (reply: Promise<Reply>, tables: string[], words: RegExp | string = 'No rule would limit'): Promise<void> => {
  const { status, body } = await reply;
  expect([status, body.error?.code, body.error?.message]).toEqual([409, 'conflict', words instanceof RegExp ? expect.stringMatching(words) : expect.stringContaining(words)]);
  expect([body.error.path[0], [...body.error.path.slice(1)].sort()]).toEqual(['open', [...tables].sort()]);
};
const works = async (reply: Promise<Reply>): Promise<any> => { const { status, body } = await reply; expect([status, body?.error?.message]).toEqual([200, undefined]); return body; };
const idOf = (group: string) => a.rows(`SELECT id FROM groups WHERE name = '${group}'`)[0]?.['id'] as Id<'group'>;
const rule = (principal: object, tableId: string, records: unknown, open?: string[]) => a.send('ada', 'PUT', `${a.inBase}/record-rules`, { principal, tableId, records, ...(open ? { open } : {}) });
const ruleOf = (principalId: string, tableId: string) => String(a.rows(`SELECT id FROM record_rules WHERE principal_id = '${principalId}' AND table_id = '${tableId}'`)[0]?.['id']);
const reads = async (id: string, who = 'Acme') => (await a.as(who).send('GET', a.at(id))).status;

beforeEach(async () => {
  a = await agency();
  // Nobody has the interface but the client: the guest of the studio has no limits.
  a.db.exec("DELETE FROM role_grants WHERE scope_level = 'interface'");
  projects = await a.page(list(source(a.projects, [a.title])), 'Projects');
  const limits = [{ tableId: a.projects, records: is(a.client, 'Acme') }];
  await a.accept('Acme', await a.invite({ to: { email: 'acme@example.com' }, role: 'viewer', client: { group: { name: 'Acme' }, limits }, open: [] }));
  billing = await a.draft(bills(), 'ada', 'Billing');
});

describe('publishing a page with a table that nothing limits', () => {
  it('is refused until exactly this table is named, and leaves everything as it was', async () => {
    await asks(publish(billing), [a.invoices], 'No rule would limit “Acme”: they would see all records of “Invoices”.');
    expect([await reads(billing.id), (await a.readDraft(billing.id)).isPublished]).toEqual([404, false]);
    for (const wrong of [[a.projects], [a.projects, a.invoices], [a.tasks]]) await asks(publish(billing, wrong), [a.invoices]);
    await works(publish(billing, [a.invoices]));
    expect(await reads(billing.id)).toBe(200);
    expect(JSON.parse(String(a.rows("SELECT details FROM audit_log WHERE action = 'publishPage' ORDER BY rowid DESC")[0]?.['details']))).toMatchObject({ open: [a.invoices] });
  });
  it('is not asked once a rule limits them, and then nothing may be named', async () => {
    await works(rule({ type: 'group', id: idOf('Acme') }, a.invoices, is(a.owner, 'Acme')));
    await asks(publish(billing, [a.invoices]), [], 'nobody would see whole');
    await works(publish(billing));
  });
  it('asks about every page anew, also about what was open before anybody asked', async () => {
    await works(publish(billing, [a.invoices]));
    // As an installation has it that knew no question: it goes on working until somebody publishes.
    expect(await reads(billing.id)).toBe(200);
    const saved = (await works(a.save(billing.id, list(source(a.invoices, [a.number]))))) as PageDraft;
    await asks(publish(saved), [a.invoices]);
    // Another page of the same interface doesn't answer for this one.
    await works(publish(await a.readDraft(projects)));
  });
  it('asks about an item of a dashboard, about a table that shows only names, and not about a form that shows none', async () => {
    const numbers = await a.draft(dashboard({ kind: 'number', source: source(a.projects, []), measure: { how: 'count', fieldId: null } }));
    await works(publish(numbers));
    const more = dashboard({ kind: 'number', source: source(a.projects, []), measure: { how: 'count', fieldId: null } }, { kind: 'number', source: source(a.invoices, [{ fieldId: a.sum, shown: false }]), measure: { how: 'sum', fieldId: a.sum } });
    await asks(publish(await works(a.save(numbers.id, more))), [a.invoices]);
    await asks(publish(await a.draft(list(source(a.projects, [a.title, a.bills])))), [a.invoices]);
    await works(publish(await a.draft({ type: 'form', tableId: a.invoices, title: 'New', intro: '', thanks: '', fields: [ask(a.number)] })));
  });
  it('counts a group without members, a person, and an open invite with a role of its own', async () => {
    const pages = [{ id: idOf('Acme'), type: 'group' }, { id: a.people.get('guest'), type: 'user' }];
    a.db.exec("DELETE FROM role_grants WHERE scope_level = 'interface'");
    await works(publish(billing));
    await a.must('ada', 'DELETE', `${a.at(billing.id)}/publish`);
    a.db.exec('DELETE FROM group_members');
    for (const principal of pages) {
      await a.must('ada', 'PUT', `${a.inBase}/access`, { principal, scope: { level: 'interface', id: a.portal }, role: 'viewer' });
      await asks(publish(await a.readDraft(billing.id)), [a.invoices]);
      a.db.exec("DELETE FROM role_grants WHERE scope_level = 'interface'");
    }
    await a.invite({ to: { email: 'later@example.com' }, role: 'viewer', open: [] });
    await asks(publish(await a.readDraft(billing.id)), [a.invoices]);
    a.db.exec("UPDATE account_links SET expires_at = '2020-01-01T00:00:00.000Z'");
    await works(publish(await a.readDraft(billing.id)));
  });
  it('never asks about people who work in the base', async () => {
    a.db.exec("DELETE FROM role_grants WHERE scope_level = 'interface'");
    await a.person('ed', 'viewer');
    await a.role('ed', 'interface', a.portal, 'editor');
    await works(publish(billing));
  });
  it('notices a member of the group for whom another rule opens the table', async () => {
    await works(rule({ type: 'group', id: idOf('Acme') }, a.invoices, 'none'));
    const { id: userId } = a.rows("SELECT id FROM users WHERE email = 'acme@example.com'")[0] as { id: Id<'user'> };
    // The person sees nothing of it yet, so the rule opens nothing.
    await works(rule({ type: 'user', id: userId }, a.invoices, 'all'));
    await asks(publish(billing), [a.invoices], 'No rule would limit “Acme”');
  });
  it('is the same for a token, and says no names to whoever does not manage access', async () => {
    await a.person('cara', 'creator');
    await asks(publish(billing, undefined, 'cara'), [a.invoices], /limit people who have only an interface here: .*“Invoices”/);
    await a.must('ada', 'POST', '/session/confirm', { password: PASSWORD });
    const { secret } = await a.must('ada', 'POST', '/me/tokens', { name: 'Build', canWrite: true, baseIds: [a.base] });
    const byToken = async (open: string[]): Promise<Reply> => {
      const answer = await fetch(`${a.running.url}/api/v1${a.at(billing.id)}/publish`, { method: 'POST', headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' }, body: JSON.stringify({ ifRevision: billing.revision, open }) });
      const body = await answer.json() as { error?: { code: string } };
      return { status: answer.status, code: body.error?.code, body };
    };
    await asks(byToken([]), [a.invoices], 'people who have only an interface here');
    await works(byToken([a.invoices]));
  });
});

describe('the plan for publishing', () => {
  const plan = (who = 'ada'): Promise<PublishPlan> => a.must(who, 'POST', `${a.at(billing.id)}/publish/plan`, { ifRevision: billing.revision });
  it('says who would see what of this page, and publishes nothing', async () => {
    const invoices = { tableId: a.invoices, name: 'Invoices', as: 'records', totals: [], fixed: false };
    expect(await plan()).toEqual({ count: 1, open: [{ tableId: a.invoices, name: 'Invoices' }], clients: [{ kind: 'group', id: idOf('Acme'), name: 'Acme', members: 1, tables: [{ ...invoices, sees: 'all' }], before: [] }], links: null });
    expect([(await a.readDraft(billing.id)).isPublished, await reads(billing.id)]).toEqual([false, 404]);
    await works(publish(billing, [a.invoices]));
    expect((await plan()).clients?.[0]?.before).toEqual([a.invoices]);
    await works(rule({ type: 'group', id: idOf('Acme') }, a.invoices, 'none'));
    expect(await plan()).toMatchObject({ open: [], clients: [{ tables: [{ sees: 'none', fixed: true }] }] });
  });
  it('lists a person of a group only if they see more than the group', async () => {
    const { id } = a.rows("SELECT id FROM users WHERE email = 'acme@example.com'")[0] as { id: Id<'user'> };
    await works(rule({ type: 'group', id: idOf('Acme') }, a.invoices, 'none'));
    await works(rule({ type: 'user', id }, a.invoices, 'all'));
    expect((await plan()).clients).toMatchObject([{ kind: 'group', tables: [{ sees: 'none' }] }, { kind: 'person', name: 'Acme', tables: [{ sees: 'all', fixed: false }] }]);
  });
  it('names nobody to whoever does not manage access, and is closed like publishing', async () => {
    await a.person('cara', 'creator');
    expect(await plan('cara')).toEqual({ clients: null, count: 1, open: [{ tableId: a.invoices, name: 'Invoices' }], links: null });
    await a.person('ed', 'editor');
    await refused(a.send('ed', 'POST', `${a.at(billing.id)}/publish/plan`, { ifRevision: billing.revision }), 'notAllowed');
    await refused(a.send('ada', 'POST', `${a.at(billing.id)}/publish/plan`, { ifRevision: '99' }), 'conflict', 'Somebody else');
  });
});

describe('what comes back from the trash', () => {
  it.each<[string, () => string, () => string]>([['a page', () => a.at(billing.id), () => billing.id], ['an interface', () => a.inPortal, () => a.portal], ['a table', () => `${a.inBase}/tables/${a.invoices}`, () => a.invoices]])(
    '%s is refused until its open tables are named, and stays in the trash meanwhile', async (_, address, id) => {
      await works(publish(billing, [a.invoices]));
      await a.must('ada', 'DELETE', address());
      await asks(restore(id()), [a.invoices], '“Acme”');
      expect((await a.must('ada', 'GET', `${a.inBase}/trash`)).items.map((item: { id: string }) => item.id)).toContain(id());
      expect(await reads(billing.id)).toBe(id() === a.invoices ? 200 : 404);
      await works(restore(id(), [a.invoices]));
      expect(await reads(billing.id)).toBe(200);
    });
  it('a link field that shows the names of a table is asked about too', async () => {
    await works(publish(await a.draft(list(source(a.projects, [a.title, a.bills]))), [a.invoices]));
    await a.remove(a.projects, a.bills);
    await asks(restore(a.bills), [a.invoices]);
    await works(restore(a.bills, [a.invoices]));
  });
  it('a table that somebody does not see themselves, they cannot open either, not even by its ID', async () => {
    await works(publish(await a.draft(list(source(a.projects, [a.title, a.bills]))), [a.invoices]));
    await a.must('ada', 'DELETE', `${a.inBase}/tables/${a.projects}`);
    await a.person('cara', 'creator');
    await a.role('cara', 'table', a.invoices, 'none');
    for (const open of [undefined, [a.invoices]]) {
      const { status, body } = await restore(a.projects, open, 'cara');
      expect([status, body.error?.code, body.error?.message]).toEqual([403, 'notAllowed', expect.stringMatching(/somebody else has to do it/)]);
      expect(JSON.stringify(body)).not.toMatch(/Invoices|tbl/);
    }
  });
  it('what opens nothing comes back without a question, and so does a whole base as it was', async () => {
    await a.must('ada', 'DELETE', a.at(projects));
    await works(restore(projects));
    await works(publish(billing, [a.invoices]));
    await a.must('ada', 'DELETE', a.inBase);
    await works(a.send('ada', 'POST', '/trash/restore', { id: a.base }));
    expect(await reads(billing.id)).toBe(200);
  });
});

describe('a rule that kept somebody outside', () => {
  const remove = (principalId: string, tableId: string, open = '') => a.send('ada', 'DELETE', `${a.inBase}/rules/${ruleOf(principalId, tableId)}${open && `?open=${open}`}`);
  const seen = async () => (await a.as('Acme').send('POST', `${a.inBase}/tables/${a.projects}/records/list?page=${projects}`, {})).body.records.length;
  beforeEach(async () => { for (const name of ['Acme', 'Bolt']) await a.add(a.projects, { [a.title]: `Roof ${name}`, [a.client]: name }); });
  it('is not removed or widened to all records without naming the table', async () => {
    const group = { type: 'group', id: idOf('Acme') };
    await asks(remove(group.id, a.projects), [a.projects], 'No rule would limit “Acme”: they would see all records of “Projects”.');
    await asks(rule(group, a.projects, 'all'), [a.projects]);
    expect(await seen()).toBe(1);
    await works(rule(group, a.projects, 'all', [a.projects]));
    expect(await seen()).toBe(2);
    // Open is open: taking the rule away opens nothing more.
    expect((await remove(group.id, a.projects)).status).toBe(200);
    await works(rule(group, a.projects, is(a.client, 'Acme')));
    expect((await remove(group.id, a.projects, a.projects)).status).toBe(200);
    expect(await seen()).toBe(2);
    const [entry] = a.rows("SELECT details FROM audit_log WHERE action = 'removeRule' ORDER BY rowid DESC");
    expect(JSON.parse(String(entry?.['details']))).toMatchObject({ open: [a.projects] });
  });
  it('is not outdone by a rule for somebody else, for example for everyone', async () => {
    await asks(rule({ type: 'everyone' }, a.projects, 'all'), [a.projects]);
    await asks(rule({ type: 'role', id: 'viewer' }, a.projects, 'all'), [a.projects]);
    expect(await seen()).toBe(1);
    await works(rule({ type: 'everyone' }, a.projects, 'none'));
    await works(rule({ type: 'group', id: idOf('Acme') }, a.invoices, is(a.owner, 'Acme')));
    // Nothing published shows this table.
    expect((await remove(idOf('Acme'), a.invoices)).status).toBe(200);
  });
});

describe('a change of a field', () => {
  const change = (tableId: string, fieldId: string, field: object, more: object = {}) => a.send('ada', 'PATCH', `${a.inBase}/tables/${tableId}/fields/${fieldId}`, { field, ...more });
  it('that shows names of another table on a page is asked about', async () => {
    const page = await a.draft(list(source(a.projects, [a.title, a.notes])));
    await works(publish(page));
    const toLink = { type: 'link', options: { tableId: a.invoices, single: false } };
    await works(change(a.projects, a.notes, toLink, { dryRun: true }));
    await asks(change(a.projects, a.notes, toLink), [a.invoices]);
    expect((await a.must('ada', 'GET', a.inBase)).tables.find((one: { id: string }) => one.id === a.projects).fields.find((one: { id: string }) => one.id === a.notes).type).toBe('text');
    await works(change(a.projects, a.notes, toLink, { open: [a.invoices] }));
  });
  it('that a rule for people outside reads is told before, directly or through a formula', async () => {
    const WORDS = /decides what “Acme” see through an interface/;
    const warnings = async (fieldId: string, field: object) => [(await works(change(a.projects, fieldId, field, { dryRun: true }))).warnings.join(' '), (await a.must('ada', 'GET', `${a.inBase}/uses?id=${fieldId}`)).warnings.join(' ')];
    const toNumber = { type: 'number', options: { precision: 0 } };
    expect(await warnings(a.client, toNumber)).toEqual([expect.stringMatching(WORDS), expect.stringMatching(WORDS)]);
    expect(await warnings(a.notes, toNumber)).toEqual([expect.not.stringMatching(WORDS), expect.not.stringMatching(WORDS)]);
    await a.person('cara', 'creator');
    const told = (await a.must('cara', 'GET', `${a.inBase}/uses?id=${a.client}`)).warnings.join(' ');
    expect(told).toMatch(/decides what people from outside see/);
    expect(told).not.toContain('Acme');
    const whose = await a.field(a.projects, 'Whose', 'formula', { formula: '{Notes}', format: null });
    await works(rule({ type: 'group', id: idOf('Acme') }, a.projects, is(whose, 'Acme')));
    expect(await warnings(a.notes, toNumber)).toEqual([expect.stringMatching(WORDS), expect.stringMatching(WORDS)]);
    // A rule for people who work here is not about anybody outside.
    await works(rule({ type: 'group', id: idOf('Acme') }, a.projects, is(a.title, 'Acme')));
    await works(rule({ type: 'role', id: 'editor' }, a.projects, is(a.client, 'x')));
    expect(await warnings(a.client, toNumber)).toEqual([expect.not.stringMatching(WORDS), expect.not.stringMatching(WORDS)]);
  });
});

/** Every place that could open something. `RecordStore.structure` watches by itself. A new one goes through `Opening.watch`, or says here why it can't open a table to anybody outside. */
const WATCHED: Record<string, string> = {
  'access/changes/rules.ts': 'watched', 'access/changes/sharing.ts': 'named tables, by itself', 'access/restored.ts': 'a new base, which nobody has shared', 'data/access/rules.ts': 'the statements, for the files above',
  'data/accounts/holders.ts': 'a group or an account goes, see docs/known-limits.md', 'data/moving/duplicate/field.ts': 'in structure', 'data/moving/duplicate/rights.ts': 'in structure', 'data/pages/publish.ts': 'watched', 'data/pages/trash.ts': 'watched', 'data/structure/trash.ts': 'in structure',
};
it('knows every place that publishes, brings back or changes rules', () => {
  const root = join(import.meta.dirname, '../../src');
  const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.ts') && !name.includes('migrations')).map((name) => name.replaceAll('\\', '/'));
  const writing = /SET published = draft|UPDATE (?:interfaces|pages|tables|fields) SET deleted_at = NULL|(?:INTO|DELETE FROM|UPDATE) record_rules|'record_rules'|[sS]etRecordRule\(actor|\.saveRecordRule\(|store\.removeRule\(/;
  expect(files.filter((name) => writing.test(readFileSync(join(root, name), 'utf8'))).sort()).toEqual(Object.keys(WATCHED).sort());
});
