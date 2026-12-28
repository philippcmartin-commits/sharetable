import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { t } from '@sharetable/shared';
import type { CommentPage, Id, ReadComment } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { isMeantFor } from '../api/door.ts';
import { Button } from '../parts/Button.tsx';
import { Failed, Loading } from '../parts/Loading.tsx';
import { live } from '../state/live.ts';
import { Authors, authorsOf } from './authors.ts';
import { Composer } from './Composer.tsx';
import { Following } from './Following.tsx';
import type { CommentRights, CommentsPlace } from './place.ts';
import { tellNotTold } from './notTold.ts';
import { ThreadView } from './ThreadView.tsx';
import { joined, threadsOf } from './threads.ts';
import styles from './Comments.module.css';

/** Reading on until the first comment of every reply is there ends here. */
const MOST_PAGES = 30;
interface Loaded { comments: ReadComment[]; pages: number; hasMore: boolean; openThreads: number }
async function load(place: CommentsPlace, wanted: number): Promise<Loaded> {
  const pages: ReadComment[][] = [];
  let [before, openThreads]: [Id<'comment'> | null, number] = [null, 0];
  do {
    const page: CommentPage = await call('listComments', { params: { ...place }, query: before ? { before } : {} });
    pages.push(page.comments);
    if (before === null) openThreads = page.openThreads;
    before = page.next;
  } while (before !== null && pages.length < MOST_PAGES && (pages.length < wanted || threadsOf(joined(pages)).isTorn));
  return { comments: joined(pages), pages: pages.length, hasMore: before !== null, openThreads };
}

/** Everything people wrote about a record, oldest first, with the field for a new comment below. */
export function Comments({ place, rights }: { place: CommentsPlace; rights: CommentRights }) {
  const { baseId, tableId, recordId } = place;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [version, setVersion] = useState(0);
  const end = useRef<HTMLDivElement>(null);
  const turn = useRef(0);
  const pages = useRef(1);
  const reload = useCallback(async (wanted = pages.current): Promise<void> => {
    const mine = ++turn.current;
    try {
      const next = await load({ baseId, tableId, recordId }, wanted);
      if (mine !== turn.current) return;
      pages.current = next.pages;
      setLoaded(next); setError(null);
    } catch (problem) { if (mine === turn.current) setError(problem); }
  }, [baseId, tableId, recordId]);
  useEffect(() => {
    void reload();
    const stop = live.listen((news) => { if (news.type === 'again' || news.type === 'access' || (news.type === 'comments' && news.recordId === recordId && isMeantFor(baseId, news.door))) void reload(); });
    return () => { stop(); turn.current += 1; };
  }, [reload, baseId, recordId]);
  const authors = useMemo(() => authorsOf(loaded?.comments ?? []), [loaded]);
  // Like a letter that goes on: one begins at the end.
  const isThere = loaded !== null;
  useEffect(() => { if (isThere) end.current?.scrollIntoView({ block: 'end' }); }, [isThere]);

  if (error !== null && !loaded) return <Failed error={error} onRetry={() => { void reload(); }} />;
  if (!loaded) return <Loading />;
  const { threads } = threadsOf(loaded.comments);
  const send = async (text: string, idempotencyKey: string, replyTo: string | null): Promise<void> => {
    const saved = await call('createComment', { params: { ...place }, body: { text, replyTo: replyTo as ReadComment['id'] | null }, idempotencyKey });
    tellNotTold(saved);
    await reload();
    setVersion((now) => now + 1);
    if (replyTo === null) end.current?.scrollIntoView({ block: 'end' });
  };
  return (
    <Authors value={authors}><div className={styles['comments']}>
      <Following key={version} place={place} openThreads={loaded.openThreads} />
      {loaded.hasMore && <Button onClick={() => { void reload(pages.current + 1); }}>{t('Show older comments')}</Button>}
      {threads.length === 0 && <p className={styles['none']}>{t('Nobody has written anything about this record yet.')}</p>}
      <ol className={styles['threads']}>
        {threads.map((thread) => <ThreadView key={thread.first.id} thread={thread} place={place} rights={rights} onChanged={() => reload()} onReply={(text, key) => send(text, key, thread.first.id)} />)}
      </ol>
      {rights.canWrite && <Composer baseId={baseId} label={t('Write a comment')} button={t('Send')} place={recordId} onSend={(text, key) => send(text, key, null)} />}
      <div ref={end} />
    </div></Authors>
  );
}
