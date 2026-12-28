import type { ArrivalReport, CsvFile, ImportView, MoveState, ParcelFileView } from '@sharetable/shared';
import type { Browser } from '../../app/client.ts';

export type Sent = string | Buffer;
export const form = (content: Sent, name: string): FormData => { const data = new FormData(); data.append('file', new Blob([typeof content === 'string' ? content : new Uint8Array(content)]), name); return data; };

/** What a wizard does, one request after the other. Every answer has to be 200. */
export function wizard({ send }: Pick<Browser, 'send'>, workspaceId: string) {
  const must = async (method: string, path: string, body?: unknown): Promise<any> => {
    const reply = await send(method, path, body);
    if (reply.status !== 200) throw new Error(`${method} ${path}: ${reply.status} ${JSON.stringify(reply.body)}`);
    return reply.body;
  };
  const imports = `/workspaces/${workspaceId}/imports`;
  const over = async (id: string): Promise<MoveState> => {
    for (;;) {
      const state = await must('GET', `/moves/${id}`) as MoveState;
      if (!['waiting', 'running'].includes(state.status)) return state;
      await new Promise((resolve) => { setTimeout(resolve, 20); });
    }
  };
  return {
    must, over, imports,
    async begin(files: Record<string, Sent> = {}): Promise<{ path: string; files: (CsvFile | ParcelFileView)[] }> {
      const path = `${imports}/${(await must('POST', imports) as ImportView).id}`;
      const looks = [];
      for (const [name, content] of Object.entries(files)) looks.push(await must('POST', `${path}/files`, form(content, name)));
      return { path, files: looks };
    },
    view: (path: string): Promise<ImportView> => must('GET', path),
    /** Until it is over. */ start: async (path: string, body: object = {}): Promise<MoveState> => over((await must('POST', `${path}/start`, body) as MoveState).id),
    report: (baseId: string): Promise<ArrivalReport> => must('GET', `/bases/${baseId}/arrival`),
    /** Every table with its records, by the names of the fields and as people read them. Without empty cells. */
    async content(baseId: string): Promise<Record<string, { types: Record<string, string>; records: Record<string, unknown>[] }>> {
      const { tables } = await must('GET', `/bases/${baseId}`);
      const found = await Promise.all(tables.map(async (table: any) => {
        const { records } = await must('POST', `/bases/${baseId}/tables/${table.id}/records/query`, {});
        const names = new Map<string, string>(table.fields.map((field: any) => [field.id, field.name]));
        const plain = (value: any): unknown => (Array.isArray(value) ? value.map(plain) : typeof value === 'object' && value !== null && 'name' in value ? value.name : value);
        return [table.name, { types: Object.fromEntries(table.fields.map((field: any) => [field.name, field.type])), records: records.map((record: any) => Object.fromEntries(Object.entries(record.fields).filter(([, value]) => value !== null && value !== false).map(([id, value]) => [names.get(id), plain(value)]))) }];
      }));
      return Object.fromEntries(found);
    },
  };
}
