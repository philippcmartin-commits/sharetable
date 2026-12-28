import { t } from '@sharetable/shared';
import { messageOf } from '../../../api/ApiError.ts';
import { Button } from '../../../parts/Button.tsx';
import type { Trouble } from '../../frame/Frame.tsx';
import type { Translated } from '../preview/usePreview.ts';
import styles from './Desk.module.css';

type Place = { file: string | null; line: number | null };
/** Below the code: what is wrong in it, and what went wrong while it ran. Each leads to its line. */
export function Said({ translated: { problems, error, isWorking, again }, troubles, onGoTo, onClear }: { translated: Translated; troubles: readonly Trouble[]; onGoTo: (place: Place) => void; onClear: () => void }) {
  const count = problems.length + troubles.length;
  return (
    <section aria-label={t('Console')} className={styles['said']}>
      <header><h3>{t('Console')}</h3>
        <p role="status">{isWorking ? t('Looking at the code…') : error ? t('The code could not be checked.') 
          : problems.length > 0 ? t('The preview still shows what worked before.') : count === 0 ? t('No problems found.') : t('Something went wrong while it ran.')}</p>
        {troubles.length > 0 && <Button look="quiet" onClick={onClear}>{t('Clear')}</Button>}</header>
      {error !== null && <p>{messageOf(error)} <Button look="quiet" onClick={again}>{t('Try again')}</Button></p>}
      {count > 0 && <ul>{[...problems, ...troubles].map(({ file, line, text }, index) => <li key={index}>{file === null ? <span>{text}</span>
        : <button type="button" onClick={() => { onGoTo({ file, line }); }}><b>{line ? t('{file}, line {line}', { file, line: String(line) }) : file}</b> {text}</button>}</li>)}</ul>}
    </section>
  );
}
