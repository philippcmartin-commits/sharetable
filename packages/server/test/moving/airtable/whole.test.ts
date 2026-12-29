import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { ArrivalReport } from '@toastable/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { bytes, inventedBase, LOST, people, T } from './base.ts';
import { TOKEN } from './fake.ts';
import type { FakeRecord } from './fake.ts';
import { allFiles, importing } from './office.ts';
import type { ImportOffice } from './office.ts';
import { readHeld } from '../../readHeld.ts';

const base = inventedBase();
let o: ImportOffice;
let made: string;
let report: ArrivalReport;
let tables: { id: string; name: string; primaryFieldId: string; fields: { id: string; name: string; type: string; options: any }[]; views: { name: string; config: any }[] }[];
const records: Record<string, any[]> = {};
beforeAll(async () => {
  o = await importing(base);
  const move = await o.over(await o.start());
  expect(move).toMatchObject({ status: 'ready', name: 'Invented base', problem: null });
  made = move.baseId!;
  report = await o.report(made);
  ({ tables } = await o.must('GET', `/bases/${made}`));
  for (const table of tables) records[table.name] = await o.records(made, table.id);
}, 60_000);

/** Written by hand: how each kind of value looks here, with names in place of IDs. */
const here = (id: string): string => ({ [people[0].id]: 'Ada', [people[1].id]: 'Cleo Example' })[id] ?? id;
const nameOf = new Map(Object.values(base.records).flat().map((record) => [record.id, String(Object.values(record.fields).find((value) => typeof value === 'string'))]));
const TEXTS: Record<string, (value: any) => unknown> = {
  barcode: ({ text }) => text, aiText: ({ value }) => value, hologram: (value) => JSON.stringify(value),
  singleCollaborator: ({ id }) => here(id), createdBy: ({ id }) => here(id), lastModifiedBy: ({ id }) => here(id), multipleCollaborators: (all: { id: string }[]) => all.map(({ id }) => here(id)),
  multipleRecordLinks: (ids: string[]) => ids.map((id) => nameOf.get(id) ?? id), multipleAttachments: (all: { filename: string }[]) => all.map(({ filename }) => filename), button: () => undefined, manualSort: () => undefined,
};
const ERRORS = /Infinity|#ERROR/;
function expected(record: FakeRecord, tableId: string): Record<string, unknown> {
  const { fields } = base.tables.find(({ id }) => id === tableId)!;
  return Object.fromEntries((fields as { id: string; name: string; type: string }[]).flatMap(({ id, name, type }) => {
    const value = record.fields[id];
    if (value === undefined) return [];
    const text = name === 'Secret' ? (value as string[]).join(', ') : name === 'Unsaid' ? String(value) : ERRORS.test(JSON.stringify(value)) ? '#ERROR' : Object.hasOwn(TEXTS, type) ? TEXTS[type]!(value) : value;
    return text === undefined || (Array.isArray(text) && text.length === 0) ? [] : [[name, text]];
  }));
}
/** A cell as this server gives it, in the same words. */
function plain(value: any): unknown {
  if (Array.isArray(value)) return value.map(plain);
  if (typeof value !== 'object' || value === null) return value;
  // An item of a lookup stands beside the record it comes from.
  return 'error' in value ? '#ERROR' : 'value' in value ? plain(value.value) : value.name ?? value.filename;
}
const found = (record: any): Record<string, unknown> => Object.fromEntries(Object.entries(record.fields).flatMap(([name, value]) => {
  const text = plain(value);
  // A box that isn't ticked and an empty list are nothing there.
  return text === false || text === null || (Array.isArray(text) && text.length === 0) || name === 'Go' ? [] : [[name, text]];
}));

