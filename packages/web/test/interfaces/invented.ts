import type { ChartGroup, DashboardItem, FieldDescription, TableDescription } from '@sharetable/shared';
import type { ChartAnswer, ChartItem } from '../../src/interfaces/dashboard/drawing/data/groups.ts';
import { chartOf } from '../../src/interfaces/dashboard/drawing/data/chart.ts';
import { measureOf } from '../../src/interfaces/dashboard/drawing/data/measure.ts';
import type { Slots } from '../../src/interfaces/dashboard/drawing/data/paints.ts';

/** A table and answers with invented data. */
const field = (id: string, type: string, name: string, options: object = {}) => ({ id, type, name, options, access: 'readOnly', revision: '1' }) as unknown as FieldDescription;
export const table = { id: 'tbl', name: 'Orders', description: '', permissions: [], primaryFieldId: null, views: [], fields: [
  field('amount', 'currency', 'Amount', { precision: 2, symbol: '€' }), field('margin', 'percent', 'Margin', { precision: 1 }), field('time', 'duration', 'Time', { format: 'h:mm' }), field('pieces', 'number', 'Pieces', { precision: 0 }),
  field('stage', 'singleSelect', 'Stage'), field('tags', 'multiSelect', 'Tags'), field('day', 'date', 'Start', { format: 'iso' }), field('stars', 'rating', 'Stars', { max: 5 }),
  field('one', 'link', 'Customer', { single: true }), field('several', 'link', 'People', { single: false }),
] } as unknown as TableDescription;
export const BERLIN = 'Europe/Berlin';
type How = Extract<DashboardItem, { kind: 'number' }>['measure']['how'];
export const measure = (how: How, id: string | null = null) => measureOf({ how, fieldId: id as never }, table, BERLIN);
export const group = (key: ChartGroup['key'], name = String(key ?? ''), color: string | null = null): ChartGroup => ({ key, name, color });
export const rest: ChartGroup = { key: null, name: '', color: null, isRest: true };
export const item = (shape: ChartItem['shape'], more: Record<string, unknown> = {}): ChartItem => (
  { kind: 'chart', shape, measure: { how: 'count', fieldId: null }, groupBy: 'stage', splitBy: null, interval: null, order: 'group', ...more }) as unknown as ChartItem;
export const answer = (groups: ChartGroup[], values: (number | null)[][], series: ChartGroup[] = []): ChartAnswer => ({ kind: 'chart', groups, series, values, count: 10 }) as unknown as ChartAnswer;
export const draw = (of: ChartItem, given: ChartAnswer, kept: Slots = new Map()) => chartOf(of, given, measureOf(of.measure, table, BERLIN), table, BERLIN, kept);
