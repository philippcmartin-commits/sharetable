import { t } from '@sharetable/shared';
import type { Id, ReadComment } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { Dialog } from '../parts/Dialog.tsx';
import { Failed, Loading } from '../parts/Loading.tsx';
import { RichText } from '../parts/RichText.tsx';
import { Say } from '../parts/Say.tsx';
import { useLoad } from '../parts/useLoad.ts';
import { When } from '../parts/When.tsx';
import type { CommentsPlace } from './place.ts';
import styles from './Versions.module.css';

/** What a comment said before it was changed. Everyone who can read it can see that. */
export function Versions({ at, now, onClose }: { at: CommentsPlace & { commentId: Id<'comment'> }; now: ReadComment; onClose: () => void }) {
  const loaded = useLoad(`${at.commentId} ${now.editedAt ?? ''}`, () => call('commentVersions', { params: at }));
  const nameOf = (id: string): string | null => [...now.mentions, ...(loaded.data?.mentions ?? [])].find((one) => one.id === id)?.name ?? null;
  return (
    <Dialog title={t('Versions of this comment')} size="l" onClose={onClose}>
      <ol className={styles['versions']}>
        <li><p><Say text="Now, since {when}" when={<When at={now.editedAt ?? now.createdAt} />} /></p><RichText text={now.text ?? ''} nameOf={nameOf} /></li>
        {loaded.data?.versions.map(({ text, writtenAt }) => <li key={writtenAt}><p><Say text="Written {when}" when={<When at={writtenAt} />} /></p><RichText text={text} nameOf={nameOf} /></li>)}
      </ol>
      {loaded.state === 'loading' && <Loading />}
      {loaded.state === 'failed' && <Failed error={loaded.error} onRetry={loaded.reload} />}
    </Dialog>
  );
}