describe('a whole base', () => {
  it.each([['Projects', T.projects], ['Tasks', T.tasks], ['Rooms', T.rooms]])('%s: every cell of every record, in the same order', (name, tableId) => {
    const there = base.records[tableId]!;
    expect(records[name]).toHaveLength(there.length);
    records[name]!.forEach((record, index) => {
      const wanted = expected(there[index]!, tableId);
      expect(found(record), `${name} ${index}`).toEqual(wanted);
      expect(record.createdAt).toBe(there[index]!.createdTime);
    });
  });
  it('finds no difference between what Airtable showed and what is worked out here', () => {
    expect(report.compared.map(({ where, different, rounded, otherForm }) => [where, different + rounded + otherForm])).toEqual([
      ['Projects / Double', 0], ['Projects / Words', 0], ['Projects / Ratio', 0], ['Projects / Hours', 0], ['Projects / How many', 0], ['Projects / Titles', 0], ['Tasks / Status of project', 0],
    ]);
    // Those that were empty there are compared, too.
    expect(report.compared.map(({ records: many }) => many)).toEqual([30, 30, 30, 30, 30, 30, 5000]);
    expect(Object.fromEntries(report.counts.flatMap(({ what, there, here: arrived }) => (there === arrived ? [] : [[what, there - arrived]])))).toEqual(LOST);
    expect(report.counts.find(({ what }) => what === 'comments')).toEqual({ what: 'comments', there: 2, here: 2 });
  });
  it('files byte by byte', () => {
    const rows = o.running.parts.store.db.prepare('SELECT storage_name, filename, sha256 FROM attachments').all() as { storage_name: string; filename: string; sha256: string }[];
    expect(rows).toHaveLength(4);
    for (const { storage_name: name, filename, sha256 } of rows) {
      const content = readFileSync(join(o.folder, 'attachments', name.slice(0, 2), name));
      expect(content.equals(filename.startsWith('long') ? bytes.long : bytes.short)).toBe(true);
      expect(createHash('sha256').update(content).digest('hex')).toBe(sha256);
    }
    // Each file is fetched once, however many cells have it.
    expect(o.airtable.asked.filter(({ path }) => path.startsWith('/files/'))).toHaveLength(2);
  });
  it('fields with their options', () => {
    const [projects, tasks, rooms] = tables as [(typeof tables)[number], (typeof tables)[number], (typeof tables)[number]];
    const field = (name: string) => projects.fields.find((one) => one.name === name)!;
    expect(field('Tags').options.options.map(({ name, color }: { name: string; color: string }) => [name, color])).toEqual([['Red', 'red'], ['Blue, dark', 'teal'], ['__proto__', 'gray']]);
    expect(field('Price').options).toMatchObject({ precision: 2, symbol: '€' });
    expect(field('Percent').options).toMatchObject({ precision: 1 });
    expect(field('Duration').options).toEqual({ format: 'h:mm:ss' });
    expect(field('Day').options).toEqual({ format: 'european' });
    expect(field('At').options).toEqual({ format: 'iso', hour12: false, timeZone: 'Europe/Berlin' });
    expect(field('Rich').options).toEqual({ rich: true });
    expect(field('Changed').options.watchedFieldIds).toEqual([field('Status').id]);
    // Two links between the same tables, one on both sides each, and one to its own table without a way back there.
    const link = (name: string) => tasks.fields.find((one) => one.name === name)!;
    expect([field('Tasks').options.reverseFieldId, field('Best tasks').options.reverseFieldId]).toEqual([link('Project').id, link('Best of').id]);
    expect([field('Tasks').options.single, link('Project').options.single, field('Parent').options.single]).toEqual([false, true, true]);
    expect(field('Parent').options).toMatchObject({ tableId: projects.id });
    expect(['Strange', 'Broken', 'Unsaid', 'Secret', 'Future'].map((name) => field(name).type)).toEqual(Array(5).fill('longText'));
    expect(rooms.fields.find(({ id }) => id === rooms.primaryFieldId)?.name).toBe('Room');
    expect(projects.views.map(({ name, config }) => [name, config.type])).toEqual([['All', 'grid'], ['Board', 'grid'], ['Pictures', 'gallery']]);
    expect(projects.views[0]!.config.fields.slice(0, 2)).toEqual([{ fieldId: field('Status').id, hidden: false }, { fieldId: field('Name').id, hidden: false }]);
    expect(projects.views[0]!.config.fields.slice(2).every(({ hidden }: { hidden: boolean }) => hidden)).toBe(true);
  });
  it('comments with their author, time, answers and mentions', async () => {
    const { comments } = await o.must('GET', `/bases/${made}/tables/${tables[0]!.id}/records/${records['Projects']![0].id}/comments`);
    const flat = JSON.stringify(comments);
    expect(flat).toContain('Everybody');
    const rows = o.running.parts.store.db.prepare('SELECT c.text, c.created_at, c.edited_at, c.reply_to IS NOT NULL AS is_answer, u.name FROM comments c JOIN users u ON u.id = c.author_id ORDER BY c.created_at').all();
    expect(rows).toEqual([
      { text: expect.stringMatching(/^Ask @\[usr[A-Za-z0-9]{14}\] and @Everybody$/), created_at: '2026-01-05T08:10:00.000Z', edited_at: null, is_answer: 0, name: 'Ada' },
      { text: 'An answer', created_at: '2026-01-05T08:20:00.000Z', edited_at: '2026-01-05T08:30:00.000Z', is_answer: 1, name: 'Cleo Example' },
    ]);
  });
  it('automations, switched off', async () => {
    const { automations } = await o.must('GET', `/bases/${made}/automations`);
    expect(automations).toHaveLength(1);
    expect(automations[0]).toMatchObject({ name: 'Welcome', section: 'Daily' });
    const { draft } = await o.must('GET', `/bases/${made}/automations/${automations[0].id}`);
    const status = tables[0]!.fields.find(({ name }) => name === 'Status')!;
    expect(draft).toMatchObject({ trigger: { type: 'recordCreated', tableId: tables[0]!.id }, steps: [{ type: 'updateRecord', recordId: { k: 'ref', from: 'trigger', path: ['id'] }, fields: { [status.id]: { k: 'value', value: 'Open' } } }] });
    expect(o.running.parts.store.db.prepare('SELECT count(*) AS n FROM automations WHERE live_version IS NOT NULL').get()).toEqual({ n: 0 });
    expect(report.left.filter(({ what }) => what === 'automation' || what === 'step').map(({ where, how }) => [where, how])).toEqual([['Welcome / Tell them', 'missing'], ['Welcome', 'changed']]);
  });
  it('says what is lost', () => {
    const about = (where: string): string => report.left.filter((one) => one.where === where).map(({ why }) => why).join(' ');
    expect(about('Projects / Strange')).toContain('HOLOGRAM');
    expect(report.left.find(({ where }) => where === 'Projects / Strange')?.original).toContain('HOLOGRAM({');
    for (const where of ['Projects / Broken', 'Projects / Unsaid', 'Projects / Secret', 'Projects / Future', 'Projects / Order', 'Projects / Send', 'Projects / Go', 'Interfaces', 'Access']) expect(about(where), where).not.toBe('');
  });
});

