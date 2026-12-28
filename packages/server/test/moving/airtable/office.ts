import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { newId } from '@sharetable/shared';
import type { AirtableLook, ArrivalReport, MoveState } from '@sharetable/shared';
import type { StartOptions } from '../../../src/app/start.ts';
import { PASSWORD } from '../../accounts/world.ts';
import { browser, dataFolder, firstAdmin, startIn } from '../../app/client.ts';
import type { Browser } from '../../app/client.ts';
import { id } from './base.ts';
import { fakeAirtable, TOKEN } from './fake.ts';
import type { FakeBase } from './fake.ts';

export const BASE = id('app', 'Invented');
/** Every file below a folder. */
export const allFiles = (folder: string): string[] => readdirSync(folder, { recursive: true, withFileTypes: true }).filter((one) => one.isFile()).map((one) => join(one.parentPath, one.name));
/** A server and an invented Airtable beside it. */
export async function importing(base: FakeBase, options: Parameters<typeof fakeAirtable>[1] = {}, more: Partial<StartOptions> = {}) {
  const airtable = await fakeAirtable(base, options);
  const folder = dataFolder();
  const running = await startIn(folder, { airtable: airtable.addresses, ...more });
  const { ada, workspaceId, baseId } = await firstAdmin(running);
  const inside = `/workspaces/${workspaceId}/airtable`;
  const body = { token: TOKEN, baseId: BASE, timeZone: 'Europe/Berlin' };
  const must = async (method: string, path: string, content?: unknown): Promise<any> => {
    const reply = await ada.send(method, path, content);
    if (reply.status !== 200) throw new Error(`${method} ${path}: ${reply.status} ${JSON.stringify(reply.body)}`);
    return reply.body;
  };
  return {
    airtable, folder, running, ada, workspaceId, otherBase: baseId, inside, body, must,
    look: (): Promise<AirtableLook> => must('POST', `${inside}/look`, body),
    start: (extra: object = {}): Promise<MoveState> => must('POST', `${inside}/import`, { ...body, comments: true, ...extra }),
    async over({ id: move }: MoveState): Promise<MoveState> { await running.parts.moving.settled(); return must('GET', `/moves/${move}`); },
    report: (made: string): Promise<ArrivalReport> => must('GET', `/bases/${made}/arrival`),
    /** Everything that a move could leave behind: rows of a base, files, work that was cut off. */
    left: () => ({
      bases: running.parts.store.db.prepare('SELECT count(*) AS n FROM bases').get()?.['n'], records: running.parts.store.db.prepare('SELECT count(*) AS n FROM records').get()?.['n'],
      people: running.parts.store.db.prepare('SELECT count(*) AS n FROM users WHERE came_with IS NOT NULL').get()?.['n'],
      files: ['attachments', 'moving'].flatMap((name) => { try { return allFiles(join(folder, name)); } catch { return []; } }),
    }),
    /** Signed in, with a role on the workspace if there is one. */
    async person(name: string, role: string | null): Promise<{ id: string; browser: Browser }> {
      const [person, { accounts }, email] = [newId('user'), running.parts, `${name}@example.org`];
      accounts.data.users.add({ id: person, email, name, passwordHash: await accounts.passwords.hash(PASSWORD), createdAt: new Date().toISOString() });
      if (role) await must('PUT', `/workspaces/${workspaceId}/access`, { principal: { type: 'user', id: person }, scope: { level: 'workspace', id: workspaceId }, role });
      const own = browser(running.url);
      await own.send('POST', '/session', { email, password: PASSWORD });
      return { id: person, browser: own };
    },
    async records(made: string, tableId: string): Promise<any[]> {
      const all: any[] = [];
      let cursor: string | null = null;
      do {
        const page: any = await must('POST', `/bases/${made}/tables/${tableId}/records/query`, { pageSize: 1000, namesInAnswer: true, ...(cursor ? { cursor } : {}) });
        all.push(...page.records);
        ({ cursor } = page);
      } while (cursor);
      return all;
    },
  };
}
export type ImportOffice = Awaited<ReturnType<typeof importing>>;
