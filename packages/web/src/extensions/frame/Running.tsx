import { t } from '@sharetable/shared';
import { Button } from '../../parts/Button.tsx';
import { Empty } from '../../parts/Loading.tsx';
import { Frame } from './Frame.tsx';
import type { Stopped } from './Frame.tsx';
import type { RunningState } from './useRunning.ts';
import styles from './Pane.module.css';

/** What a person reads when an extension was ended. */
const WHY: Readonly<Record<Stopped, string>> = {
  hangs: t('This extension did not answer any more, so it was ended.'), tooMuch: t('This extension asked for too much at once, so it was ended.'),
  unknownMessage: t('This extension tried something that is not allowed, so it was ended.'), left: t('This extension tried to open another page, so it was ended.'),
  keyboard: t('This extension took the keyboard again and again while you were writing somewhere else, so it was ended.'),
};
/** The frame, or in its place the sentence why there is none, with the way to begin again. */
export function Running({ state: { run, stopped, asks, waits, start, stop }, ...frame }: { state: RunningState } & Omit<Parameters<typeof Frame>[0], 'onStop'>) {
  if (asks) return <Empty title={t('Show this extension?')}><p>{t('It got stuck when it was open here the last time, and can make this page stand still again.')}</p><Button look="main" onClick={start}>{t('Show it anyway')}</Button></Empty>;
  if (stopped) return <div role="alert" className={styles['stopped']}><p>{WHY[stopped]}</p><Button onClick={start}>{t('Start again')}</Button></div>;
  if (waits) return <p role="status" className={styles['stopped']}>{t('The browser is still ending an extension that got stuck. This one begins by itself in a few seconds.')}</p>;
  return <Frame key={run} {...frame} onStop={stop} />;
}
