import { createHmac, randomBytes } from 'node:crypto';
import { READ_ONLY_TYPES, fieldsInFilter, isId, ruleFilterSchema, sourcesIn } from '@toastable/shared';
import type { Field, Id, PageConfig } from '@toastable/shared';
import type { Database } from '../../db/open.ts';
import type { BaseSchema } from '../memory/schema.ts';
import { prepared } from '../memory/statements.ts';
import { digestOf } from '../revision.ts';
import { namedIn } from '../structure/reach.ts';

interface Drawn { fields: Set<Id<'field'>>; tables: Set<Id<'table'>> }
/** These fields and everything they draw on, to its end: through formulas, lookups and their conditions, and the names of linked records. `tables`: where links on the way lead. */
export function drawnOn(schema: BaseSchema, ids: Iterable<Id<'field'>>): Drawn {
  const found: Drawn = { fields: new Set(ids), tables: new Set() };
  // What is added on the way comes round, too.
  for (const id of found.fields) {
    const field = schema.fields.get(id);
    if (!field) continue;
    for (const one of behind(field)) found.fields.add(one);
    if (field.type !== 'link') continue;
    found.tables.add(field.options.tableId);
    const naming = schema.tables.get(field.options.tableId)?.primaryFieldId;
    if (naming) found.fields.add(naming);
  }
  return found;
}
/** A field in memory is never changed in place, so a formula is read once. */
const read = new WeakMap<Field, Id<'field'>[]>();
function behind(field: Field): Id<'field'>[] {
  // Strangers don't get buttons, so nothing is behind one.
  const known = read.get(field) ?? (field.type === 'button' ? [] : namedIn(field));
  read.set(field, known);
  return known;
}

/** What rules say to everybody, also to strangers. `text`: all of it, to find out whether it is still the same. */
export interface EveryoneRules { text: string; records: ReadonlyMap<string, unknown>; hidden: ReadonlySet<string> }
export function everyoneRules(db: Database, baseId: Id<'base'>): EveryoneRules {
  const records = prepared(db, `SELECT r.table_id AS id, r.records FROM record_rules r JOIN tables t ON t.id = r.table_id
    WHERE r.principal_type = 'everyone' AND r.principal_id = '' AND t.base_id = ? ORDER BY r.table_id`).all(baseId).map((row) => [String(row['id']), String(row['records'])] as const);
  // Strangers change nothing, so a rule about changing says nothing about them.
  const hidden = prepared(db, `SELECT r.field_id AS id FROM field_rules r JOIN fields f ON f.id = r.field_id JOIN tables t ON t.id = f.table_id
    WHERE r.principal_type = 'everyone' AND r.principal_id = '' AND r.access = 'hidden' AND t.base_id = ? ORDER BY r.field_id`).all(baseId).map((row) => String(row['id']));
  return { text: JSON.stringify([records, hidden]), records: new Map(records.map(([id, says]) => [id, JSON.parse(says) as unknown])), hidden: new Set(hidden) };
}

/**
 * What decides which values a page shows: its settings, how every field behind it is worked out, and the rules for everyone. Another one means that
 * strangers may see something nobody said yes to. Names, choices and values aren't part of it: writing into a field that is shown is no secret.
 * The whole digest: from a short one somebody could work out a harmless and a harmful formula that have the same.
 */
export function fingerprintOf(schema: BaseSchema, whole: PageConfig, rules: EveryoneRules): string {
  const page = withoutRows(withoutOpening(whole));
  return digestOf({ page, ...decidedBy(schema, fieldsNamed(page), sourcesIn(page).map(({ source }) => source.tableId), rules) });
}
/** What decides which records such a condition lets through, besides its own text. null: there is none, so all of them. */
export const digestOfCondition = (schema: BaseSchema, condition: unknown, rules: EveryoneRules): string | null =>
  (condition ? digestOf({ condition, ...decidedBy(schema, readBy(condition), [], rules) }) : null);

function decidedBy(schema: BaseSchema, ids: readonly Id<'field'>[], tables: readonly Id<'table'>[], rules: EveryoneRules): { fields: string[]; records: [string, unknown][]; hidden: Id<'field'>[] } {
  const drawn = drawnOn(schema, ids);
  for (const id of tables) drawn.tables.add(id);
  // Of what is there. When something in the trash goes for good, its rules go too, and that must close nothing.
  const recordsOf = (tables: ReadonlySet<Id<'table'>>): [string, unknown][] => [...tables].filter((id) => schema.tables.has(id) && rules.records.has(id)).toSorted().map((id) => [id, rules.records.get(id)]);
  let records = recordsOf(drawn.tables);
  for (let known = -1; drawn.fields.size !== known;) {
    known = drawn.fields.size;
    // A rule reads fields, too, and those can lead to other tables.
    const more = drawnOn(schema, records.flatMap(([, says]) => readBy(says)));
    for (const id of more.fields) drawn.fields.add(id);
    for (const id of more.tables) drawn.tables.add(id);
    records = recordsOf(drawn.tables);
  }
  const fields = [...drawn.fields].toSorted();
  return { fields: fields.map((id) => `${id} ${howItIsFilled(schema, id)}`), records, hidden: fields.filter((id) => rules.hidden.has(id) && schema.fields.has(id)) };
}
/** Strangers get no buttons. Those that start automations have always counted, and leaving them out now would close links for nothing. */
const withoutOpening = (page: PageConfig): PageConfig => ('buttons' in page ? { ...page, buttons: page.buttons.filter(({ automationId }) => automationId) } : page);
/** Which fields stand beside each other shows nobody more. A field in a row is among the fields too, where it counts. */
function withoutRows(page: PageConfig): PageConfig {
  const left = structuredClone(page);
  for (const { source } of sourcesIn(left)) delete source.rows;
  return left;
}
/** Wherever they stand in the settings, so a new kind of page needs nothing here. */
const fieldsNamed = (page: PageConfig): Id<'field'>[] => [...new Set(JSON.stringify(page).match(/fld\w+/g))].flatMap((id) => (isId('field', id) ? [id] : []));

function howItIsFilled(schema: BaseSchema, id: Id<'field'>): string {
  const field = schema.fields.get(id);
  if (!field) return 'gone';
  if (field.type === 'link') return JSON.stringify([field.type, field.options.tableId, schema.tables.get(field.options.tableId)?.primaryFieldId ?? null]);
  // Nobody can click where strangers look.
  if (field.type === 'button' || !READ_ONLY_TYPES.has(field.type)) return 'by people';
  // The type of a result follows from the rest, and how it is written says nothing new.
  const { result: _result, format: _format, ...how } = field.options as Record<string, unknown>;
  return `${field.type} ${digestOf(how)}`;
}
function readBy(rule: unknown): Id<'field'>[] {
  const filter = ruleFilterSchema.safeParse(rule);
  return filter.success ? [...fieldsInFilter(filter.data)] : [];
}

/** Another one after each start. Without it somebody could try out what a hidden formula says until the fingerprint is the same. */
const KEY = randomBytes(32);
/** What the window sends back, so that the yes is about what was on the screen. */
export const versionFor = (pageId: /** null: of several pages that aren't made yet. */ Id<'page'> | null, fingerprint: string): string => createHmac('sha256', KEY).update(JSON.stringify([pageId, fingerprint])).digest('base64url');
