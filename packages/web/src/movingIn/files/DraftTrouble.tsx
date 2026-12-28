import { t, tCount } from '@sharetable/shared';
import { Button } from '../../parts/Button.tsx';
import type { DraftState, ImportDraft } from './importDraft.ts';
import styles from '../MovingIn.module.css';

/** What went wrong with the files as a whole, and what helps. */
export function DraftTrouble({ draft, state: { lost, isWaiting, trouble } }: { draft: ImportDraft; state: DraftState }) {
  if (lost) {
    return (
      <div className={styles['warning']} role="alert">
        <p>{t('The server doesn’t have these files any more. It was started again, or they waited for more than a day.')} {lostText(lost)}</p>
        {lost.known > 0 && <Button onClick={() => { draft.sendAgain(); }}>{t('Send them again')}</Button>}
      </div>
    );
  }
  if (!trouble) return null;
  return <div className={styles['warning']} role="alert"><p>{trouble}</p>{isWaiting && <Button onClick={() => { void draft.resume(); }}>{t('Try again')}</Button>}</div>;
}
/** Files from before the page was loaded again are only known to the server. */
export function lostText({ files, known }: NonNullable<DraftState['lost']>): string {
  if (known === 0) return t('Choose them once more.');
  const rest = files - known;
  const which = rest <= 0 ? t('They can be sent once more.')
    : tCount(rest, '{known} of {files} can be sent once more, and you have to choose the other one again.', '{known} of {files} can be sent once more, and you have to choose the other {count} again.', { known, files });
  return `${which} ${t('What you set for them is gone and has to be set again.')}`;
}
