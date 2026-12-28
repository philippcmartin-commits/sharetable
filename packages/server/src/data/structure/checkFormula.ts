import { AppError, newId, spoken } from '@sharetable/shared';
import type { FormulaCheck, Id } from '@sharetable/shared';
import { compileField } from '../calculation/plan.ts';
import { settlingFor } from './fields.ts';
import { needSources, sourcesOf } from './reach.ts';
import { openTable } from './request.ts';
import type { Builder, StructureContext } from './request.ts';
import { settleField } from './settle.ts';

/** What would happen if somebody made a field with this formula. The same steps in the same order, but nothing is written. */
export function checkFormula(context: StructureContext, builder: Builder, place: { baseId: Id<'base'>; tableId: Id<'table'> }, options: { formula: string; timeZone?: string | undefined }): FormulaCheck {
  const { gate } = builder;
  const { schema } = openTable(context, builder, place.baseId, place.tableId, 'record.read');
  try {
    const settling = settlingFor(context.db, gate, schema, place.tableId, newId('field'), null, new Set());
    const field = settleField(settling, { name: 'Formula', description: '', type: 'formula', options }); // no text
    needSources(gate, schema, sourcesOf(schema, field), new Set());
    return { result: field.type === 'formula' ? compileField(field, settling.seen).result : null, problem: null };
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    const at = error.path?.at(-1);
    return { result: null, problem: { message: spoken(error.said), at: typeof at === 'number' ? at : null } };
  }
}
