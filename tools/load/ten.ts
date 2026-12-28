import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { newId } from '../../packages/shared/src/index.ts';
import type { ApiRecord, BackupsAnswer, CreatedTable, MoveState, NewLink, QueryAnswer } from '../../packages/shared/src/index.ts';
import { startDemo } from '../browser/demo.ts';
import { Client } from '../browser/client.ts';
import { PEOPLE } from '../browser/demoData.ts';
import { fromFolder } from '../browser/launch.ts';
import { buildProgram, thisSystem } from '../build/program.ts';
import { root } from '../files.ts';
import { Ledger, Times } from './ledger.ts';
import { Person } from './person.ts';
import type { Place } from './person.ts';

const COUNT = 10;
/** Within a second, as section 6 of the requirements says. The rest is what people take for "at once". */
const LONGEST = { live: 1000, edit: 500, scroll: 1000 } as const;

const { values: options } = parseArgs({ options: { seconds: { type: 'string', default: '60' }, records: { type: 'string', default: '10000' } } });
const seconds = Number(options.seconds);
const say = (what: string): void => { console.log(`${(performance.now() / 1000).toFixed(0).padStart(4)} s  ${what}`); };
const program = join(root, 'dist/program');
say('Building the program');
await buildProgram(program, [thisSystem()]);
const copies = mkdtempSync(join(tmpdir(), 'sharetable-load-'));
mkdirSync(join(copies, 'backups'));
say('Starting it and filling a base');
const demo = await startDemo({ records: Number(options.records), launch: fromFolder(program) });
const { ada, ben, baseId, tables: { projects } } = demo;

/** Eight more people, a field for each, and an automation that notes every new record. */
async function setUp(): Promise<{ place: Place; clients: Client[]; log: CreatedTable }> {
  const clients = [ada, ben];
  await ben.send('POST', '/session', { email: PEOPLE[1].email, password: PEOPLE[1].password });
  for (let number = clients.length; number < COUNT; number += 1) {
    const { secret } = await ada.send<NewLink>('POST', '/users/invites', { email: `person${number}@example.com` });
    const client = new Client(demo.url);
    const password = `quiet lamps on ice ${number}`;
    await client.send('POST', '/invites/accept', { secret, name: `Person ${number}`, password });
    const { user } = await client.send<{ user: { id: string } }>('GET', '/session');
    await ada.send('PUT', `/bases/${baseId}/access`, { principal: { type: 'user', id: user.id }, scope: { level: 'base', id: baseId }, role: 'editor' });
    // A new role ends the session.
    await client.send('POST', '/session', { email: `person${number}@example.com`, password });
    clients.push(client);
  }
  const own: string[] = [];
  for (let number = 0; number < COUNT; number += 1) own.push((await ada.send('POST', `/bases/${baseId}/tables/${projects.id}/fields`, { name: `Count ${number}`, type: 'number', options: { precision: 0 } })).id);
  const log = await ada.send<CreatedTable>('POST', `/bases/${baseId}/tables`, { name: 'Log', fields: [{ name: 'Entry', type: 'text', options: {} }] });
  const [title = '', status = ''] = ['Title', 'Status'].map((name) => demo.fields.get(name) ?? '');
  const entry = (await ada.send<{ tables: { id: string; fields: { id: string }[] }[] }>('GET', `/bases/${baseId}`)).tables.find(({ id }) => id === log.id)?.fields[0]?.id ?? '';
  const draft = { trigger: { type: 'recordCreated', tableId: projects.id }, steps: [{ id: newId('step'), description: '', type: 'createRecord', tableId: log.id, fields: { [entry]: { k: 'ref', from: 'trigger', path: ['cells', title] } }, uniqueBy: [], whenExists: 'addOnly' }] };
  const automation = await ada.send<{ id: string }>('POST', `/bases/${baseId}/automations`, { name: 'Note new ones', draft });
  await ada.send('POST', `/bases/${baseId}/automations/${automation.id}/publish`, { andSwitchOn: true });
  return { place: { url: demo.url, baseId, tableId: projects.id, own, title, status }, clients, log };
}

