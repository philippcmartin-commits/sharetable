import { phrase } from '@sharetable/shared';
import type { Id, Said } from '@sharetable/shared';
import { asValue, SaidError } from '../../../language/said.ts';
import type { PlannedField } from '../fields/planned.ts';
import type { PlannedTable } from '../plan.ts';
import { idFor } from '../ids.ts';

/** What a step or a trigger gives to those after it. `record`: a record of this table. `records`: a list of them. */
export type Source =
  | { gives: 'record'; table: PlannedTable | null; step: Id<'step'> | 'trigger' }
  | { gives: 'records'; table: PlannedTable | null; step: Id<'step'> }
  | { gives: 'sorted'; table: PlannedTable | null; step: Id<'step'> }
  | { gives: 'values'; step: Id<'step'> | 'trigger' }
  /** The current one of a repeating group. */ | { gives: 'item'; table: PlannedTable | null; isRecord: boolean; step: Id<'step'> }
  | { gives: 'nothing' };

/** What can be named in one automation. */
export class Names {
  readonly timeZone: string;
  readonly #tables: ReadonlyMap<string, PlannedTable>;
  readonly #fields: ReadonlyMap<string, { table: PlannedTable; field: PlannedField }>;
  readonly #automation: string;
  readonly #sources = new Map<string, Source>();
  constructor(tables: readonly PlannedTable[], automation: string, timeZone: string) {
    this.timeZone = timeZone;
    this.#automation = automation;
    this.#tables = new Map(tables.map((table) => [table.there.id, table]));
    this.#fields = new Map(tables.flatMap((table) => table.fields.map((field) => [field.there.id, { table, field }])));
  }
  stepId(key: string): Id<'step'> { return idFor('step', `${this.#automation} ${key}`); }
  table(id: unknown): PlannedTable | null { return typeof id === 'string' ? this.#tables.get(id) ?? null : null; }
  field(id: unknown): PlannedField | null { return typeof id === 'string' ? this.#fields.get(id)?.field ?? null : null; }
  view(id: unknown): Id<'view'> | null {
    if (typeof id !== 'string') return null;
    const wanted = idFor('view', id);
    return [...this.#tables.values()].some((table) => table.views.some((view) => view.id === wanted)) ? wanted : null;
  }
  know(key: string, source: Source): void { this.#sources.set(key, source); }
  source(key: string): Source | null { return this.#sources.get(key) ?? null; }
}

/** Something of an automation has no counterpart. The message says why, for people. */
export class NoCounterpart extends SaidError {}
/** What was left out of one step or trigger. */
export type Notes = { setting: Said; why: Said; original: unknown }[];
/** Nothing starts it, so there is no single setting to name. */
export const WHOLE_TRIGGER = phrase('trigger|setting');
export const openNow = (setting: Said, why: Said): Said => phrase('The setting “{setting}” is open now. {why}', { setting: asValue(setting), why: asValue(why) });
/** The value, or undefined with a note. */
export function tried<T>(notes: Notes, setting: Said, original: unknown, make: () => T): T | undefined {
  try { return make(); } catch (error) {
    if (!(error instanceof NoCounterpart)) throw error;
    notes.push({ setting, why: error.said, original });
    return undefined;
  }
}
