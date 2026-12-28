import { newId } from '@sharetable/shared';
import type { AutomationDefinition, Id } from '@sharetable/shared';
import type { Row } from '../../src/data/memory/statements.ts';
import { baseId, tables, world } from '../records/fixture.ts';
import type { World } from '../records/fixture.ts';

export const MINUTE = 60_000;
export interface AutomationWorld extends World {
  readonly now: number;
  /** Published and switched on, unless `more` says otherwise. */
  automation(name: string, definition?: AutomationDefinition, more?: { state?: 'on' | 'off'; parallelRuns?: number }): Id<'automation'>;
  /** In the order of the queue. */ runs(): Row[]; state(id: Id<'automation'>): Row | undefined;
}
/** The invented base of the record tests, with automations. Nothing starts or runs by itself. */
export function automationWorld(options: Parameters<typeof world>[0] = {}): AutomationWorld {
  const w = world(options);
  const { db, clock } = w;
  let position = 0;
  const made = Object.assign(w, {
    automation(name: string, definition: AutomationDefinition = { trigger: { type: 'recordCreated', tableId: tables.projects }, steps: [] }, { state = 'on', parallelRuns = 1 }: { state?: 'on' | 'off'; parallelRuns?: number } = {}) {
      const id = newId('automation');
      const at = new Date(clock.ms).toISOString();
      db.prepare('INSERT INTO automations (id, base_id, name, draft, live_version, state, parallel_runs, position, created_at) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?)').run(id, baseId, name, JSON.stringify(definition), state, parallelRuns, position += 1, at);
      db.prepare("INSERT INTO automation_versions (automation_id, version, definition, kind, created_at) VALUES (?, 1, ?, 'published', ?)").run(id, JSON.stringify(definition), at);
      return id;
    },
    runs: () => db.prepare('SELECT * FROM runs ORDER BY seq').all(),
    state: (id: Id<'automation'>) => db.prepare('SELECT state, state_reason FROM automations WHERE id = ?').get(id),
  });
  // Not above: `assign` would read it once and keep the number.
  return Object.defineProperty(made, 'now', { get: () => clock.ms }) as typeof made & { readonly now: number };
}