/** What goes on beside the work of people: each begins when the one before it is over. */
async function besides(): Promise<string[]> {
  const done: string[] = [];
  const timed = async (what: string, work: () => Promise<boolean>): Promise<void> => {
    const start = performance.now();
    while (!await work()) await new Promise((resolve) => { setTimeout(resolve, 250); });
    done.push(`${what} ${((performance.now() - start) / 1000).toFixed(1)} s`);
    say(`${what} finished`);
  };
  const snapshot = await ada.send<MoveState>('POST', `/bases/${baseId}/snapshots`, { name: 'In the middle' });
  await timed('snapshot', async () => { const { status, problem } = await ada.send<MoveState>('GET', `/moves/${snapshot.id}`); if (problem) throw new Error(`Snapshot: ${problem}`); return status === 'ready'; });
  await ada.send('POST', '/session/confirm', { password: PEOPLE[0].password });
  await ada.send('PATCH', '/backups', { folders: [join(copies, 'backups')] });
  await ada.send('POST', '/backups/take');
  await timed('backup', async () => { const { running, folders } = await ada.send<BackupsAnswer>('GET', '/backups'); if (folders[0]?.problem) throw new Error(`Backup: ${folders[0].problem.reason}`); return running === null; });
  const all = `/bases/${baseId}/tables/${projects.id}/exports`;
  const { id } = await ada.send('POST', all, { viewId: null });
  await timed('export', async () => { const { status, problem } = await ada.send<{ status: string; problem: string | null }>('GET', `${all}/${id}/state`); if (problem) throw new Error(`Export: ${problem}`); return status === 'ready'; });
  return done;
}

async function everything(tableId: string): Promise<ApiRecord[]> {
  const found: ApiRecord[] = [];
  for (let cursor: string | null = null; ;) {
    const answer: QueryAnswer = await ada.send<QueryAnswer>('POST', `/bases/${baseId}/tables/${tableId}/records/query`, { pageSize: 1000, ...(cursor === null ? {} : { cursor }) });
    found.push(...answer.records);
    if (answer.cursor === null) return found;
    cursor = answer.cursor;
  }
}

const problems: string[] = [];
try {
  say('Inviting people');
  const { place, clients, log } = await setUp();
  const ledger = new Ledger();
  const people: Person[] = [];
  for (const [number, client] of clients.entries()) people.push(new Person(number, client, place, ledger, people));
  for (const person of people) await person.arrive();
  say('Everybody works');
  const own = performance.eventLoopUtilization();
  const end = performance.now() + seconds * 1000;
  const [beside] = await Promise.all([besides().catch((error: unknown) => { problems.push((error as Error).message); return []; }), ...people.map((person) => person.work(end))]);
  const busy = performance.eventLoopUtilization(own).utilization;
  say('Comparing');
  // What is on its way may still arrive.
  await new Promise((resolve) => { setTimeout(resolve, LONGEST.live * 2); });
  for (const person of people) person.leave();

  const all = new Map((await everything(projects.id)).map((record) => [record.id, record.fields]));
  const lost = ledger.expected.filter(({ record, field, value }) => all.get(record)?.[field] !== value).length;
  const made = [...all.values()].filter((fields) => String(fields[place.title]).startsWith('New from')).length;
  const noted = (await everything(log.id)).length;

  const times = Map.groupBy(people.flatMap((person) => [...person.times]), ([what]) => what);
  console.log(`${COUNT} people, ${seconds} s, ${all.size} records. This side was busy ${(busy * 100).toFixed(0)} % of the time. Beside it: ${beside.join(', ')}\n`);
  for (const what of [...times.keys()].sort()) {
    const together = new Times();
    for (const [, one] of times.get(what) ?? []) together.join(one);
    console.log(`${what.padEnd(14)}${together.text}`);
    const longest = LONGEST[what as keyof typeof LONGEST];
    if (longest !== undefined && together.at(0.99) > longest) problems.push(`"${what}" takes ${together.at(0.99).toFixed(0)} ms for one in a hundred. The limit is ${longest}.`);
  }
  console.log(`${'at the others'.padEnd(14)}${ledger.delays.text}\n`);
  if (ledger.delays.at(0.99) > LONGEST.live) problems.push(`A change needs ${ledger.delays.at(0.99).toFixed(0)} ms to reach another screen for one in a hundred. The limit is ${LONGEST.live}.`);
  if (ledger.neverSeen > 0) problems.push(`${ledger.neverSeen} changes never reached a screen that shows the record.`);
  if (lost > 0) problems.push(`${lost} of ${ledger.expected.length} cells don't have what was written last.`);
  if (made !== noted) problems.push(`${made} new records, but the automation noted ${noted}.`);
  const errors = Map.groupBy(people.flatMap((person) => person.errors), (error) => error);
  for (const [error, same] of errors) problems.push(`${same.length} times ${error}`);
  console.log(`${ledger.expected.length} cells were written and compared at the end, ${lost} lost. ${made} new records, ${noted} noted by the automation.`);
} finally {
  await demo.stop();
  rmSync(copies, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}
for (const problem of problems) console.error(`problem: ${problem}`);
process.exitCode = problems.length > 0 ? 1 : 0;
