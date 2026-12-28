import type { StoredCell, StoredRecord } from '../model/cells.ts';
import type { FilterGroup } from '../model/filters.ts';
import type { Id } from '../model/ids.ts';
import { isEmptyCell } from './cells.ts';
import type { CellContext } from './cells.ts';
import { compileFilter } from './filter.ts';

export type AnswerCells = Partial<Record<Id<'field'>, StoredCell>>;
/** `field` has to know every field that a condition names. */
export type AnswerContext = CellContext & { nowMs: number };

/** A condition about the answers of a form. They are looked at like the cells of a record that doesn't exist yet, made by nobody. */
export function compileAnswers(filter: FilterGroup, context: AnswerContext): (cells: AnswerCells) => boolean {
  const matches = compileFilter(filter, { ...context, userId: null, usersInMyGroups: new Set() });
  const at = new Date(context.nowMs).toISOString();
  return (cells) => matches({ id: 'recForm', tableId: 'tblForm', number: 0, revision: 0, cells, createdAt: at, createdBy: null, modifiedAt: at, modifiedBy: null } as StoredRecord);
}

/**
 * The one place that decides what a form asks: the questions in their order, each looking only at answers before it.
 * `answer` is only called for a question that is asked. What was answered to any other changes nothing after it.
 */
export function goThrough<Question extends { field: { id: Id<'field'> }; showIf: FilterGroup | null }>(
  questions: readonly Question[], context: AnswerContext, answer: (question: Question) => StoredCell,
): { asked: Question[]; cells: AnswerCells } {
  const asked: Question[] = [];
  const cells: AnswerCells = {};
  for (const question of questions) {
    if (question.showIf && !compileAnswers(question.showIf, context)(cells)) continue;
    asked.push(question);
    const cell = answer(question);
    if (!isEmptyCell(cell)) cells[question.field.id] = cell;
  }
  return { asked, cells };
}