describe('Airtable', () => {
  it('was only read, with nothing but the token where it belongs', () => {
    expect(o.airtable.wrong).toEqual([]);
    expect(o.airtable.asked.filter(({ path }) => path.endsWith('/comments'))).toHaveLength(1);
    expect([...new Set(o.airtable.asked.flatMap(({ tool }) => tool ?? []))].sort()).toEqual(['get_automation', 'list_automations']);
  });
});

describe('the token', () => {
  it('is nowhere on the disk, and nothing of the work is left there', async () => {
    const secret = TOKEN.split('.')[1]!;
    const files = allFiles(o.folder).filter((path) => !path.endsWith('lock'));
    expect(files.length).toBeGreaterThan(4);
    for (const path of files) expect((await readHeld(path)).includes(secret), path).toBe(false);
    expect(readdirSync(join(o.folder, 'moving'))).toEqual([]);
  });
  it('is in no answer', async () => {
    const answers = [report, await o.must('GET', `/workspaces/${o.workspaceId}/moves`), await o.look(), await o.must('POST', `${o.inside}/bases`, { token: TOKEN }), (await o.ada.send('GET', '/audit?limit=100')).body];
    expect(JSON.stringify(answers)).not.toContain(TOKEN.slice(3, 20));
  });
  it('leaves an entry of who has read which base', () => {
    const entries = o.running.parts.store.db.prepare("SELECT action, details FROM audit_log WHERE action IN ('lookAtAirtable', 'importAirtable') ORDER BY action").all() as { action: string; details: string }[];
    expect(entries.map(({ action }) => action)).toEqual(['importAirtable', 'lookAtAirtable']);
    for (const { details } of entries) expect(details).toContain(base.id);
    expect(entries[1]?.details).toContain('Invented base');
  });
});
