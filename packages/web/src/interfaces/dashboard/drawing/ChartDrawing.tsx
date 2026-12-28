import { useMemo, useRef, useState } from 'react';
import { t, tCount } from '@sharetable/shared';
import type { ChartGroup, TableDescription } from '@sharetable/shared';
import { IconButton } from '../../../parts/Button.tsx';
import { chartOf } from './data/chart.ts';
import type { Chart } from './data/chart.ts';
import type { ChartAnswer, ChartItem } from './data/groups.ts';
import { measureOf } from './data/measure.ts';
import type { Slots } from './data/paints.ts';
import styles from './Drawing.module.css';
import { Legend } from './Legend.tsx';
import { smallLetters } from './letters.ts';
import { Lying } from './Lying.tsx';
import { Round } from './Round.tsx';
import { Standing } from './Standing.tsx';
import type { SpaceProps } from './space.ts';
import { useRoom } from './useRoom.ts';
import type { Room } from './useRoom.ts';
import { ValueTable } from './ValueTable.tsx';

export function ChartDrawing({ item, answer, table, timeZone, onGroup }: {
  item: ChartItem; answer: ChartAnswer; table: TableDescription; timeZone: string; onGroup?: ((group: ChartGroup) => void) | undefined;
}) {
  const [isTable, setIsTable] = useState(false);
  const [measured, room] = useRoom();
  const kept = useRef<Slots>(new Map());
  const measure = useMemo(() => measureOf(item.measure, table, timeZone), [item, table, timeZone]);
  const { chart, groups } = useMemo(() => chartOf(item, answer, measure, table, timeZone, kept.current), [item, answer, measure, table, timeZone]);
  kept.current = chart.slots;
  const nameOf = (id: string | null): string | undefined => table.fields.find((field) => field.id === id)?.name;
  const [by, split] = [nameOf(item.groupBy), nameOf(item.splitBy)];
  const [first, second] = [by, split].filter((name) => name !== undefined);
  const label = first === undefined ? measure.name : second === undefined ? t('{measure} by {field}', { measure: measure.name, field: first })
    : t('{measure} by {field} and {second}', { measure: measure.name, field: first, second });
  const openerOf = (group: ChartGroup | undefined, isMade: boolean): (() => void) | null => (onGroup && group && !group.isRest && !isMade ? () => { onGroup(group); } : null);
  const isNothing = answer.groups.length === 0 || answer.values.every((line) => line.every((value) => value === null));
  if (isNothing) {
    return <p className={styles['nothing']}>{answer.count === 0 ? t('No records.') : tCount(answer.count, 'Nothing to measure in {count} record.', 'Nothing to measure in {count} records.')}</p>;
  }
  const space = (of: Room): SpaceProps => ({ chart, measure, room: of, label, openerOf: (row) => openerOf(chart.rows[row]?.group, chart.rows[row]?.isMade ?? false) });
  return (
    <figure className={styles['chart']} aria-label={label}>
      <header>
        <p title={label}>{label}</p>
        <IconButton icon="table" label={t('As a table')} pressed={isTable} onClick={() => { setIsTable(!isTable); }} />
      </header>
      <div ref={measured} className={styles['room']}>
        <div>
          {!isTable && room && room.width > 0 && chart.rows.length > 0 && <Shape {...space(room)} />}
          <ValueTable groups={groups} measure={measure} label={label} groupName={by ?? t('Group')} isSeen={isTable} openerOf={openerOf} />
        </div>
      </div>
      {!isTable && chart.isSplit && chart.series.length > 1 && <Legend series={chart.series} isLines={chart.shape === 'line'} />}
      {!isTable && chart.notes.map((note) => <p key={note} className={styles['note']}>{note}</p>)}
    </figure>
  );
}
function Shape(props: SpaceProps) {
  const { chart, room } = props;
  if (chart.shape === 'round') return <Round {...props} />;
  return (chart.shape === 'bar' || chart.shape === 'stackedBar') && isTooNarrow(chart, room) ? <Lying {...props} /> : <Standing {...props} />;
}
/** Names stay readable: if one doesn't fit below its bar, all bars lie. Dates don't need all of their names. */
function isTooNarrow({ rows, isTime }: Chart, { width }: Room): boolean {
  if (isTime) return false;
  const { width: wide } = smallLetters();
  // About as much as the numbers of the axis take.
  const step = (width - 40) / rows.length;
  return rows.some(({ name }) => wide(name) > step - 8);
}
