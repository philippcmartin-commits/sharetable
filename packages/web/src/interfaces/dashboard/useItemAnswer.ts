import { useCallback, useEffect, useRef, useState } from 'react';
import type { ItemAnswer, PageView } from '@sharetable/shared';
import { behindPage, isMeantFor } from '../../api/door.ts';
import { call } from '../../api/call.ts';
import { isPassing } from '../../api/patiently.ts';
import { live } from '../../state/live.ts';
import { renewed } from '../../state/session.ts';
import { useStore } from '../../state/store.ts';
import { Pace } from './pace.ts';

interface Answered { key: string; answer: ItemAnswer | null; error: unknown }

/** The number or chart at this place of a dashboard, and again whenever one of its records changes. What is there stays until the newer answer has come. */
export function useItemAnswer(page: PageView, item: number, isDraft: boolean): Pick<Answered, 'answer' | 'error'> & { reload: () => void } {
  const { baseId, interfaceId, id: pageId } = page;
  const tableId = page.parts.find((part) => part.item === item)?.table.id;
  const door = behindPage({ baseId, interfaceId, pageId, item, isDraft });
  const [kept, setKept] = useState<Answered>({ key: door, answer: null, error: null });
  const turn = useRef(0);
  const load = useCallback(async (): Promise<void> => {
    const mine = ++turn.current;
    const params = { baseId, interfaceId, pageId, item: String(item) };
    const next = await call('readItem', { params, ...(isDraft ? { query: { draft: '1' as const } } : {}), body: {} }).then((answer) => ({ answer, error: null }), (error: unknown) => ({ answer: null, error }));
    if (mine !== turn.current) return;
    setKept((before) => (before.key === door && before.answer && next.error !== null && isPassing(next.error) ? before : { key: door, ...next }));
  }, [baseId, interfaceId, pageId, item, isDraft, door]);
  // Also when the page is published or saved anew: the same place can hold another chart then.
  const settings = page.config.type === 'dashboard' ? JSON.stringify(page.config.items[item]) : '';
  const revision = 'revision' in page ? String(page.revision) : '';
  const session = useStore(renewed);
  useEffect(() => {
    if (!tableId) return undefined;
    const pace = new Pace(load);
    const stop = live.listen((news) => {
      if (news.type === 'access' || news.type === 'again' || news.type === 'againByLink' || (news.type === 'structure' && news.baseId === baseId)) pace.soon();
      if ((news.type === 'records' || news.type === 'table') && news.tableId === tableId && isMeantFor(door, news.door)) pace.soon();
    });
    const key = Symbol('item');
    // First following, then asking, so that no change falls between the two.
    void live.watch(key, { baseId: door, tableId, records: new Set() }).then(() => { pace.now(); });
    return () => { pace.stop(); stop(); void live.watch(key, null); turn.current += 1; };
  }, [load, door, baseId, tableId, settings, revision, session]);
  const { answer, error } = kept.key === door ? kept : { answer: null, error: null };
  return { answer, error, reload: () => { void load(); } };
}
