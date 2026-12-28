import { textAt } from '../loose.ts';
import { kindOf } from '../formulas/kinds.ts';
import type { Kind } from '../formulas/kinds.ts';
import { parse } from '../formulas/parse.ts';
import { Untranslatable } from '../formulas/tokens.ts';
import type { FieldThere } from '../schema.ts';

const OF_TYPE: Readonly<Record<string, Kind>> = {
  number: 'number', percent: 'number', currency: 'number', rating: 'number', duration: 'number', count: 'number', autoNumber: 'number', checkbox: 'checkbox',
  date: 'date', dateTime: 'date', createdTime: 'date', lastModifiedTime: 'date',
  singleLineText: 'text', multilineText: 'text', richText: 'text', email: 'text', url: 'text', phoneNumber: 'text', singleSelect: 'text', externalSyncSource: 'text', singleCollaborator: 'text', createdBy: 'text', lastModifiedBy: 'text',
  barcode: 'text', aiText: 'text',
  multipleSelects: 'list', multipleCollaborators: 'list', multipleRecordLinks: 'list', multipleAttachments: 'list', multipleLookupValues: 'list', lookup: 'list',
};

/** What each field of a table holds. A formula is asked itself, because Airtable calls "yes or no" a number. */
export function fieldKinds(fields: readonly FieldThere[]): (id: string) => Kind | undefined {
  const all = new Map(fields.map((field) => [field.id, field]));
  const known = new Map<string, Kind>();
  const kind = (id: string): Kind | undefined => {
    const field = all.get(id);
    if (!field) return undefined;
    const found = known.get(id);
    if (found !== undefined) return found;
    const byType = OF_TYPE[field.type] ?? OF_TYPE[textAt(field.options, 'result', 'type') ?? ''] ?? 'other';
    // Until it is known, so that two formulas that name each other come to an end.
    known.set(id, byType);
    const formula = field.type === 'formula' ? textAt(field.options, 'formula') : undefined;
    const byFormula = formula === undefined ? 'other' : kindOfText(formula, kind);
    const result = byFormula === 'other' || byFormula === 'blank' ? byType : byFormula;
    known.set(id, result);
    return result;
  };
  return kind;
}
function kindOfText(formula: string, kind: (id: string) => Kind | undefined): Kind {
  try { return kindOf(parse(formula).root, kind); } catch (error) {
    if (error instanceof Untranslatable) return 'other';
    throw error;
  }
}
