import { vi } from 'vitest';
import type { ApiRecord, BaseDescription, ExtensionUse } from '@sharetable/shared';

type Leaf = { field: string; operator: string; value?: unknown };
type Group = { match: 'all' | 'any'; items: (Leaf | Group)[] };
/** IDs as the real ones, so that a check of their form has something to check. */
export const rec = (name: string) => `rec${name.padEnd(14, '0')}`;

const COMPARE: Record<string, (cell: unknown, value: unknown) => boolean> = {
  is: (cell, value) => cell === value, isNot: (cell, value) => cell !== value, gt: (cell, value) => Number(cell) > Number(value), contains: (cell, value) => String(cell ?? '').toLowerCase().includes(String(value).toLowerCase()),
};
const meets = (group: Group | undefined, record: ApiRecord): boolean => !group || group.items.length === 0 || group.items[group.match === 'all' ? 'every' : 'some']((item) => (
  'items' in item ? meets(item, record) : COMPARE[item.operator]?.(record.fields[item.field], item.value) ?? false));

/** A base in memory that answers like the server: with the rights of the person, and without knowing anything of extensions and their places. */
export class FakeBase {
  readonly tables: Record<string, ApiRecord[]>;
  readonly asked: { route: string; table: string; query: string; body: any }[] = [];
  /** Refuses the next request that this says something about. */ refuse: (route: string, body: any) => { code: string; message: string; path?: unknown[] } | null = () => null;
  /** So long an answer is on its way. */ wait: (route: string, body: any) => number = () => 0;
  #readAt = 100;
  #made = 0;
  constructor(tables: Record<string, Record<string, Record<string, unknown>>>) {
    this.tables = Object.fromEntries(Object.entries(tables).map(([id, records]) => [id, Object.entries(records).map(([name, fields]) => ({ id: rec(name), number: 1, revision: 1, createdAt: '', fields }))]));
    vi.stubGlobal('fetch', async (address: string, init: { method: string; body?: string }) => {
      const [path = '', query = ''] = address.split('?');
      const [, table = '', rest = ''] = /\/tables\/([^/]+)\/(.*)$/.exec(path) ?? [];
      const route = `${init.method} ${rest || path.split('/').at(-1)}`;
      const body = init.body ? JSON.parse(init.body) : undefined;
      this.asked.push({ route, table, query, body });
      const ms = this.wait(route, body);
      if (ms > 0) await new Promise((done) => { setTimeout(done, ms); });
      const refused = this.refuse(route, body);
      return refused ? Response.json({ error: refused }, { status: 409 }) : Response.json(this.#answer(route, table, body));
    });
  }
  find(name: string): ApiRecord | undefined { return Object.values(this.tables).flat().find(({ id }) => id === rec(name)); }
  /** Requests that write something. */
  get written(): FakeBase['asked'] { return this.asked.filter(({ route }) => !route.endsWith('/list') && !route.startsWith('GET')); }
  #answer(route: string, table: string, body: any): unknown {
    this.#readAt += 1;
    const readAt = this.#readAt;
    const records = this.tables[table] ??= [];
    const cut = (record: ApiRecord, fields: string[] | undefined) => ({ ...record, fields: Object.fromEntries(Object.entries(record.fields).filter(([id]) => !fields || fields.includes(id))) });
    if (route.endsWith('/list')) {
      const found = records.filter((record) => meets(body.filter, record) && (!body.search || (body.fields as string[]).some((id) => COMPARE['contains']?.(record.fields[id], body.search))));
      for (const { field, direction } of (body.sort ?? []).toReversed()) found.sort((a, b) => String(a.fields[field]).localeCompare(String(b.fields[field])) * (direction === 'asc' ? 1 : -1));
      const near = body.near ? found.findIndex(({ id }) => id === body.near.id) : -1;
      const start = near >= 0 ? Math.max(0, near - body.near.lead) : body.start ?? 0;
      return { colors: [], head: { list: `list${readAt}`, count: found.length, groups: null, summaries: [] }, start, readAt, records: found.slice(start, start + body.size).map((record) => cut(record, body.fields)) };
    }
    if (route === 'POST records/delete') { this.tables[table] = records.filter(({ id }) => !body.ids.includes(id)); return { ids: body.ids }; }
    if (route === 'POST records') {
      const made = body.records.map(({ fields }: ApiRecord) => ({ id: rec(`new${this.#made += 1}`), number: 1, revision: 1, createdAt: '', fields }));
      records.push(...made);
      return { records: structuredClone(made), readAt };
    }
    if (route.startsWith('GET')) return { ...structuredClone(records.find(({ id }) => route.endsWith(id))), readAt };
    return { readAt, records: body.records.map(({ id, fields }: ApiRecord) => { const one = records.find((record) => record.id === id); if (one) { Object.assign(one.fields, fields); one.revision += 1; } return structuredClone(one); }) };
  }
}

const field = (id: string, type = 'text', options: object = {}, access = 'editable') => ({ id, name: `Name of ${id}`, type, options, access, revision: '1' });
const ALL = ['record.read', 'record.create', 'record.update', 'record.delete'];
/** Tasks and people of a base, as somebody sees them who may do everything in it. */
export const base = (permissions: string[] = ALL): BaseDescription => ({
  id: 'appA', name: 'Office', timeZone: 'Europe/Berlin', workspaceId: 'wspA', permissions, tables: [
    { id: 'tblTasks', name: 'Tasks', description: '', permissions, primaryFieldId: 'fldTitle', views: [],
      fields: [field('fldTitle'), field('fldState'), field('fldSecret'), field('fldHours', 'number', { precision: 0 }), field('fldWho', 'link', { tableId: 'tblPeople', single: false }), field('fldSum', 'formula', {}, 'editable')] },
    { id: 'tblPeople', name: 'People', description: '', permissions, primaryFieldId: 'fldName', views: [], fields: [field('fldName'), field('fldTeam')] },
  ],
}) as unknown as BaseDescription;

type SourceMore = { filter?: object | null; sort?: object[]; allowCreate?: boolean; allowDelete?: boolean };
type Shown = { fieldId: string; editable?: boolean; shown?: boolean; linkChoices?: object | null };
/** How an extension is connected: one table, under the key "tasks". */
export const use = (fields: Record<string, string[]>, shown: Shown[], more: SourceMore = {}, tableId = 'tblTasks'): ExtensionUse => ({ extensionId: 'extA', version: 1, settings: {}, sources: [{ key: 'tasks', fields, source: {
  tableId, filter: null, sort: [], allowCreate: false, allowDelete: false, allowComments: false, detailPageId: null, ...more, fields: shown.map((one) => ({ editable: false, shown: true, linkChoices: null, ...one })) } }] }) as unknown as ExtensionUse;
export const when = (...items: [string, string, unknown?][]) => ({ match: 'all', items: items.map(([fieldId, operator, value]) => ({ fieldId, operator, ...(value === undefined ? {} : { value }) })) });
