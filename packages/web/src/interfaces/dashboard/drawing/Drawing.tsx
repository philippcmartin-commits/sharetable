import type { ChartGroup, DashboardItem, ItemAnswer, TableDescription } from '@sharetable/shared';
import { ChartDrawing } from './ChartDrawing.tsx';
import { NumberDrawing } from './NumberDrawing.tsx';

/**
 * A number or a chart of a dashboard, drawn into whatever room it gets. The way into this folder.
 * `table`: `PagePart.table` of this item, for the names and formats of its fields. `timeZone`: of the base, `PageView.timeZone`.
 * `onGroup`: somebody wants to see the records of a group. Leave it out if the page doesn't allow that. It isn't called for "Other" and for dates without records.
 */
export default function Drawing({ item, answer, table, timeZone, onGroup }: {
  item: Extract<DashboardItem, { kind: 'number' | 'chart' }>; answer: ItemAnswer; table: TableDescription; timeZone: string; onGroup?: (group: ChartGroup) => void;
}) {
  if (item.kind === 'number' && answer.kind === 'number') return <NumberDrawing item={item} answer={answer} table={table} timeZone={timeZone} />;
  if (item.kind === 'chart' && answer.kind === 'chart') return <ChartDrawing item={item} answer={answer} table={table} timeZone={timeZone} onGroup={onGroup} />;
  // For a moment, when a number has just become a chart and its new answer isn't here yet.
  return null;
}
