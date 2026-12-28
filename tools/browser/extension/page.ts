import type { ExtensionManifest } from '../../../packages/shared/src/extensions/manifest.ts';
import { openFrame } from '../../../packages/extension-kit/src/host/openFrame.ts';
import type { AppSide, Opening, Place } from '../../../packages/extension-kit/src/host/given.ts';

/** Runs in the page of the app, as the real screen will: it gives the frame a place and functions, and here everything is noted instead of sent to a server. */
interface Row { id: string; fields: Record<string, unknown> }
export interface Opened { said: string[]; troubles: { text: string; file: string | null; line: number | null }[]; ended: string | null; isShown: boolean; hangs: boolean[]; rows: Row[]; asked: unknown[]; end(): void; update(now: Opening['now']): void }
export type OpenHere = (name: string, extension: { code: string; css: string; manifest: ExtensionManifest }, now: Opening['now'], rows: Row[], pulseMs?: number) => void;
const all: Record<string, Opened> = {};

const open: OpenHere = (name, extension, now, given, pulseMs) => {
  const page = (globalThis as unknown as { document: { body: Place & { append(element: unknown): void }; createElement(tag: string): Place & { id: string; style: { position: string } } } }).document;
  const place = page.createElement('div');
  place.id = `place-${name}`;
  place.style.position = 'relative';
  page.body.append(place);
  const watchers = new Set<() => void>();
  const changed = (): void => { for (const tell of watchers) tell(); };
  const opened: Opened = { said: [], troubles: [], ended: null, isShown: false, hangs: [], rows: given, asked: [], end: () => { frame.end(); }, update: (next) => { frame.update(next); } };
  const app: AppSide = {
    watch(_table, query, news) {
      opened.asked.push(query);
      const tell = (): void => { const open = opened.rows.filter((row) => row.fields['fldDone'] !== true); news({ records: open.slice(0, query.limit) as never, hasMore: open.length > query.limit, total: open.length }); };
      watchers.add(tell);
      setTimeout(tell, 5);
      return () => { watchers.delete(tell); };
    },
    async create(_table, records) {
      const made = records.map((fields, index) => ({ id: `rec${String(opened.rows.length + index).padStart(14, 'N')}`, fields }));
      opened.rows = [...opened.rows, ...made];
      changed();
      return made.map((row) => row.id);
    },
    async update(_table, records) {
      if (records.some((record) => record.id.endsWith('Locked'))) throw new Error('Somebody else has just changed this task');
      opened.rows = opened.rows.map((row) => { const next = records.find((record) => record.id === row.id); return next ? { ...row, fields: { ...row.fields, ...next.fields } } : row; });
      changed();
    },
    async remove(_table, ids) { opened.said.push(`removed ${ids.join()}`); },
    open(table, record) { opened.said.push(`open ${table} ${record}`); }, openFile(table, { record, file }) { opened.said.push(`file ${table} ${record} ${file.id}`); }, picture: () => Promise.resolve(null),
    trouble(trouble) { opened.troubles.push(trouble); }, shown() { opened.isShown = true; }, hangs(isHanging) { opened.hangs.push(isHanging); }, ended(why) { opened.ended = why; },
  };
  all[name] = opened;
  const frame = openFrame(place, { address: '/frame', title: name, ...extension, now, ...(pulseMs === undefined ? {} : { pulseMs }) }, app);
};
Object.assign(globalThis, { openHere: open, opened: all });
