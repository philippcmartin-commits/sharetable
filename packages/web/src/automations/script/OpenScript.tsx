import { Suspense, lazy, useState } from 'react';
import { t, tCount } from '@sharetable/shared';
import { Button } from '../../parts/Button.tsx';
import type { ScriptStep } from '../draft/scripts.ts';
import styles from './OpenScript.module.css';

const ScriptWindow = lazy(() => import('./ScriptWindow.tsx'));
const PREVIEW_LINES = 8;
/** In the settings of the step: the first lines of its script, and the way into the window where it is written. Only then the editor is loaded. */
export function OpenScript({ step, mayWrite }: { step: ScriptStep; mayWrite: boolean }) {
  const [isOpen, setOpen] = useState(false);
  const lines = (step.code ?? '').split('\n');
  const hidden = lines.length - PREVIEW_LINES;
  if (!mayWrite && !step.code?.trim()) return <p>{t('There is no code yet.')}</p>;
  return (
    <>
      {step.code && <pre className={styles['preview']} tabIndex={0} aria-label={t('Beginning of the script')}>{lines.slice(0,
        PREVIEW_LINES).join('\n')}{hidden > 0 && `\n… ${tCount(hidden, '{count} more line', '{count} more lines')}`}</pre>}
      <Button look={step.code ? 'plain' : 'main'} icon="code" onClick={() => { setOpen(true); }}>{t('Open the code')}</Button>
      {isOpen && <Suspense fallback={<p role="status">{t('Opening…')}</p>}><ScriptWindow step={step} mayWrite={mayWrite} onClose={() => { setOpen(false); }} /></Suspense>}
    </>
  );
}
