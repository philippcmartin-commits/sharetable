import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll } from 'vitest';
import { newId } from '@sharetable/shared';
import type { ExportWishes, Id } from '@sharetable/shared';
import { Exports } from '../../src/data/exports/exports.ts';
import type { ExportResult } from '../../src/data/exports/exports.ts';
import { readExport, readExportState } from '../../src/data/exports/read.ts';
import { FileFolder } from '../../src/data/files/folder.ts';
import { StorageUse } from '../../src/data/files/storage.ts';
import type { Gate } from '../../src/data/gate.ts';
import { tables, users } from '../records/fixture.ts';
import { person, world } from '../query/fixture.ts';
import type { World } from '../query/fixture.ts';

const roots: string[] = [];
afterAll(() => { for (const root of roots) rmSync(root, { recursive: true, force: true }); });

type Rights = NonNullable<Parameters<typeof person>[0]>;
const { projects, tasks, contracts } = tables;
/** Reads and exports every table, as far as the rights given say. */
export const exporter = (rights: Rights = {}): Gate => person({ permissions: Object.fromEntries([projects, tasks, contracts].map((id) => [id, ['record.read', 'export']])), ...rights });
export const ada = exporter();
export const ben = exporter({ userId: users.ben });

export interface ExportWorld extends World {
  exports: Exports; files: FileFolder; root: string; results: ExportResult[]; problems: unknown[]; storage: { storageBytes: number; hours: number };
  onDisk(): string[]; rows(): Record<string, unknown>[];
  begin(gate?: Gate | (() => Gate), more?: { tableId?: Id<'table'>; viewId?: Id<'view'> } & Partial<ExportWishes>): Id<'export'>;
  /** Writes one and gives back what the person downloads, as lines of cells. */ table(...asked: Parameters<ExportWorld['begin']>): Promise<string[][]>;
  text(id: Id<'export'>, gate?: Gate, tableId?: Id<'table'>): Promise<string>;
  state(id: Id<'export'>, gate?: Gate): ReturnType<typeof readExportState>;
}
export function exportWorld(): ExportWorld {
  const w = world();
  const root = mkdtempSync(join(tmpdir(), 'sharetable-exports-'));
  roots.push(root);
  const files = new FileFolder(root);
  const storage = { storageBytes: 10_000_000, hours: 24 };
  const [results, problems]: [ExportResult[], unknown[]] = [[], []];
  const exports = new Exports({ store: w.store, use: new StorageUse(), files, limits: () => storage, onError: (error) => { problems.push(error); } });
  const begin: ExportWorld['begin'] = (gate = ada, { tableId = projects, viewId, markFormulas = true, separator = ',', asShown = false } = {}) =>
    exports.start(typeof gate === 'function' ? gate : () => gate, { tableId, viewId: viewId ?? null, markFormulas, separator, asShown }, (result) => { results.push(result); }).id;
  const text: ExportWorld['text'] = async (exportId, gate = ada, tableId = projects) => {
    const { stream } = await readExport({ store: w.store, files }, gate, { tableId, exportId });
    return Buffer.concat(await stream.toArray()).toString();
  };
  return {
    ...w, exports, files, root, results, problems, storage, begin, text,
    onDisk: () => readdirSync(root, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => entry.name),
    rows: () => w.db.prepare('SELECT * FROM exports ORDER BY created_at, id').all(),
    state: (exportId, gate = ada) => readExportState(w.store, gate, { tableId: projects, exportId }),
    async table(gate = ada, more = {}) {
      const id = begin(gate, more);
      await exports.settled();
      return parseCsv(await text(id, typeof gate === 'function' ? gate() : gate, more.tableId), more.separator);
    },
  };
}

/** Another way to read CSV than the server's way to write it: sign by sign. */
export function parseCsv(text: string, separator = ','): string[][] {
  if (!text.startsWith('\ufeff')) throw new Error('The mark for Excel is missing');
  const lines: string[][] = [];
  let [line, cell, quoted]: [string[], string, boolean] = [[], '', false];
  for (let at = 1; at < text.length; at += 1) {
    const sign = text[at] ?? '';
    if (quoted) {
      if (sign !== '"') cell += sign;
      else if (text[at + 1] === '"') { cell += '"'; at += 1; } else quoted = false;
    } else if (sign === '"') quoted = true;
    else if (sign === separator) { line.push(cell); cell = ''; } else if (sign === '\r' && text[at + 1] === '\n') { lines.push([...line, cell]); line = []; cell = ''; at += 1; } else cell += sign;
  }
  if (quoted || cell !== '' || line.length > 0) throw new Error('The last line does not end');
  return lines;
}
/** Runs `change` when the gate is asked for the given time: 1 at the start, 2 for the first lines, 3 at the end of a small export. */
export function atCall(call: number, gate: () => Gate, change: () => void): () => Gate {
  let calls = 0;
  return () => { calls += 1; if (calls === call) change(); return gate(); };
}
export function addField(w: World, name: string, type: string, options: unknown, tableId: Id<'table'> = projects): Id<'field'> {
  const id = newId('field');
  w.db.prepare("INSERT INTO fields (id, table_id, name, type, options, position, created_at) VALUES (?, ?, ?, ?, ?, 90, 't')").run(id, tableId, name, type, JSON.stringify(options));
  w.store.memory.schemaChanged(w.store.memory.baseOf(tableId) ?? 'appX');
  return id;
}
/** Knows fields added by a test too. */
export const withFields = (gate: Gate, ...ids: Id<'field'>[]): Gate => ({
  ...gate, table: (tableId) => { const access = gate.table(tableId); return tableId === projects ? { ...access, fields: new Map([...access.fields, ...ids.map((id) => [id, 'editable'] as const)]) } : access; },
});
