import { useCallback, useState } from 'react';
import { t } from '@sharetable/shared';
import type { ReadComment } from '@sharetable/shared';
import { Sure } from '../parts/Sure.tsx';
import { call } from '../api/call.ts';
import { MenuButton } from '../parts/Menu.tsx';
import type { MenuItem } from '../parts/Menu.tsx';
import { RichText } from '../parts/RichText.tsx';
import { When } from '../parts/When.tsx';
import { Composer } from './Composer.tsx';
import { editing, keepDraft, useIsWriting } from './drafts.ts';
import { draftOf } from './mentioning.ts';
import { tellNotTold } from './notTold.ts';
import type { CommentRights, CommentsPlace } from './place.ts';
import { Reactions } from './Reactions.tsx';
import { Versions } from './Versions.tsx';
import styles from './OneComment.module.css';

export function OneComment({ comment, place, rights, onChanged }: { comment: ReadComment; place: CommentsPlace; rights: CommentRights; onChanged: () => Promise<void> }) {
  const [doing, setDoing] = useState<'remove' | 'versions' | null>(null);
  const { mentions } = comment;
  const draft = editing(comment.id);
  const isEditing = useIsWriting([draft]);
  const nameOf = useCallback((id: string) => mentions.find((one) => one.id === id)?.name ?? null, [mentions]);
  const at = { ...place, commentId: comment.id };
  if (comment.text === null) return <p className={styles['gone']}>{comment.removedBy ? t('Removed by {name}', { name: comment.removedBy.name }) : t('This comment was removed.')}</p>;
  const { text } = comment;
  const author = comment.author?.name ?? t('someone');
  const edit = (): void => { const begun = draftOf(text, mentions); keepDraft(draft, { ...begun, before: begun.text }); };
  const isOfOther = !comment.own;
  const stop = (): void => { setDoing(null); };
  const items: MenuItem[] = [
    ...(comment.own && rights.canWrite ? [{ label: t('Edit'), icon: 'pencil', onSelect: edit } as const] : []),
    ...(comment.editedAt ? [{ label: t('Earlier versions'), icon: 'history', onSelect: () => { setDoing('versions'); } } as const] : []),
    ...((comment.own && rights.canWrite) || rights.canManage ? [{ label: t('Remove'), icon: 'trash', danger: true, line: true, onSelect: () => { setDoing('remove'); } } as const] : []),
  ];
  return (
    <article aria-label={comment.broughtIn ? t('Imported comment by {name}', { name: author }) : t('Comment by {name}', { name: author })} className={styles['comment']}>
      <header>
        <strong>{comment.author?.name}</strong> <When at={comment.createdAt} />
        {comment.broughtIn && <span title={t('The name and the time are what the file or the other program said')}>{comment.broughtIn.by ? t('imported by {name}', { name: comment.broughtIn.by.name }) : t('imported')}</span>}
        {comment.editedAt && <button type="button" className={styles['edited']} onClick={() => { setDoing('versions'); }}>{t('edited')}</button>}
        <span className={styles['menu']}><MenuButton label={t('More for this comment')} items={items} /></span>
      </header>
      {isEditing ? (
        <Composer baseId={place.baseId} label={t('Change the comment')} button={t('Save')} isFocused place={draft} onCancel={() => {}}
          onSend={async (changed) => { tellNotTold(await call('editComment', { params: at, body: { text: changed } })); await onChanged(); }} />
      ) : <RichText text={text} nameOf={nameOf} />}
      <Reactions comment={comment} at={at} canWrite={rights.canWrite} onChanged={onChanged} />
      {doing === 'versions' && <Versions at={at} now={comment} onClose={stop} />}
      {doing === 'remove' && (
        <Sure title={t('Remove this comment?')} text={isOfOther ? t('Its text is gone for everyone. A line with your name stays in its place, and the audit log notes it.') : t('Its text is gone for everyone, with its earlier versions.')}
          onYes={async () => { await call(isOfOther ? 'removeCommentOfOther' : 'removeComment', { params: at }); await onChanged(); }} onClose={stop} />
      )}
    </article>
  );
}
