import { newId } from '@sharetable/shared';
import type { AutomationDraft, AutomationView, Id, RunView, Step, Trigger } from '@sharetable/shared';
import { expect } from 'vitest';
import type { Running, StartOptions } from '../../src/app/start.ts';
import { waitingBase } from '../../src/data/automations/waiting.ts';
import type { Gate } from '../../src/data/gate.ts';
import { savedAlone } from '../../src/db/together.ts';
import { updateRecords } from '../../src/data/records/write.ts';
import { PASSWORD } from '../accounts/world.ts';
import { ADMIN, browser, dataFolder, firstAdmin, startIn } from '../app/client.ts';
import type { Browser, Reply } from '../app/client.ts';
import { nextTurn } from '../automations/running.ts';
import { secretValues } from './secretValues.ts';

export type Office = Awaited<ReturnType<typeof office>>;
type Fields = Record<string, unknown>;
const select = (...names: string[]) => ({ options: names.map((name) => ({ id: newId('option'), name, color: 'blue' })) });

/** A whole server with invented tasks, used from outside. Ada owns it. The clock only moves when a test moves it. */
export async function office(more: Partial<StartOptions> = {}) {
  const clock = { ms: Date.parse('2026-12-14T09:00:00.000Z') };
  const folder = dataFolder();
  let running: Running = await startIn(folder, { clock: () => clock.ms, ...more });
  const { ada, workspaceId, baseId: base } = await firstAdmin(running);
  const people = new Map<string, { email: string; browser: Browser }>([['ada', { email: ADMIN.email, browser: ada }]]);
  const send = (who: string, method: string, path: string, body?: unknown): Promise<Reply> => {
    const person = people.get(who);
    if (!person) throw new Error(`Nobody is called ${who}`);
    return person.browser.send(method, path, body);
  };
  const must = async (who: string, method: string, path: string, body?: unknown): Promise<any> => {
    const reply = await send(who, method, path, body);
    if (reply.status !== 200) throw new Error(`${who} ${method} ${path}: ${reply.status} ${JSON.stringify(reply.body)}`);
    return reply.body;
  };
  const db = () => running.parts.store.db;
  const inBase = `/bases/${base}`;
  const text = (name: string) => ({ name, type: 'text', options: {} });
  const table = async (name: string, fields: object[]) => {
    const { id } = await must('ada', 'POST', `${inBase}/tables`, { name, fields });
    const rows = db().prepare('SELECT id FROM fields WHERE table_id = ? ORDER BY position').all(id);
    return { id: id as Id<'table'>, fields: rows.map((row) => row['id'] as Id<'field'>) };
  };
  const [tasks, log] = [await table('Tasks', [text('Name'), text('Notes'), { name: 'Hours', type: 'number', options: { precision: 1 } }]), await table('Log', [text('Entry')])];
  const [name, notes, hours] = tasks.fields as [Id<'field'>, Id<'field'>, Id<'field'>];
  const [entry] = log.fields as [Id<'field'>];
  const status = (await must('ada', 'POST', `${inBase}/tables/${tasks.id}/fields`, { name: 'Status', type: 'singleSelect', options: select('Open', 'Done') })).id as Id<'field'>;
  const all = `${inBase}/automations`;
  /** Again after a change of rights that ended the sessions. */
  const signIn = (who: string) => must(who, 'POST', '/session', { email: people.get(who)?.email, password: PASSWORD });

  return {
    clock, folder, signIn, base, workspaceId, inBase, send, must, all, tasks: tasks.id, log: log.id, name, notes, hours, status, entry,
    get running() { return running; },
    /** For a connection of their own. */ cookieOf: (who: string): string => people.get(who)?.browser.cookie() ?? '',
    /** What a script gets that may use them. */ secretValues: (names: readonly string[], baseId: string = base) => secretValues(running.parts, baseId as Id<'base'>, names),
    get db() { return db(); },
    /** Signed in. `role` in the base. `builds` automations and `scripts` them without being Owner. */
    async person(who: string, role: string | null, { builds = false, scripts = false } = {}): Promise<Id<'user'>> {
      const id = newId('user');
      const { accounts } = running.parts;
      const email = `${who}@example.com`;
      accounts.data.users.add({ id, email, name: who, passwordHash: await accounts.passwords.hash(PASSWORD), createdAt: new Date(clock.ms).toISOString() });
      people.set(who, { email, browser: browser(running.url) });
      if (role) await must('ada', 'PUT', `${inBase}/access`, { principal: { type: 'user', id }, scope: { level: 'base', id: base }, role });
      for (const permission of [...(builds ? ['automation.edit'] : []), ...(scripts ? ['script.edit'] : [])]) await must('ada', 'PUT', `${inBase}/permissions`, { principal: { type: 'user', id }, scope: { level: 'base', id: base }, permission });
      // Last, because a new Owner has to sign in again.
      await signIn(who);
      return id;
    },
    records: (tableId: string) => `${inBase}/tables/${tableId}/records`,
    async add(tableId: string, fields: Fields, who = 'ada'): Promise<Id<'record'>> { return (await must(who, 'POST', `${inBase}/tables/${tableId}/records`, { records: [{ fields }] })).records[0].id; },
    async change(id: string, fields: Fields, who = 'ada', tableId: string = tasks.id): Promise<void> { await must(who, 'PATCH', `${inBase}/tables/${tableId}/records`, { records: [{ id, fields }] }); },
    /** What Ada may do, inside the server. */
    gate(): Gate {
      const { store, accounts } = running.parts;
      const id = accounts.data.users.list().find((one) => one.name === ADMIN.name)?.id;
      const gate = id && store.gatesNow?.()(id);
      if (!gate) throw new Error('No gate');
      return gate;
    },
    /** A save in Tasks by somebody else, whose event still waits when the next line runs. */
    saveNow(id: Id<'record'>, fields: Fields): void { savedAlone(() => updateRecords(running.parts.store, this.gate(), { tableId: tasks.id, records: [{ id, fields }] })); },
    /** The cells of one field in the whole table. */
    async column(tableId: string, fieldId: string): Promise<unknown[]> { return (await must('ada', 'POST', `${inBase}/tables/${tableId}/records/query`, {})).records.map((record: { fields: Fields }) => record.fields[fieldId] ?? null); },
    /** Published and switched on. */
    async automation(trigger: Trigger, steps: Step[], called = 'A'): Promise<Id<'automation'>> {
      const { id } = await must('ada', 'POST', all, { name: called, draft: { trigger, steps } });
      await must('ada', 'POST', `${all}/${id}/publish`, { andSwitchOn: true });
      return id;
    },
    draft: (id: string, draft: AutomationDraft, who = 'ada'): Promise<AutomationView> => must(who, 'PATCH', `${all}/${id}`, { draft }),
    read: (id: string, who = 'ada'): Promise<AutomationView> => must(who, 'GET', `${all}/${id}`),
    run: (id: string, who = 'ada'): Promise<RunView> => must(who, 'GET', `${inBase}/runs/${id}`),
    async runs(query = ''): Promise<RunView[]> { return (await must('ada', 'GET', `${inBase}/runs${query}`)).runs; },
    /** Until every event is read and no run is left. */
    async settled(): Promise<void> {
      const waits = db().prepare("SELECT 1 FROM runs WHERE status IN ('queued', 'running')");
      // A script runs in a process of its own, which takes real time. Everything else only takes turns.
      for (const end = performance.now() + 25_000; waitingBase(db()) !== null || waits.get() !== undefined;) {
        if (performance.now() > end) throw new Error('It never ends');
        await nextTurn();
      }
    },
    /** The same data folder with a new server. Everyone signs in again. */
    async restart(meanwhile: () => void = () => {}): Promise<void> {
      await running.stop();
      meanwhile();
      running = await startIn(folder, { clock: () => clock.ms, ...more });
      for (const [who, person] of people) { person.browser = browser(running.url); await signIn(who); }
    },
  };
}
export async function refused(reply: Promise<Reply>, code: string, words?: string | RegExp): Promise<void> {
  const { body, code: got } = await reply;
  expect(got, JSON.stringify(body)).toBe(code);
  if (words) expect(body.error.message).toMatch(words);
}
