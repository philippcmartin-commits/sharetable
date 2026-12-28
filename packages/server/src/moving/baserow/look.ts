import { toldLeft } from '@sharetable/shared';
import type { BaserowLook, LeftOut } from '@sharetable/shared';
import { Leftovers } from '../../data/moving/parcel/left.ts';
import { cellIn, filesShape } from './assumptions.ts';
import { planFields } from './computed.ts';
import type { TableThere } from './computed.ts';
import { ownFileHosts } from './files.ts';
import { sayWhatIsNeverRead, tablesOf } from './read.ts';
import { BaserowServer } from './server.ts';
import type { ServerOptions } from './server.ts';
import { fits } from './shapes.ts';

const MOST_LEFT = 200;

/** What can be chosen, and for one database what would happen. Nothing is written. */
export async function lookAtBaserow(options: ServerOptions, databaseId: number | null): Promise<BaserowLook> {
  const server = new BaserowServer(options);
  const { databases } = await server.databases();
  const all = databases.map(({ id, name, workspace, tables }) => ({ id, name, workspace: workspace?.name ?? null, tables: tables.length }));
  const chosen = databases.find(({ id }) => id === databaseId);
  if (!chosen) return { databases: all, database: null };
  const left = new Leftovers();
  sayWhatIsNeverRead(server.kind, chosen, left);
  const [there, counts] = await tablesOf(server, chosen);
  const tables = planFields(there, left).map(({ fields }, at) => ({ name: there[at]!.name, fields: fields.length, records: counts[at]! }));
  const entries = left.entries;
  return {
    databases: all,
    database: {
      id: chosen.id, name: chosen.name, tables, fileHosts: await fileHostsOf(server, there),
      left: entries.slice(0, MOST_LEFT).map(({ original: _, ...one }): Omit<LeftOut, 'original'> => toldLeft(one)), leftCount: entries.length + left.more,
    },
  };
}

/** Other servers that hold files, as far as the first page of each table shows them. The person has to agree to them, because they are addresses that a server chose and not a person. */
async function fileHostsOf(server: BaserowServer, tables: readonly TableThere[]): Promise<string[]> {
  const own = ownFileHosts(server.origin);
  const isOwn = (host: string): boolean => own.some((one) => (one.startsWith('*.') ? host.endsWith(one.slice(1)) : one === host));
  const found = new Set<string>();
  for (const { id, fields } of tables) {
    const files = fields.filter(({ type }) => type === 'file');
    if (files.length === 0) continue;
    for await (const { rows } of server.rows(id, fields.filter(({ type }) => type !== 'file').map((field) => field.id))) {
      for (const row of rows) for (const field of files) for (const { url } of fits(filesShape, cellIn(row, field.id)) ?? []) {
        const host = URL.parse(url, server.origin)?.host ?? '';
        if (host !== '' && !isOwn(host)) found.add(host);
      }
      break;
    }
  }
  return [...found].slice(0, 20);
}
