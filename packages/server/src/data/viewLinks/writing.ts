import { NEVER_BY_LINK, sourcesIn } from '@toastable/shared';
import type { Field, Id, PageConfig } from '@toastable/shared';
import type { Database } from '../../db/open.ts';
import type { BaseSchema } from '../memory/schema.ts';
import { prepared } from '../memory/statements.ts';
import { digestOf } from '../revision.ts';
import { limitsOf } from '../syncs/limits.ts';
import { digestOfCondition, everyoneRules } from './fingerprint.ts';
import type { EveryoneRules } from './fingerprint.ts';
import { pagesNow } from './known.ts';

/** What a link has to know of a page to be open. `approval` null: there is nothing that somebody could have said yes to. */
export interface Approvable {
  /** Kept with the link as `approved`. For a link that only shows it is the fingerprint alone, as it always was, so that an update closes none of them. */ approval: string | null;
  /** What strangers can change there, one text for each thing. Empty for a link that only shows. */ writes: readonly string[];
}
/**
 * Whether strangers could change something that they couldn't before. Another condition counts as more, because nobody can tell what it lets through. Only one
 * where there was none can't be.
 */
export const isWider = (before: Approvable, after: Approvable): boolean => after.writes.some((one) => !before.writes.includes(one) && !before.writes.includes(withoutCondition(one)));
/** The same as if all records could be changed, or the field always. Another kind of text stays as it is. */
function withoutCondition(one: string): string {
  const parts = JSON.parse(one) as unknown[];
  if (typeof parts.at(-1) === 'object' && parts.at(-1) !== null) return JSON.stringify(parts.slice(0, -1));
  return parts[2] === 'filter' || parts[2] === 'rule' ? JSON.stringify([...parts.slice(0, -1), null]) : one;
}

/** For the published text of a page. Good for this moment. */
export function approvableNow(db: Database, schema: BaseSchema): (published: string | null, mayChange: boolean) => Approvable {
  const now = pagesNow(db, schema);
  let rules: Rules | null = null;
  return (published, mayChange) => {
    const { config, fingerprint } = now(published);
    if (!config || !mayChange) return { approval: fingerprint, writes: [] };
    const writes = writesOn(db, schema, config, rules ??= rulesFor(db, schema.id));
    return { approval: `${fingerprint}.${digestOf(writes)}`, writes };
  };
}

interface Rules { /** Fields that a rule for everyone keeps from being changed. */ closed: ReadonlySet<string>; /** What rules for everyone say about records, by table. */ everyone: EveryoneRules }
function rulesFor(db: Database, baseId: Id<'base'>): Rules {
  const closed = prepared(db, `SELECT r.field_id AS id FROM field_rules r JOIN fields f ON f.id = r.field_id JOIN tables t ON t.id = f.table_id
    WHERE r.principal_type = 'everyone' AND r.access <> 'editable' AND t.base_id = ?`).all(baseId);
  return { closed: new Set(closed.map((row) => String(row['id']))), everyone: everyoneRules(db, baseId) };
}
/**
 * The same as the access service works out (`access/table.ts`), but for a page as it is about to be. It opens nothing: if the two ever differed, a page would be left out
 * too often or too rarely, and what a stranger may do would still be decided there.
 */
function writesOn(db: Database, schema: BaseSchema, page: PageConfig, { closed, everyone }: Rules): string[] {
  if (page.type === 'form' || page.type === 'extension') return [];
  return sourcesIn(page).flatMap(({ item, source: { tableId, filter, fields, allowCreate, allowDelete } }) => {
    const sync = limitsOf(db, tableId);
    const isOpen = (field: Field): boolean => {
      if (NEVER_BY_LINK.has(field.type) || closed.has(field.id) || sync?.fields.get(field.id) === false) return false;
      if (field.type !== 'link') return true;
      const { reverseFieldId, single, tableId: target } = field.options;
      return !(reverseFieldId && closed.has(reverseFieldId)) && !(single && everyone.records.has(target));
    };
    const said = (...what: unknown[]): string => JSON.stringify([item, tableId, ...what]);
    const digest = (condition: unknown): string | null => digestOfCondition(schema, condition, everyone);
    const ruleOf = (id: Id<'table'>): string | null => digest(everyone.records.get(id));
    const what = [
      ...fields.flatMap(({ fieldId, shown, editable, linkChoices, showIf }) => {
        const field = schema.fields.get(fieldId);
        if (!field || !shown || !editable || !isOpen(field)) return [];
        // Where the field is hidden, it can't be changed either. Without a condition nothing is said, so links of before stay as they are.
        const only = showIf ? [{ showIf: digest(showIf) }] : [];
        // no text
        return field.type === 'link' ? [said('field', fieldId, field.type, field.options.tableId, digest(linkChoices), ...only), said('rule', fieldId, ruleOf(field.options.tableId))] : [said('field', fieldId, field.type, ...only)];
      }),
      ...(allowCreate && sync?.mayCreate !== false ? [said('create')] : []), ...(allowDelete && sync?.mayDelete !== false ? [said('delete')] : []), // no text
    ];
    // Which records it is about: the page shows no others, and what it doesn't show can't be changed. // no text
    return what.length === 0 ? [] : [...what, said('filter', digest(filter)), said('rule', ruleOf(tableId))];
  }).toSorted();
}
