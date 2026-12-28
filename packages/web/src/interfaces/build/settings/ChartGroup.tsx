import { t } from '@sharetable/shared';
import type { DashboardItem, FieldDescription, Id, TableDescription } from '@sharetable/shared';
import { Select } from '../../../parts/Select.tsx';
import { Setting } from '../../../structure/settings/Setting.tsx';
import { useBuilding } from '../building.ts';
import type { OpenPart } from '../building.ts';
import { groupFields, isDate, measureFields } from '../new/fitting.ts';
import type { How } from '../new/fitting.ts';
import { Group } from './Group.tsx';

type Chart = Extract<DashboardItem, { kind: 'chart' }>;
type Measured = Extract<DashboardItem, { kind: 'number' }> | Chart;
type FieldId = Id<'field'>;
const HOW: readonly (readonly [How, string])[] = [['count', t('How many records')], ['sum', t('Sum of')], ['average', t('Average of')], ['min', t('Smallest')], ['max', t('Largest')]];
const SHAPES: readonly (readonly [Chart['shape'], string])[] = [['bar', t('Bars')], ['stackedBar', t('Stacked bars')], ['line', t('Line')], ['area', t('Area')], ['pie', t('Pie')], ['donut', t('Donut')]];
const INTERVALS: readonly (readonly [NonNullable<Chart['interval']>, string])[] = [['day', t('Day')], ['week', t('Week')], ['month', t('Month')], ['quarter', t('Quarter')], ['year', t('Year')]];
const ORDERS: readonly (readonly [Chart['order'], string])[] = [['group', t('In their own order')], ['largest', t('The largest first')]];
const isRound = (shape: Chart['shape']): boolean => shape === 'pie' || shape === 'donut';

/** What is measured, and for a chart by which groups. */
export function ChartGroup({ part, table, change }: { part: Measured; table: TableDescription; change: OpenPart['change'] }) {
  const { base } = useBuilding();
  const { measure } = part;
  const isChart = part.kind === 'chart';
  const fits = (how: How): FieldDescription[] => measureFields(table, base, how, isChart);
  const setHow = (how: How): void => {
    const known = fits(how);
    const fieldId = known.find(({ id }) => id === measure.fieldId)?.id ?? known[0]?.id ?? null;
    if (how === 'count' || fieldId) change(() => ({ measure: { how, fieldId } }), t('the change of what is measured'));
  };
  const possible = HOW.filter(([how]) => how === 'count' || how === measure.how || fits(how).length > 0);
  return (
    <Group id="chart" title={t('Numbers')} brief={HOW.find(([how]) => how === measure.how)?.[1] ?? ''}>
      <Setting label={t('Measure')} hint={possible.length === 1 ? t('The table has no field with numbers, so only its records can be counted.') : undefined}><Select label={t('Measure')} value={measure.how}
        options={possible} onChange={setHow} /></Setting>
      {measure.how !== 'count' && <FieldChoice label={t('Of the field')} fields={fits(measure.how)} value={measure.fieldId} onChange={(fieldId) => { change(() => ({ measure: { how: measure.how,
        fieldId } }), t('the change of what is measured')); }} />}
      {part.kind === 'chart' && <Groups part={part} table={table} change={change} />}
    </Group>
  );
}
function Groups({ part, table, change }: { part: Chart; table: TableDescription; change: OpenPart['change'] }) {
  const { base } = useBuilding();
  const all = groupFields(table, base);
  const set = (changes: Partial<Chart>): void => { change(() => changes, t('the change of the chart')); };
  const groupBy = (id: FieldId): void => {
    const field = all.find((one) => one.id === id);
    if (field) set({ groupBy: id, interval: isDate(field, base) ? part.interval ?? 'month' : null, splitBy: part.splitBy === id ? null : part.splitBy });
  };
  return (
    <>
      <Setting label={t('Shape')}><Select label={t('Shape')} value={part.shape} options={SHAPES} onChange={(shape) => { set({ shape, ...(isRound(shape) ? { splitBy: null } : {}) }); }} /></Setting>
      <FieldChoice label={t('One group for each')} fields={all} value={part.groupBy} onChange={groupBy} />
      {part.interval !== null && <Setting label={t('Dates together by')}><Select label={t('Dates together by')} value={part.interval} options={INTERVALS} onChange={(interval) => { set({ interval });
        }} /></Setting>}
      {!isRound(part.shape) && <FieldChoice label={t('Colours by')} none={t('One colour')} fields={all.filter((field) => field.id !== part.groupBy && !isDate(field, base))} value={part.splitBy}
        onChange={(splitBy) => { set({ splitBy }); }} onNone={() => { set({ splitBy: null }); }} />}
      {part.interval === null && <Setting label={t('Order of the groups')}><Select label={t('Order of the groups')} value={part.order} options={ORDERS} onChange={(order) => { set({ order }); }} /></Setting>}
    </>
  );
}
/** `none`: what it is called when there is no field. Left out: one is needed. */
function FieldChoice({ label, fields, value, none, onChange, onNone }: { label: string; fields: readonly FieldDescription[]; value: FieldId | null; none?: string; onChange: (id: FieldId) => void;
  onNone?: () => void }) {
  const isKnown = value === null || fields.some(({ id }) => id === value);
  const options: [FieldId | '', string][] = [...(none === undefined ? [] : [['', none] as [FieldId | '', string]]), ...(isKnown ? [] : [[value, t('Choose a field')] as [FieldId, string]]),
    ...fields.map(({ id, name }): [FieldId, string] => [id, name])];
  return <Setting label={label}><Select<FieldId | ''> label={label} value={value ?? ''} options={options} onChange={(id) => { if (id) onChange(id); else onNone?.(); }} /></Setting>;
}
