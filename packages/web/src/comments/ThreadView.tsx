import { useState } from 'react';
import { t, tCount } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { names } from '../look/names.ts';
import { Button } from '../parts/Button.tsx';
import { tell } from '../parts/Toasts.tsx';
import { Composer } from './Composer.tsx';
import { editing, useIsWriting } from './drafts.ts';
import { OneComment } from './OneComment.tsx';
import type { CommentRights, CommentsPlace } from './place.ts';
import type { Thread } from './threads.ts';
import styles from './ThreadView.module.css';

/** A comment with its replies. One that is done is folded, but stays in its place. */
export function ThreadView({ thread: { first, replies }, place, rights, onChanged, onReply }: {
  thread: Thread; place: CommentsPlace; rights: CommentRights; onChanged: () => Promise<void>; onReply: (text: string, idempotencyKey: string) => Promise<void>;
}) {
  const [isUnfolded, setUnfolded] = useState(false);
  const [isAnswering, setAnswering] = useState(false);
  const isReplying = useIsWriting([first.id]) || isAnswering;
  // Somebody else can resolve it at any moment. What is being written stays on the screen.
  const isWriting = useIsWriting([first, ...replies].map(({ id }) => editing(id))) || isReplying;
  const [busy, setBusy] = useState(false);
  const { resolved } = first;
  const resolve = (next: boolean): void => {
    setBusy(true);
    tell(call('resolveComment', { params: { ...place, commentId: first.id }, body: { resolved: next } }).then(onChanged).then(() => { setUnfolded(false); }).finally(() => { setBusy(false); }));
  };
  const count = replies.length + 1;
  if (resolved && !isUnfolded && !isWriting) {
    return (
      <li className={names(styles['thread'], styles['done'])}>
        <span>{resolved.by ? t('Resolved by {name}', { name: resolved.by.name }) : t('Resolved')}</span>
        <Button look="quiet" aria-expanded={false} onClick={() => { setUnfolded(true); }}>{tCount(count, 'Show {count} comment', 'Show {count} comments')}</Button>
      </li>
    );
  }
  return (
    <li className={styles['thread']}>
      <OneComment comment={first} place={place} rights={rights} onChanged={onChanged} />
      {replies.length > 0 && <ol className={styles['replies']}>{replies.map((reply) => <li key={reply.id}><OneComment comment={reply} place={place} rights={rights} onChanged={onChanged} /></li>)}</ol>}
      {rights.canWrite && (isReplying ? (
        <Composer baseId={place.baseId} label={t('Write a reply')} button={t('Reply|verb')} isFocused place={first.id}
          onSend={onReply} onDone={() => { setAnswering(false); }} onCancel={() => { setAnswering(false); }} />
      ) : (
        <div className={styles['actions']}>
          {/* A removed comment takes no more replies. */}
          {first.text !== null && <Button look="quiet" icon="comment" onClick={() => { setAnswering(true); }}>{t('Reply|verb')}</Button>}
          <Button look="quiet" icon={resolved ? 'undo' : 'check'} busy={busy} onClick={() => { resolve(!resolved); }}>{resolved ? t('Open again') : t('Resolve')}</Button>
          {resolved && !isWriting && <Button look="quiet" aria-expanded onClick={() => { setUnfolded(false); }}>{t('Fold')}</Button>}
        </div>
      ))}
    </li>
  );
}
