import { useCallback, useEffect, useRef, useState } from 'react';
import { t } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { say } from '../parts/Toasts.tsx';
import { isWriting } from '../state/leaving.ts';
import { live } from '../state/live.ts';
import { renewed } from '../state/session.ts';
import { useStore } from '../state/store.ts';
import { isWorthAWord, noPage, withError, withPage } from './keptPage.ts';
import type { KeptPage } from './keptPage.ts';

export interface PageAt { baseId: Id<'base'>; interfaceId: Id<'interface'>; pageId: Id<'page'>; /** As it is being built. */ isDraft: boolean }
export type OpenPage = Omit<KeptPage, 'key'> & { /** Shows how it is now, also if it is gone. */ takeNewer: () => void; reload: () => void };

/** A page, and what happens to it while it is open. null: none is wanted. */
export function usePage(at: PageAt | null): OpenPage {
  const key = at ? [at.baseId, at.interfaceId, at.pageId, at.isDraft].join(' ') : '';
  const [kept, setKept] = useState<KeptPage>(noPage(key));
  const latest = useRef({ at, kept, turn: 0 });
  latest.current.at = at;
  const put = useCallback((now: KeptPage): void => { latest.current.kept = now; setKept(now); }, []);
  const load = useCallback(async (): Promise<void> => {
    const place = latest.current.at;
    if (!place || key === '') return;
    const mine = ++latest.current.turn;
    const { isDraft, ...params } = place;
    const answer = await call(isDraft ? 'readPageDraft' : 'readPage', { params }).then((page) => ({ page, error: null }), (error: unknown) => ({ page: null, error }));
    if (mine !== latest.current.turn) return;
    const before = latest.current.kept.key === key ? latest.current.kept : noPage(key);
    const now = answer.page ? withPage(before, answer.page, isWriting()) : withError(before, answer.error, isWriting());
    if (isWorthAWord(before.page, now.page)) say(t('This page was changed and is shown as it is now.'), { topic: 'page' });
    put(now);
  }, [key, put]);
  const session = useStore(renewed);
  useEffect(() => {
    void load();
    const baseId = latest.current.at?.baseId;
    const stop = live.listen((news) => { if (news.type === 'access' || news.type === 'again' || news.type === 'againByLink' || ((news.type === 'interfaces' || news.type === 'structure') && news.baseId === baseId)) void load(); });
    return () => { stop(); latest.current.turn += 1; };
  }, [load, session]);
  const takeNewer = useCallback(() => { const now = latest.current.kept; put({ ...now, page: now.newer, newer: null }); }, [put]);
  const { page, error, isGone, newer } = kept.key === key ? kept : noPage(key);
  return { page, error, isGone, newer, takeNewer, reload: () => { void load(); } };
}
