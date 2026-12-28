import { t } from '@sharetable/shared';
import type { Id, RunView } from '@sharetable/shared';
import { nameOfCells, tableOfCells } from '../readable/cells.ts';
import type { Base } from '../readable/cells.ts';
import { tableOfTrigger } from '../values/scope.ts';

/** The record that started a run, with its name of today. If it is gone, with the one it had then. null: a schedule has none. */
export function startRecord({ record, trigger: { id, cells }, definition }: Pick<RunView, 'record' | 'trigger' | 'definition'>, base: Base): { tableId: Id<'table'> | null; id: Id<'record'>; name: string } | null {
  if (record) return { ...record, name: record.name || t('Unnamed record') };
  return id === undefined ? null : { tableId: tableOfCells(cells, base)?.id ?? tableOfTrigger(definition.trigger), id, name: nameOfCells(cells, base) };
}
