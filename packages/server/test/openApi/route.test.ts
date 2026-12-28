import { expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { BaseDescription } from '@sharetable/shared';
import { PASSWORD } from '../accounts/world.ts';
import { ADMIN, browser, dataFolder, startIn } from '../app/client.ts';
import type { Browser } from '../app/client.ts';
import { fits } from './fits.ts';

/** One server for the whole file, like `everyRoute` does with its cast. */
const running = await startIn(dataFolder());
const boss = browser(running.url);
const viewer = browser(running.url);

/** Sends and checks it worked. */
const must = async <T>(who: Browser, method: string, path: string, body?: unknown): Promise<T> => {
  const reply = await who.send(method, path, body);
  if (reply.status !== 200) throw new Error(`${method} ${path}: ${reply.code}`);
  return reply.body as T;
};
/** For a route that wants the password again: enters it and sends again. */
const sendOrConfirm = async (method: string, path: string, body: unknown): Promise<void> => {
  const first = await boss.send(method, path, body);
  if (first.status === 200) return;
  expect(first.code, `cannot set up the rule: ${first.code}`).toBe('passwordNeeded');
  await must(boss, 'POST', '/session/confirm', { password: PASSWORD });
  await must(boss, method, path, body);
};

await must(boss, 'POST', '/setup', { code: running.setupCode, ...ADMIN });
const workspaceId = (await must<{ id: string }>(boss, 'POST', '/workspaces', { name: 'Studio' })).id;
const baseId = (await must<{ id: string }>(boss, 'POST', `/workspaces/${workspaceId}/bases`, { name: 'Work', timeZone: 'UTC' })).id;

// A second person, who reads the base as Viewer.
const viewerId = newId('user');
await running.parts.accounts.data.users.add({
  id: viewerId, email: 'viewer@example.com', name: 'Viewer',
  passwordHash: await running.parts.accounts.passwords.hash(PASSWORD), createdAt: running.parts.accounts.clock().toISOString(),
});
await sendOrConfirm('PUT', `/bases/${baseId}/access`, { principal: { type: 'user', id: viewerId }, scope: { level: 'base', id: baseId }, role: 'viewer' });

// A table to link to, and one with a field of every type.
const targets = await must<{ id: string }>(boss, 'POST', `/bases/${baseId}/tables`, {
  name: 'Targets',
  fields: [
    { name: 'Title', type: 'text', options: {} },
    { name: 'Amount', type: 'number', options: { precision: 2 } },
  ],
});
const targetsId = targets.id;
const [opt1, opt2] = [newId('option'), newId('option')];
const everything = await must<{ id: string }>(boss, 'POST', `/bases/${baseId}/tables`, {
  name: 'Everything',
  fields: [
    { name: 'Name', type: 'text', options: {} },
    { name: 'Secret', type: 'text', options: {} },
    { name: 'About', type: 'longText', options: {} },
    { name: 'Number', type: 'number', options: { precision: 2 } },
    { name: 'Money', type: 'currency', options: { precision: 2, symbol: '$' } },
    { name: 'Share', type: 'percent', options: { precision: 0 } },
    { name: 'Took', type: 'duration', options: { format: 'h:mm' } },
    { name: 'Stars', type: 'rating', options: { max: 5 } },
    { name: 'Done', type: 'checkbox', options: {} },
    { name: 'State', type: 'singleSelect', options: { options: [{ id: opt1, name: 'Open', color: 'red' }, { id: opt2, name: 'Done', color: 'green' }] } },
    { name: 'Tags', type: 'multiSelect', options: { options: [{ id: opt1, name: 'Open', color: 'red' }, { id: opt2, name: 'Done', color: 'green' }] } },
    { name: 'Day', type: 'date', options: { format: 'iso' } },
    { name: 'At', type: 'dateTime', options: { format: 'iso', hour12: false, timeZone: null } },
    { name: 'Owner', type: 'singleUser', options: {} },
    { name: 'Team', type: 'multiUser', options: {} },
    { name: 'Files', type: 'attachment', options: {} },
    { name: 'Site', type: 'url', options: {} },
    { name: 'Mail', type: 'email', options: {} },
    { name: 'Phone', type: 'phone', options: {} },
    { name: 'Linked', type: 'link', options: { tableId: targetsId, single: false, withReverse: false } },
    { name: 'Numbered', type: 'autonumber', options: {} },
    { name: 'Created', type: 'createdTime', options: { withTime: true } },
    { name: 'Changed', type: 'modifiedTime', options: { withTime: false, watchedFieldIds: null } },
    { name: 'By', type: 'createdBy', options: {} },
    { name: 'ChangedBy', type: 'modifiedBy', options: { watchedFieldIds: null } },
  ],
});
const everyId = everything.id;
const described = await must<BaseDescription>(boss, 'GET', `/bases/${baseId}`);
const every = described.tables.find((table) => table.id === everyId);
const targetTable = described.tables.find((table) => table.id === targetsId);
const fieldId = (name: string): string => {
  const field = every?.fields.find((one) => one.name === name);
  expect(field, `no field named ${name}`).toBeDefined();
  return field?.id ?? '';
};
const targetTitle = targetTable?.fields.find((one) => one.name === 'Title')?.id ?? '';
const targetAmount = targetTable?.fields.find((one) => one.name === 'Amount')?.id ?? '';
const linkId = fieldId('Linked');
// The calculated fields, one at a time, after the fields they read.
const add = async (name: string, type: string, options: unknown): Promise<string> =>
  (await must<{ id: string }>(boss, 'POST', `/bases/${baseId}/tables/${everyId}/fields`, { name, type, options })).id;
await add('Looked', 'lookup', { linkFieldId: linkId, targetFieldId: targetTitle, filter: null });
await add('How many', 'count', { linkFieldId: linkId, filter: null });
await add('Total', 'rollup', { linkFieldId: linkId, targetFieldId: targetAmount, formula: 'SUM(values)', filter: null });
await add('Answer', 'formula', { formula: '1 + 1', timeZone: 'UTC' });
await add('Go', 'button', { label: 'Go', color: 'red', automationId: null });

const targetRecord = await must<{ records: { id: string }[] }>(boss, 'POST', `/bases/${baseId}/tables/${targetsId}/records`, {
  records: [{ fields: { [targetTitle]: 'One', [targetAmount]: 5 } }],
});
const targetRecordId = targetRecord.records[0]?.id ?? '';
const adaId = (await must<{ user: { id: string } }>(boss, 'GET', '/session')).user.id;
await must(boss, 'POST', `/bases/${baseId}/tables/${everyId}/records`, {
  records: [{ fields: {
    [fieldId('Name')]: 'First', [fieldId('Secret')]: 'Hidden text', [fieldId('About')]: 'Long',
    [fieldId('Number')]: 3.5, [fieldId('Money')]: 12.34, [fieldId('Share')]: 0.5, [fieldId('Took')]: 3600, [fieldId('Stars')]: 4,
    [fieldId('Done')]: true, [fieldId('State')]: opt1, [fieldId('Tags')]: [opt1, opt2],
    [fieldId('Day')]: '2026-01-02', [fieldId('At')]: '2026-01-02T10:00:00.000Z',
    [fieldId('Owner')]: adaId, [fieldId('Team')]: [adaId],
    [fieldId('Site')]: 'https://example.com', [fieldId('Mail')]: 'ada@example.com', [fieldId('Phone')]: '+1 555 0100',
    [fieldId('Linked')]: [targetRecordId],
  } }],
});

// A field rule hides Secret from everyone but those who manage access.
await sendOrConfirm('PUT', `/bases/${baseId}/field-rules`, { principal: { type: 'everyone' }, fieldId: fieldId('Secret'), access: 'hidden' });

// The Viewer signs in after the grant and the rule, which end sessions when rights change.
await must(viewer, 'POST', '/session', { email: 'viewer@example.com', password: PASSWORD });

const getDoc = async (who: Browser): Promise<Record<string, unknown>> =>
  must<Record<string, unknown>>(who, 'GET', `/bases/${baseId}/openapi.json`);

it('a field rule hides a field from the file completely: not its ID, name or count', async () => {
  const text = JSON.stringify(await getDoc(viewer));
  expect(text).not.toContain(fieldId('Secret'));
  expect(text).not.toContain('Secret');
  // The Owner, who manages access, still sees it.
  expect(JSON.stringify(await getDoc(boss))).toContain('Secret');
});

it('names exactly the tables and fields the person can see', async () => {
  const seen = await must<BaseDescription>(viewer, 'GET', `/bases/${baseId}`);
  const doc = await getDoc(viewer);
  const paths = doc['paths'] as Record<string, unknown>;
  const ids = Object.keys(paths).map((path) => path.split('/')[6]);
  expect(new Set(ids)).toEqual(new Set(seen.tables.map((table) => table.id)));
  const schemas = (doc['components'] as Record<string, unknown>)['schemas'] as Record<string, unknown>;
  for (const table of seen.tables) {
    const schema = schemas[table.id] as Record<string, unknown>;
    const wrapper = (schema['properties'] as Record<string, unknown>)['fields'] as Record<string, unknown>;
    const properties = wrapper['properties'] as Record<string, unknown>;
    expect(Object.keys(properties).sort()).toEqual(table.fields.map((field) => field.id).sort());
  }
});

it('a record with every field type, as the API answers it, fits the schemas', async () => {
  const doc = await getDoc(boss);
  const schemas = (doc['components'] as Record<string, unknown>)['schemas'] as Record<string, unknown>;
  const resolve = (ref: string): unknown => {
    expect(ref.startsWith('#/components/schemas/')).toBe(true);
    const name = decodeURIComponent(ref.split('/').at(-1) ?? '');
    expect(schemas[name], `no schema named ${name}`).toBeDefined();
    return schemas[name];
  };
  const answer = await must<{ records: Record<string, unknown>[] }>(boss, 'POST', `/bases/${baseId}/tables/${everyId}/records/query`, {});
  const record = answer.records[0];
  expect(record).toBeDefined();
  fits(schemas[everyId], record, 'record', resolve);
  const fields = (record as Record<string, unknown>)['fields'] as Record<string, unknown>;
  expect(Object.keys(fields).length).toBe(30);
});
