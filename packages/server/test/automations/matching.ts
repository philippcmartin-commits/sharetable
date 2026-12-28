import { DEFAULT_RUN_SETTINGS, newId } from '@sharetable/shared';
import type { Condition, DateOperand, FilterGroup, Id, RunSettings, Trigger, TriggerData, ViewConfig } from '@sharetable/shared';
import { Matcher } from '../../src/automation/matching/matcher.ts';
import { recalculate } from '../../src/data/calculation/recalculate.ts';
import type { Gate } from '../../src/data/gate.ts';
import { createRecords, updateRecords } from '../../src/data/records/write.ts';
import { baseId, t, tables } from '../records/fixture.ts';
import { automationWorld } from './world.ts';
import type { AutomationWorld } from './world.ts';

export const DAY = 86_400_000;
/** More fields of the projects. */
export const more = { due: newId('field'), clock: newId('field') };
export interface Started { key: string; record: string | null; version: number; data: TriggerData; cause: { via: string } }
export interface MatchingWorld extends AutomationWorld {
  matcher: Matcher; limits: RunSettings; full: Gate;
  /** Made, and then switched on like the app does it. */ on(trigger: Trigger): Id<'automation'>;
  publish(id: Id<'automation'>, trigger: Trigger): void;
  set(id: Id<'automation'>, state: 'on' | 'off'): void;
  project(cells: Record<string, unknown>): Id<'record'>; change(id: Id<'record'>, cells: Record<string, unknown>): void;
  view(filter: FilterGroup | null, more?: { personal?: boolean; form?: boolean }): Id<'view'>;
  started(id: Id<'automation'>): Started[]; members(id: Id<'automation'>): string[]; waiting(): number;
  /** As after a start of the server. */ freshMatcher(): Matcher;
}
export const all = (...items: Condition[]): FilterGroup => ({ match: 'all', items });
export const day = (mode: 'today' | 'yesterday' | 'tomorrow', timeZone = 'UTC'): DateOperand => ({ mode, timeZone });
export const grid = (filter: FilterGroup | null): ViewConfig => ({ type: 'grid', filter, sort: [], fields: [], color: null, mayReveal: false, group: [], rowHeight: 'short' });

/** The invented base with a date and a formula with NOW(), and a matcher. `file`: a database that survives a crash. */
export function matchingWorld(options: Parameters<typeof automationWorld>[0] = {}): MatchingWorld {
  const w = automationWorld({ recalculate, ...options });
  const { db, store } = w;
  const field = db.prepare('INSERT INTO fields (id, table_id, name, type, options, position, created_at) VALUES (?, ?, ?, ?, ?, 99, ?)');
  field.run(more.due, tables.projects, 'due', 'date', JSON.stringify({ format: 'iso' }), 't');
  field.run(more.clock, tables.projects, 'clock', 'formula', JSON.stringify({ formula: 'DATETIME_DIFF(NOW(), CREATED_TIME(), "minutes")', result: 'number', timeZone: 'UTC' }), 't');
  // The formula of the fixture is only a text for its own recalculation. Here the real one runs.
  db.prepare('UPDATE fields SET options = ? WHERE id = ?').run(JSON.stringify({ formula: `{${t.title}} & ""`, result: 'text', timeZone: 'UTC' }), t.label);
  store.memory.schemaChanged(baseId);
  const full: Gate = { ...w.all, table: (id) => { const access = w.all.table(id); return { ...access, permissions: new Set([...access.permissions, 'view.manage', 'view.personal', 'comment.create']), fields: new Map([...access.fields, [more.due, 'editable']]) }; } };
  const limits = { ...DEFAULT_RUN_SETTINGS };
  const made: MatchingWorld = Object.assign(w, {
    limits, full, matcher: new Matcher({ onFault: (error) => { throw error; }, store, limits: () => limits, address: () => 'http://here' }),
    freshMatcher: () => made.matcher = new Matcher({ onFault: (error) => { throw error; }, store, limits: () => limits, address: () => 'http://here' }),
    on(trigger: Trigger) { const id = w.automation(trigger.type, { trigger, steps: [] }, { state: 'off' }); made.set(id, 'on'); return id; },
    set(id: Id<'automation'>, state: 'on' | 'off') { made.matcher.switching(baseId, [id], () => { db.prepare('UPDATE automations SET state = ? WHERE id = ?').run(state, id); }); },
    publish(id: Id<'automation'>, trigger: Trigger) {
      made.matcher.switching(baseId, [id], () => {
        db.prepare("INSERT INTO automation_versions SELECT automation_id, max(version) + 1, ?, 'published', NULL, 't' FROM automation_versions WHERE automation_id = ?").run(JSON.stringify({ trigger, steps: [] }), id);
        db.prepare('UPDATE automations SET live_version = live_version + 1 WHERE id = ?').run(id);
      });
    },
    project: (cells: Record<string, unknown>) => createRecords(store, full, { tableId: tables.projects, records: [{ fields: cells }] }).records[0]!.id,
    change(id: Id<'record'>, cells: Record<string, unknown>) { updateRecords(store, full, { tableId: tables.projects, records: [{ id, fields: cells }] }); },
    view(filter: FilterGroup | null, { personal = false, form = false } = {}) {
      const id = newId('view');
      const config = form ? { type: 'form', title: '', intro: '', thanks: '', fields: [] } : grid(filter);
      db.prepare("INSERT INTO views (id, table_id, name, type, config, owner_id, position, created_at) VALUES (?, ?, 'V', ?, ?, ?, 1, 't')").run(id, tables.projects, config.type, JSON.stringify(config), personal ? w.all.userId : null);
      return id;
    },
    started: (id: Id<'automation'>) => w.runs().filter((row) => row['automation_id'] === id).map((row) => ({
      key: String(row['start_key']), record: row['record_id'] as string | null, version: Number(row['version']), data: JSON.parse(String(row['trigger_data'])) as TriggerData, cause: JSON.parse(String(row['cause'])) as { via: string },
    })),
    members: (id: Id<'automation'>) => db.prepare('SELECT record_id FROM automation_members WHERE automation_id = ? ORDER BY record_id').all(id).map((row) => String(row['record_id'])),
    waiting: () => Number(db.prepare('SELECT count(*) AS n FROM events WHERE after IS NOT NULL').get()?.['n']),
  });
  store.onCommit((commit) => { made.matcher.onCommit(commit); });
  return made;
}
