import { cpSync } from 'node:fs';
import { TOKEN_RIGHTS, newId } from '@toastable/shared';
import type { Id } from '@toastable/shared';
import type { StartOptions } from '../../src/app/start.ts';
import type { Database } from '../../src/db/open.ts';
import { ADMIN, dataFolder, startIn } from '../app/client.ts';
import { PASSWORD } from '../accounts/world.ts';
import { sentPicture } from '../looks/picture.ts';

/** Everyone who could send a request. */
export const ACTORS = [
  'stranger', /** Signed in, no role anywhere. */ 'outsider', /** "No access" given directly, Editor through a group. */ 'shutOut',
  'viewer', 'commenter', 'editor', 'creator', 'owner', /** First admin: Owner of the workspace, manages users and settings. */ 'boss',
  /** Manages users, has no role anywhere. */ 'manager', /** Viewer on the one table. */ 'tableOnly', /** Viewer on an interface. */ 'pageOnly',
  /** A role made here: reads and deletes records, nothing else. */ 'archivist', /** Manages the settings, has no role anywhere. */ 'settingsOnly',
  /** Tokens of the Owner. */ 'readToken', 'writeToken', /** Writes, but for another base. */ 'otherToken', /** Writes, but its owner may no longer make tokens. */ 'lapsedToken',
  /** Every right, but only in the one table. */ 'tableToken', /** Every right, but only in the table beside it. */ 'besideToken', /** An Owner who looks at the base as the Viewer. */ 'viewingAs',
] as const;
export type ActorName = (typeof ACTORS)[number];
/** In every name and value of the base. Whoever may not see the base must never get an answer with it. */
export const MARK = 'Topsecret';

export interface Reply { status: number; code: string | undefined; body: any; text: string }
export type Send = (actor: ActorName, method: string, path: string, body?: unknown) => Promise<Reply>;
export type Things = Awaited<ReturnType<typeof build>>['things'];
export interface Site { send: Send; /** For a request without `send`. */ as(actor: ActorName): { url: string; headers: Record<string, string> }; db: Database; t: Things; stop(): Promise<void> }

const headers = new Map<ActorName, Record<string, string>>([['stranger', {}]]);
const sender = (url: string): Send => async (actor, method, path, body) => {
  const isForm = body instanceof FormData;
  const answer = await fetch(`${url}/api/v1${path}`, {
    method, body: body === undefined ? null : isForm ? body : JSON.stringify(body),
    headers: { origin: url, ...headers.get(actor), ...(body === undefined || isForm ? {} : { 'content-type': 'application/json' }) },
  });
  const text = await answer.text();
  const parsed = answer.headers.get('content-type')?.includes('json') && text ? JSON.parse(text) : undefined;
  if (parsed?.csrfToken && answer.headers.getSetCookie().length > 0 && !headers.has(actor)) {
    headers.set(actor, { cookie: answer.headers.getSetCookie().map((line) => line.split(';')[0]).join('; '), 'x-csrf-token': parsed.csrfToken });
  }
  return { status: answer.status, code: parsed?.error?.code, body: parsed, text };
};
export const upload = (): FormData => { const form = new FormData(); form.append('file', new Blob(['%PDF-1.4 x'], { type: 'application/pdf' }), `${MARK}.pdf`); return form; };

