import { useState } from 'react';
import { t, tCount } from '@sharetable/shared';
import type { Id, ReadComment } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { IconButton } from '../parts/Button.tsx';
import { Popover } from '../parts/Popover.tsx';
import { tell } from '../parts/Toasts.tsx';
import type { CommentsPlace } from './place.ts';
import styles from './Reactions.module.css';

/** With names, because a screen reader may say something else for the picture, or nothing. */
const OFFERED: readonly (readonly [string, string])[] = [
  ['👍', t('Thumbs up')], ['👎', t('Thumbs down')], ['✅', t('Done')], ['👀', t('Looking at it')], ['❤️', t('Heart')], ['🎉', t('Celebrate')], ['😂', t('Laughing')], ['🤔', t('Thinking')],
  ['🙏', t('Thanks')], ['🔥', t('Fire')], ['🚀', t('Rocket')], ['❓', t('Question')],
];
export function Reactions({ comment, at, canWrite, onChanged }: { comment: ReadComment; at: CommentsPlace & { commentId: Id<'comment'> }; canWrite: boolean; onChanged: () => Promise<void> }) {
  const [anchor, setAnchor] = useState<Element | null>(null);
  const toggle = (emoji: string, on: boolean): void => { tell(call('toggleReaction', { params: at, body: { emoji, on } }).then(onChanged)); };
  if (comment.reactions.length === 0 && !canWrite) return null;
  return (
    <div className={styles['reactions']}>
      {comment.reactions.map(({ emoji, count, own, users }) => {
        const more = count - users.length;
        const names = users.map(({ name }) => name).join(', '); // no text
        const who = users.length === 0 ? tCount(count, 'Someone', '{count} people') : more > 0 ? tCount(more, '{names} and {count} more', '{names} and {count} more', { names }) : names;
        return <button key={emoji} type="button" aria-pressed={own} disabled={!canWrite} title={who} aria-label={`${emoji} ${count}: ${who}`} onClick={() => { toggle(emoji, !own); }}>{emoji} {count}</button>;
      })}
      {canWrite && <IconButton icon="smile" label={t('React')} aria-haspopup="dialog" aria-expanded={anchor !== null} onClick={(event) => { setAnchor(event.currentTarget); }} />}
      {anchor && (
        <Popover anchor={anchor} label={t('Reactions')} onClose={() => { setAnchor(null); }}>
          <div className={styles['offered']}>
            {OFFERED.map(([emoji, name]) => (
              <button key={emoji} type="button" title={name} aria-label={name} onClick={() => { setAnchor(null); toggle(emoji, comment.reactions.find((one) => one.emoji === emoji)?.own !== true); }}>{emoji}</button>
            ))}
          </div>
        </Popover>
      )}
    </div>
  );
}
