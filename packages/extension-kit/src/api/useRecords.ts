import { useCallback, useEffect, useState } from 'react';
import { FRAME_LIMITS } from '@sharetable/shared';
import type { FrameCondition, FrameQuery, FrameRecord, Group } from '@sharetable/shared';
import { surroundings, watch } from '../frame/port.ts';
import { fieldNamed, tableNamed } from './around.ts';

export interface RecordItem extends FrameRecord { table: string }
type Filter = Group<FrameCondition> | FrameCondition[];
interface RecordOptions { filter?: Filter | null; sort?: FrameQuery['sort'] | string; search?: string; limit?: number }
interface RecordList { records: RecordItem[]; isLoading: boolean; error: string | null; hasMore: boolean; loadMore: () => void; total: number | null }

const isGroup = (item: FrameCondition | Group<FrameCondition>): item is Group<FrameCondition> => 'items' in item;
/** Checks the names, and gives dates without a time zone the one of the base. */
function complete(table: string, group: Group<FrameCondition>): Group<FrameCondition> {
  return { match: group.match, items: group.items.map((item) => {
    if (isGroup(item)) return complete(table, item);
    fieldNamed(table, item.field);
    const { value } = item;
    return typeof value === 'object' && value !== null && 'mode' in value && !('timeZone' in value) ? { ...item, value: { ...value, timeZone: surroundings().timeZone } } : item;
  }) };
}
function queryOf(table: string, { filter, sort, search }: RecordOptions, limit: number): FrameQuery {
  tableNamed(table);
  const group: Group<FrameCondition> | null = Array.isArray(filter) ? { match: 'all', items: filter } : filter ?? null;
  const order = typeof sort === 'string' ? [{ field: sort.replace(/^-/, ''), direction: sort.startsWith('-') ? 'desc' as const : 'asc' as const }] : sort ?? [];
  for (const { field } of order) fieldNamed(table, field);
  return { filter: group && complete(table, group), sort: order, search: (search ?? '').trim().slice(0, 200), limit };
}

interface Known { table: string; query: string; records: RecordItem[]; hasMore: boolean; total: number | null; error: string | null }
/** Everything that matches, again whenever something changes. While a new question is on its way, the records of the last one stay. */
export function useRecords(table: string, options: RecordOptions = {}): RecordList {
  const step = Math.min(Math.max(1, Math.trunc(options.limit ?? 100)), FRAME_LIMITS.records);
  const [more, setMore] = useState(0);
  const limit = Math.min(step * (more + 1), FRAME_LIMITS.records);
  const query = JSON.stringify(queryOf(table, options, limit));
  const [known, setKnown] = useState<Known | null>(null);
  useEffect(() => watch(table, JSON.parse(query) as FrameQuery, (news) => {
    if (news.kind === 'noRecords') setKnown({ table, query, records: [], hasMore: false, total: null, error: news.text });
    else setKnown({ table, query, records: news.records.map((record) => ({ ...record, table })), hasMore: news.hasMore, total: news.total, error: null });
  }), [table, query]);
  const mine = known?.table === table ? known : null;
  const loadMore = useCallback(() => { setMore((before) => before + 1); }, []);
  return { records: mine?.records ?? [], isLoading: mine?.query !== query, error: mine?.error ?? null, hasMore: (mine?.hasMore ?? false) && limit < FRAME_LIMITS.records, loadMore, total: mine?.total ?? null };
}