const GRID = { type: 'grid', filter: null, sort: [], fields: [], color: null, group: [], rowHeight: 'short' };
/** One data folder with everything in it. Each test takes a copy, so nobody finds what another one left. */
const template = dataFolder();
const built = await build();
async function build() {
  const running = await startIn(template);
  const send = sender(running.url);
  const { accounts, store: { db } } = running.parts;
  const must = async (...request: Parameters<Send>) => {
    const reply = await send(...request);
    if (reply.status !== 200) throw new Error(`${request.slice(0, 3).join(' ')}: ${reply.text}`);
    return reply.body;
  };
  await must('boss', 'POST', '/setup', { code: running.setupCode, ...ADMIN });

  const people = {} as Record<ActorName | 'neutral' | 'second', Id<'user'>>;
  for (const name of ['outsider', 'shutOut', 'viewer', 'commenter', 'editor', 'creator', 'owner', 'manager', 'tableOnly', 'pageOnly', 'viewingAs', 'archivist', 'settingsOnly', 'lapsedToken', 'neutral', 'second'] as const) {
    people[name] = newId('user');
    accounts.data.users.add({ id: people[name], email: `${name.toLowerCase()}@example.com`, name, passwordHash: await accounts.passwords.hash(PASSWORD), createdAt: accounts.clock().toISOString() });
  }
  people.boss = db.prepare('SELECT id FROM users WHERE email = ?').get(ADMIN.email)?.['id'] as Id<'user'>;
  const grant = (who: string, level: string, scope: string, role: string): Id<'grant'> => {
    const id = newId('grant');
    db.prepare("INSERT INTO role_grants (id, principal_type, principal_id, scope_level, scope_id, role, created_at) VALUES (?, ?, ?, ?, ?, ?, 't')").run(id, who.startsWith('grp') ? 'group' : 'user', who, level, scope, role);
    return id;
  };

  const place = { workspace: (await must('boss', 'POST', '/workspaces', { name: `${MARK} Studio` })).id, goneWorkspace: (await must('boss', 'POST', '/workspaces', { name: `${MARK} Closed` })).id };
  const makeBase = async (name: string) => (await must('boss', 'POST', `/workspaces/${place.workspace}/bases`, { name: `${MARK} ${name}`, timeZone: 'UTC' })).id as string;
  const [base, otherBase, goneBase] = [await makeBase('Work'), await makeBase('Elsewhere'), await makeBase('Old')];
  const text = (name: string) => ({ name: `${MARK} ${name}`, type: 'text', options: {} });
  const makeTable = async (name: string) => must('boss', 'POST', `/bases/${base}/tables`, { name: `${MARK} ${name}`, fields: [text('Name'), text('Notes'), { name: `${MARK} Files`, type: 'attachment', options: {} }] });
  const table = (await makeTable('Projects')).id as string;
  const placesTable = (await makeTable('Second table')).id as string;
  const goneTable = (await makeTable('Gone')).id as string;
  const [nameField, notesField, filesField] = db.prepare('SELECT id FROM fields WHERE table_id = ? ORDER BY position').all(table).map((row) => String(row['id'])) as [string, string, string];
  const inTable = `/bases/${base}/tables/${table}`;
  const [record, goneRecord] = (await must('boss', 'POST', `${inTable}/records`, { records: ['House', 'Gone'].map((name) => ({ fields: { [nameField]: `${MARK} ${name}` } })) })).records.map((one: { id: string }) => one.id) as [string, string];
  const attachment = (await must('boss', 'POST', `${inTable}/records/${record}/fields/${filesField}/attachments`, upload())).id as string;
  await must('boss', 'PATCH', `${inTable}/records`, { records: [{ id: record, fields: { [filesField]: [attachment] } }] });
  const comment = (await must('boss', 'POST', `${inTable}/records/${record}/comments`, { text: `${MARK} words` })).id as string;
  const view = (await must('boss', 'POST', `${inTable}/views`, { name: `${MARK} All`, config: GRID })).id as string;
  await must('boss', 'POST', `${inTable}/records/delete`, { ids: [goneRecord] });
  await must('boss', 'DELETE', `/bases/${base}/tables/${goneTable}`);
  await must('boss', 'DELETE', `/bases/${goneBase}`);
  await must('boss', 'DELETE', `/workspaces/${place.goneWorkspace}`);

  const [crew, quiet] = [(await must('boss', 'POST', '/groups', { name: 'Crew' })).id, (await must('boss', 'POST', '/groups', { name: 'Quiet' })).id] as [Id<'group'>, Id<'group'>];
  await must('boss', 'PATCH', `/groups/${crew}`, { userIds: [people.shutOut] });
  const portal = newId('interface');
  db.prepare("INSERT INTO interfaces (id, base_id, name, position, created_at) VALUES (?, ?, ?, 1, 't')").run(portal, base, 'Portal');
  grant(crew, 'base', base, 'editor');
  grant(people.shutOut, 'base', base, 'none');
  for (const role of ['viewer', 'commenter', 'editor', 'creator', 'owner'] as const) grant(people[role], 'base', base, role);
  grant(people.viewingAs, 'base', base, 'owner');
  grant(people.tableOnly, 'table', table, 'viewer');
  grant(people.pageOnly, 'interface', portal, 'viewer');
  const grants = { workspace: grant(people.second, 'workspace', place.workspace, 'viewer'), base: grant(people.second, 'base', base, 'viewer') };
  accounts.data.holders.grantInstallation(people.manager, 'users.manage', 't');
  accounts.data.holders.grantInstallation(people.settingsOnly, 'settings.manage', 't');
  const ownRole = (await must('boss', 'POST', '/roles', { name: 'Archivist', rank: 30, permissions: ['record.read', 'record.delete'] })).id as string;
  grant(people.archivist, 'base', base, ownRole);
  const lapsing = grant(people.lapsedToken, 'base', base, 'owner');

  for (const name of ['outsider', 'shutOut', 'viewer', 'commenter', 'editor', 'creator', 'owner', 'manager', 'tableOnly', 'pageOnly', 'viewingAs', 'archivist', 'settingsOnly', 'lapsedToken'] as const) {
    await must(name, 'POST', '/session', { email: `${name.toLowerCase()}@example.com`, password: PASSWORD });
  }
  const everybody = { type: 'everyone' };
  const rule = (await must('boss', 'PUT', `/bases/${base}/field-rules`, { principal: everybody, fieldId: notesField, access: 'readOnly' })).id as string;
  const separate = {
    workspace: (await must('boss', 'PUT', `/workspaces/${place.workspace}/permissions`, { principal: { type: 'user', id: people.second }, scope: { level: 'workspace', id: place.workspace }, permission: 'export' })).id as string,
    base: (await must('boss', 'PUT', `/bases/${base}/permissions`, { principal: { type: 'user', id: people.second }, scope: { level: 'base', id: base }, permission: 'export' })).id as string,
    installation: (await must('boss', 'PUT', '/installation-permissions', { principal: { type: 'user', id: people.second }, permission: 'users.manage' })).id as string,
  };
  const role = (await must('boss', 'POST', '/roles', { name: 'Reader', rank: 15, permissions: ['record.read'] })).id as string;
  const invite = await must('boss', 'POST', '/users/invites', { email: 'new@example.com', groupIds: [] });
  const reset = await must('boss', 'POST', `/users/${people.neutral}/reset`);
  for (const [name, as, canWrite, inside] of [['readToken', 'owner', false, base], ['writeToken', 'owner', true, base], ['otherToken', 'boss', true, otherBase], ['lapsedToken', 'lapsedToken', true, base]] as const) {
    const made = await must(as, 'POST', '/me/tokens', { name, canWrite, baseIds: [inside] });
    headers.set(name, { authorization: `Bearer ${made.secret}` });
  }
  for (const [name, tableId] of [['tableToken', table], ['besideToken', placesTable]] as const) {
    const made = await must('owner', 'POST', '/me/tokens', { name, canWrite: false, tables: [{ tableId, rights: [...TOKEN_RIGHTS] }] });
    headers.set(name, { authorization: `Bearer ${made.secret}` });
  }
  db.prepare("UPDATE role_grants SET role = 'editor' WHERE id = ?").run(lapsing);
  await must('viewingAs', 'POST', `/bases/${base}/view-as`, { userId: people.viewer });
  const secret = (await must('boss', 'POST', `/bases/${base}/secrets`, { name: `${MARK}_key`, value: `${MARK} value 1`, sharing: { with: 'everybody' } })).id as string;
  const linkField = (await must('boss', 'POST', `${inTable}/fields`, { name: `${MARK} Place`, type: 'link', options: { tableId: placesTable } })).id as string;
  // The server names the other side after this table, which must not stand in the way of tests that look for its name.
  const otherSide = JSON.parse(String(db.prepare('SELECT options FROM fields WHERE id = ?').get(linkField)?.['options'])).reverseFieldId as string;
  await must('boss', 'PATCH', `/bases/${base}/tables/${placesTable}/fields/${otherSide}`, { field: { name: `${MARK} Back` } });
  // What the form shows to strangers has no mark: its own words, and the one record that it offers.
  const placeName = String(db.prepare('SELECT primary_field_id FROM tables WHERE id = ?').get(placesTable)?.['primary_field_id']);
  await must('boss', 'POST', `/bases/${base}/tables/${placesTable}/records`, { records: ['Open house', `${MARK} House`].map((name) => ({ fields: { [placeName]: name } })) });
  const picture = (await must('boss', 'POST', `/bases/${base}/pictures?place=${base}`, sentPicture())).id as string;
  await must('boss', 'PATCH', `/bases/${base}`, { look: { logo: picture } });
  await must('boss', 'PATCH', `/bases/${base}/interfaces/${portal}`, { look: { banner: picture } });
  const question = (fieldId: string, label: string, more = {}) => ({ fieldId, label, required: false, showIf: null, linkChoices: null, ...more });
  const offered = { match: 'all', items: [{ fieldId: placeName, operator: 'contains', value: 'Open' }] };
  const formParts = { title: 'Say hello', intro: '', thanks: 'Thank you', look: { logo: picture }, fields: [question(nameField, 'Your name'), question(filesField, 'Your files'), question(linkField, 'Where', { linkChoices: offered })] };
  const form = (await must('boss', 'POST', `${inTable}/views`, { name: `${MARK} Form`, config: { type: 'form', ...formParts } })).id as string;
  const formPage = newId('page');
  const formPageConfig = JSON.stringify({ type: 'form', tableId: table, ...formParts });
  db.prepare("INSERT INTO pages (id, interface_id, name, position, draft, published, created_at) VALUES (?, ?, ?, 1, ?, ?, 't')").run(formPage, portal, 'Form', formPageConfig, formPageConfig);
  const formLink = await must('boss', 'POST', `/bases/${base}/forms/${form}/links`, { name: `${MARK} Fair` });
  const button = (await must('boss', 'POST', `${inTable}/fields`, { name: `${MARK} Go`, type: 'button', options: { label: `${MARK} Go`, color: 'blue', automationId: null } })).id as string;
  // Right before the end, so that nothing here starts it.
  const [automation, run] = [newId('automation'), newId('run')];
  const definition = JSON.stringify({ trigger: { type: 'buttonClicked', tableId: table }, steps: [{ id: newId('step'), type: 'updateRecord', description: '', tableId: table, recordId: { k: 'ref', from: 'trigger', path: ['id'] }, fields: { [notesField]: { k: 'value', value: `${MARK} done` } } }] });
  db.prepare("INSERT INTO automations (id, base_id, name, draft, live_version, state, position, created_at) VALUES (?, ?, ?, ?, 1, 'on', 1, '2026-12-01T00:00:00.000Z')").run(automation, base, `${MARK} Mover`, definition);
  db.prepare("INSERT INTO automation_versions (automation_id, version, definition, kind, created_at) VALUES (?, 1, ?, 'published', 't')").run(automation, definition);
  db.prepare(`INSERT INTO runs (id, automation_id, version, start_key, record_id, trigger_data, cause, status, queued_at, started_at, finished_at)
    VALUES (?, ?, 1, 'person:1', ?, '{}', ?, 'succeeded', ?4, ?4, ?4)`.replaceAll('?4', "'2026-12-01T00:00:00.000Z'")).run(run, automation, record, JSON.stringify({ userId: people.boss, via: 'app' }));
  db.prepare("UPDATE fields SET options = json_set(options, '$.automationId', ?) WHERE id = ?").run(automation, button);
  const pageOf = (name: string, config: object): Id<'page'> => {
    const id = newId('page');
    db.prepare("INSERT INTO pages (id, interface_id, name, position, draft, published, created_at) VALUES (?, ?, ?, 1, ?3, ?3, 't')".replace('?, ?, ?, 1', '?1, ?2, ?4, 1')).run(id, portal, JSON.stringify({ description: '', ...config }), name);
    return id;
  };
  // Its name stands above it wherever it runs, also for somebody who has only the interface.
  const extensions = `/workspaces/${place.workspace}/extensions`;
  const [extension, goneExtension] = [(await must('boss', 'POST', extensions, { name: 'Board', description: `${MARK} plans` })).id, (await must('boss', 'POST', extensions, { name: `${MARK} Old board` })).id] as [string, string];
  await must('boss', 'POST', `${extensions}/${extension}/publish`, { ifRevision: '1', note: `${MARK} first` });
  await must('boss', 'DELETE', `${extensions}/${goneExtension}`);
  const use = { extensionId: extension, version: 1, sources: [], settings: {} };
  const extensionPlace = (await must('boss', 'POST', `/bases/${base}/extension-places`, { name: `${MARK} Place`, use })).id as string;
  const from = { tableId: table, filter: null, sort: [], fields: [], allowCreate: false, allowDelete: false, allowComments: false, detailPageId: null };
  const pages = {
    board: pageOf('Board', { type: 'extension', ...use }),
    start: pageOf('Start', { type: 'overview', text: 'Hello', pageIds: [] }),
    numbers: pageOf('Numbers', { type: 'dashboard', items: [{ kind: 'number', title: 'How many', width: 3, height: 'low', source: from, measure: { how: 'count', fieldId: null } }] }),
    files: pageOf('Files', { type: 'record', source: { ...from, fields: [{ fieldId: filesField, editable: false }] }, buttons: [] }),
    actions: pageOf('Actions', { type: 'record', source: from, buttons: [{ id: 'go', label: 'Go', automationId: automation }] }),
    changed: pageOf('Changed', { type: 'record', source: { ...from, fields: [{ fieldId: linkField, editable: true, linkChoices: offered }], allowCreate: true, allowDelete: true }, buttons: [] }),
  };
  // Everybody with the link looks at all of them, and whoever changes it is asked for nothing that they lack.
  db.prepare("INSERT INTO settings (key, value) VALUES ('viewLinks', 'true'), ('viewLinksMayChange', 'true')").run();
  const linked = Object.values(pages).map((pageId) => ({ pageId, extension: true }));
  const { versions } = await must('boss', 'POST', `/bases/${base}/interfaces/${portal}/view-links/preview`, { pages: linked });
  const viewLink = await must('boss', 'POST', `/bases/${base}/interfaces/${portal}/view-links`, { name: `${MARK} For clients`, expiresAt: null, pages: linked.map((page) => ({ ...page, ...versions.find(({ pageId }: { pageId: string }) => pageId === page.pageId) })) });
  const changing = { pages: [{ pageId: pages.changed }], mayChange: true, mayDelete: true };
  const seen = (await must('boss', 'POST', `/bases/${base}/interfaces/${portal}/view-links/preview`, changing)).versions;
  const changeSecret = String((await must('boss', 'POST', `/bases/${base}/interfaces/${portal}/view-links`, { ...changing, name: `${MARK} For helpers`, expiresAt: null, pages: seen })).secret);
  await must('boss', 'POST', `/bases/${base}/snapshots`, { name: `${MARK} Before` });
  await running.parts.moving.settled();
  const snapshot = String(db.prepare('SELECT id FROM snapshots').get()?.['id']);
  await running.stop();
  return { things: {
    snapshot, extension, goneExtension, extensionPlace,
    ...place, base, otherBase, goneBase, table, goneTable, placesTable, nameField, notesField, filesField, record, goneRecord, attachment, comment, view, crew, quiet, grants, rule, separate, role, people,
    automation, run, button, secret, portal, pages,
    linkField, picture, form, formPage, formLink: String(formLink.id), formSecret: String(formLink.secret), viewLink: String(viewLink.id), viewSecret: String(viewLink.secret), changeSecret,
    inviteSecret: String(invite.secret), resetSecret: String(reset.secret), inTable,
  } };
}
export const gridView = (personal: boolean) => ({ name: 'View', personal, config: GRID });

/** A server of its own with a copy of everything. Everyone is still signed in. */
export async function newSite(more: Partial<StartOptions> = {}): Promise<Site> {
  const folder = dataFolder();
  cpSync(template, folder, { recursive: true });
  const running = await startIn(folder, more);
  return { send: sender(running.url), as: (actor) => ({ url: running.url, headers: headers.get(actor) ?? {} }), db: running.parts.store.db, t: built.things, stop: running.stop };
}
