import { t, tCount } from '@sharetable/shared';
import { messageOf } from '../../../api/ApiError.ts';
import { Button } from '../../../parts/Button.tsx';
import { useBuilding } from '../building.ts';
import { problemsIn } from '../draft/places.ts';
import styles from './Head.module.css';

/** What keeps the page from being saved or published. */
export function Notices({ isGone }: { isGone: boolean }) {
  const { open, state: { view, conflict, saving, error }, base, goTo } = useBuilding();
  if (isGone) {
    return (
      <div role="alert" className={styles['notice']}>
        <p><strong>{t('This page isn\'t there any more.')}</strong> {t('Somebody has deleted it, or taken away your access. Nothing here can be saved. Pages that were deleted are in the trash of the base.')}</p>
      </div>
    );
  }
  if (conflict) {
    return (
      <div role="alert" className={styles['notice']}>
        <p><strong>{t('Somebody else has changed this page in the meantime.')}</strong> {t('Yours isn\'t saved yet. If you take theirs, "Undo" brings yours back.')}</p>
        <Button onClick={() => { open.takeTheirs(); }}>{t('Take their version')}</Button><Button onClick={() => { open.keepMine(); }}>{t('Keep mine')}</Button>
      </div>
    );
  }
  // The place belongs to what was saved last, so it is looked up there.
  const problems = problemsIn(view.problems, view.config, base);
  const hints = problemsIn(view.hints, view.config, base);
  return (
    <>
      {saving === 'failed' && <div role="alert" className={styles['notice']}><p>{t('Your last changes aren\'t saved: {error}', { error: messageOf(error) })}</p><Button onClick={() => { void open.flush();
        }}>{t('Try again')}</Button><Button onClick={() => { open.undo(); }}>{t('Undo')}</Button></div>}
      {problems.length > 0 && (
        <section aria-label={t('What is missing')} className={styles['notice']}>
          <p><strong>{tCount(problems.length, 'One thing keeps this page from being published.', '{count} things keep this page from being published.')}</strong></p>
          <ul>{problems.map(({ place, where, what }, index) => <li key={index}><button type="button" onClick={() => { goTo(place); }}><b>{where}</b> {what}</button></li>)}</ul>
        </section>
      )}
      {hints.length > 0 && (
        <details className={styles['notice']}>
          <summary>{t('It works, but the extension could get more, or has no use for something.')}</summary>
          <ul>{hints.map(({ place, where, what }, index) => <li key={index}><button type="button" onClick={() => { goTo(place); }}><b>{where}</b> {what}</button></li>)}</ul>
        </details>
      )}
    </>
  );
}
