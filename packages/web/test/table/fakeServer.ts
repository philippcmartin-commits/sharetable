import { vi } from 'vitest';
import type { ApiRecord } from '@sharetable/shared';

/** A server with one table, in memory. Sorted by the field "fldSort", in batches as the real one, and with the same errors. */
export class FakeServer {
  records: ApiRecord[] = [];
  trash: ApiRecord[] = [];
  readAt = 100;
  lists = new Map<string, string[]>();
  /** Route and body of every request. */ asked: { method: string; path: string; body: any }[] = [];
  /** Refuses every request that this says something about. */ refuse: (path: string, body: any) => { code: string; path?: unknown[]; retryAfter?: number } | null = () => null;
  /** Answers wait until `go` is called. */ isSlow = false;
  readonly #waiting: (() => void)[] = [];
  constructor(count: number) {
    this.records = Array.from({ length: count }, (_, index) => ({ id: `rec${index}`, number: index, revision: 1, createdAt: '', fields: { fldName: `Name ${index}`, fldSort: index } }));
    vi.stubGlobal('fetch', async (address: string, init: { method: string; body?: string }) => {
      const body = init.body ? JSON.parse(init.body) : undefined;
      this.asked.push({ method: init.method, path: address, body });
      // The page of an interface behind it, if there is one.
      const url = address.replace(/\?.*$/, '');
      const refused = this.refuse(url, body) ?? (init.method === 'PATCH' ? this.#conflict(body) : null) ?? this.#missing(url, body);
      const answer = refused ? Response.json({ error: { message: refused.code, ...refused } }, { status: 409 }) : Response.json(this.#answer(init.method, url, body));
      if (this.isSlow) await new Promise<void>((resolve) => { this.#waiting.push(resolve); });
      return answer;
    });
  }
  /** Somebody else changes it. */
  change(id: string, fields: Record<string, unknown>): void { const record = this.find(id); if (record) this.#write(record, fields); }
  /** Which revision changed which fields, as the events of the real server. It doesn't look at who it was. */ readonly #events = new Map<string, { revision: number; fields: string[] }[]>();
  #write(record: ApiRecord, fields: Record<string, unknown>): void {
    Object.assign(record.fields, fields); record.revision += 1;
    this.#events.set(record.id, [...this.#events.get(record.id) ?? [], { revision: record.revision, fields: Object.keys(fields) }]);
  }
  #conflict(body: any): { code: string; path: unknown[] } | null {
    const at = body.records.findIndex(({ id, fields, ifRevision }: any) => ifRevision !== undefined && (this.#events.get(id) ?? []).some((event) => event.revision > ifRevision && event.fields.some((field) => field in fields)));
    return at < 0 ? null : { code: 'conflict', path: ['records', at] };
  }
  #missing(url: string, body: any): { code: string; path: unknown[] } | null {
    const place = url.endsWith('/delete') ? this.records : url.endsWith('/restore') ? this.trash : null;
    const at = place && body.ids ? body.ids.findIndex((id: string) => !place.some((record) => record.id === id)) : -1;
    return at < 0 ? null : { code: 'notFound', path: ['ids', at] };
  }
  go(): void { for (const resolve of this.#waiting.splice(0)) resolve(); }
  find(id: string): ApiRecord | undefined { return this.records.find((record) => record.id === id); }
  #answer(method: string, url: string, body: any): unknown {
    this.readAt += 1;
    const { readAt } = this;
    if (url.endsWith('/list')) {
      if (body.replaces) this.lists.delete(body.replaces);
      const isNew = body.list === undefined;
      if (isNew) this.lists.set(`list${readAt}`, this.records.toSorted((a, b) => Number(a.fields['fldSort']) - Number(b.fields['fldSort'])).map(({ id }) => id));
      const list = body.list ?? `list${readAt}`;
      const ids = this.lists.get(list) ?? [];
      const start = body.near && ids.includes(body.near.id) ? Math.max(0, ids.indexOf(body.near.id) - body.near.lead) : body.start ?? 0;
      return { colors: [], head: isNew ? { list, count: ids.length, groups: null, summaries: [], ...(body.keep ? { outside: body.keep } : {}) } : null, start, readAt, records: ids.slice(start, start + Math.min(body.size, 100)).map((id) => structuredClone(this.find(id)) ?? null) };
    }
    if (url.endsWith('/delete')) {
      this.trash.push(...this.records.filter(({ id }) => body.ids.includes(id)));
      this.records = this.records.filter(({ id }) => !body.ids.includes(id));
      return { ids: body.ids };
    }
    if (url.endsWith('/restore')) {
      this.records.push(...this.trash.filter(({ id }) => body.ids.includes(id)));
      this.trash = this.trash.filter(({ id }) => !body.ids.includes(id));
      return { name: '', emptiedLinks: [], warnings: [] };
    }
    if (url.endsWith('/new')) {
      const [, id = '', fieldId = ''] = /records\/(\w+)\/fields\/(\w+)\/new/.exec(url) ?? [];
      const links = body.links.map((one: { id?: string; name?: string }, index: number) => (one.id ? { id: one.id, name: '' } : { id: `made${readAt}n${index}`, name: one.name }));
      const created = links.filter((_: unknown, index: number) => body.links[index].name);
      this.records.push(...created.map((one: { id: string; name: string }) => ({ id: one.id, number: 1, revision: 1, createdAt: '', fields: { fldName: one.name } })));
      const record = this.find(id);
      if (record) this.#write(record, { [fieldId]: links });
      return { records: [structuredClone(record)], created: created.map((one: { id: string }) => one.id), readAt };
    }
    if (url.endsWith('/duplicate')) {
      const copies = body.ids.map((id: string, index: number) => ({ ...structuredClone(this.find(id)), id: `copy${readAt}n${index}`, revision: 1 }));
      this.records.push(...copies);
      return { records: structuredClone(copies), leftOut: ['fldLink'], readAt };
    }
    if (method === 'GET') return { ...structuredClone(this.find(url.split('/').at(-1) ?? '')), readAt };
    if (method === 'POST') {
      const created = body.records.map(({ fields }: ApiRecord, index: number) => ({ id: `new${readAt}n${index}`, number: 1, revision: 1, createdAt: '', fields }));
      this.records.push(...created);
      return { records: structuredClone(created), created: created.map(({ id }: ApiRecord) => id), readAt };
    }
    return { readAt, records: body.records.map(({ id, fields }: ApiRecord) => { const record = this.find(id) as ApiRecord; this.#write(record, fields); return structuredClone(record); }) };
  }
}
