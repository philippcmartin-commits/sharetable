import { useMemo, useState } from 'react';
import { t } from '@sharetable/shared';
import type { DraftStep } from '@sharetable/shared';
import { Select } from '../../parts/Select.tsx';
import { useStore } from '../../state/store.ts';
import { may } from '../../structure/rights.ts';
import { useEditing, useScope } from '../editing.ts';
import { MailPreview } from '../mail/MailPreview.tsx';
import { mailIn } from '../mail/mailOutput.ts';
import { SendToMe } from '../mail/SendToMe.tsx';
import { namesIn } from '../readable/cells.ts';
import { Given } from '../readable/Given.tsx';
import { inputLines, outputLines } from '../readable/stepLines.ts';
import { entryText, resultText } from './results.ts';
import styles from './Testing.module.css';

/** What this step read and gave in the last test. In a repeating group the first entry that failed comes first. */
export function ResultView({ step }: { step: DraftStep }) {
  const { results, base, test } = useEditing();
  const { run: tested } = useStore(test.state);
  const scope = useScope(step.id);
  const result = results.get(step.id);
  const [chosen, setChosen] = useState<string | null>(null);
  // One step finds a record, and the next one only has its ID.
  const names = useMemo(() => namesIn([...results.values()].flatMap(({ runs }) => runs.flatMap(({ input, output }) => [input, output])), base), [results, base]);
  if (!result) return null;
  const run = result.runs.find(({ path }) => path === chosen) ?? result.runs.find(({ status }) => status === 'failed') ?? result.runs[0];
  if (!run) return null;
  const mail = step.type === 'sendEmail' ? mailIn(run.output) : null;
  return (
    <section className={styles['result']} aria-label={t('Last test')} data-status={result.status}>
      <h3>{t('Last test: {result}', { result: resultText(result) })}</h3>
      {result.runs.length > 1 && <Select<string> label={t('Which entry')} value={run.path}
        options={result.runs.slice(0, 1000).map(({ path, status }) => [path, status === 'failed' ? t('{entry} (failed)', { entry: entryText(path) ?? t('Run') }) : entryText(path) ?? t('Run')])} onChange={setChosen} />}
      {run.error && <p role="alert" className={styles['error']}>{run.error}</p>}
      {mail && <><p>{t('A test sends nothing. This is how it looks:')}</p><MailPreview mail={mail} />{tested && may(base, 'mail.send') && <SendToMe baseId={base.id} runId={tested.id} path={run.path} />}</>}
      {run.output != null && !mail && <Given title={t('What it gave')} value={run.output} lines={outputLines(step, run.output, scope, names)} base={base} />}
      {run.input != null && <details><summary>{t('What it used')}</summary><Given title={t('What it used')} value={run.input} lines={inputLines(step, run.input, scope, names)} base={base} /></details>}
      {run.console && <details><summary>{t('What the script wrote')}</summary><Given title={t('What the script wrote')} value={run.console} lines={[]} base={base} /></details>}
    </section>
  );
}
