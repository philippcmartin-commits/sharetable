import { useLayoutEffect, useRef, useState } from 'react';
import { t } from '@sharetable/shared';
import { Button, IconButton } from '../../parts/Button.tsx';
import type { ConsoleLine, Shown } from './consoleLines.ts';
import type { CodePlace } from './editor/marks.ts';
import styles from './Console.module.css';

const LEVELS: Readonly<Record<ConsoleLine['level'], string | null>> = { log: null, warning: t('Warning'), error: t('Error'), note: null };
/** More at once makes the window slow. The first lines come with a click. */
const MOST = 1000;
/** Closer than this to the end counts as being there. */
const NEAR_PX = 24;

/** What the script writes, while it runs. It scrolls along as long as nobody has scrolled up. */
export function Console({ shown, isLarge, onLarge, onGoTo }: { shown: Shown; isLarge: boolean; /** null: it always has the whole place. */ onLarge: ((isLarge: boolean) => void) | null;
  onGoTo: (place: CodePlace) => void }) {
  const list = useRef<HTMLDivElement>(null);
  const isAtEnd = useRef(true);
  const [isAll, setAll] = useState(false);
  const { stage, words, lines, problem, isOld } = shown;
  const hidden = isAll ? 0 : Math.max(0, lines.length - MOST);
  useLayoutEffect(() => { if (isAtEnd.current && list.current) list.current.scrollTop = list.current.scrollHeight; });
  return (
    <div className={styles['console']}>
      <header>
        <h3>{t('Console')}</h3><p role="status" data-stage={stage}>{words}</p>
        {onLarge && <IconButton icon={isLarge ? 'down' : 'up'} label={isLarge ? t('Smaller console') : t('Larger console')} aria-expanded={isLarge} onClick={() => { onLarge(!isLarge); }} />}
      </header>
      <div ref={list} className={styles['lines']} tabIndex={0} role="log" aria-label={t('Console')}
        onScroll={({ currentTarget: { scrollTop, scrollHeight, clientHeight } }) => { isAtEnd.current = scrollHeight - scrollTop - clientHeight < NEAR_PX; }}>
        {stage === 'nothing' && <p className={styles['empty']}>{t('"Test this step" runs the script, and what it writes with console.log() stands here.')}</p>}
        {hidden > 0 && <Button look="quiet" onClick={() => { isAtEnd.current = false; setAll(true); }}>{t('Show {number} earlier lines', { number: hidden })}</Button>}
        {lines.slice(hidden).map(({ level, text }, index) => <p key={hidden + index} data-level={level}>{LEVELS[level] && <b>{LEVELS[level]} </b>}{text}</p>)}
        {stage === 'worked' && lines.length === 0 && <p className={styles['empty']}>{t('The script wrote nothing.')}</p>}
        {problem && (
          <div className={styles['problem']}>
            <p>{problem.text}</p>
            {problem.place && <Button onClick={() => { if (problem.place) onGoTo(problem.place); }}>{t('Go to line {line}', { line: String(problem.place.line) })}</Button>}
          </div>
        )}
        {isOld && (stage === 'worked' || stage === 'failed') && <p className={styles['empty']}>
          {problem?.place ? t('The code was changed since this test, so the line can be another one now.') : t('The code was changed since this test.')}</p>}
      </div>
    </div>
  );
}
