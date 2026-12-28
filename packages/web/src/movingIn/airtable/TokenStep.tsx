import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { AirtableBases, Id } from '@sharetable/shared';
import { call } from '../../api/call.ts';
import { FormError } from '../../parts/FormError.tsx';
import { TextField } from '../../parts/TextField.tsx';
import { useSubmit } from '../../parts/useSubmit.ts';
import { withHelp } from '../problems.ts';
import { Step } from '../Step.tsx';
import { useStoppable } from '../useStoppable.ts';
import { tokenProblem } from './airtableTexts.ts';
import { TokenHelp } from './TokenHelp.tsx';
import styles from '../MovingIn.module.css';

/** What every step needs. `onRefused`: something is wrong with the token, which is told beside its field. */
export interface StepProps { workspaceId: Id<'workspace'>; isShown: boolean; token: string; onRefused: (message: string) => void; onBack: () => void }

export function TokenStep({ workspaceId, isShown, token, refused, onToken, onBases, onBack }: StepProps & {
  refused: string | null; onToken: (token: string) => void; onBases: (bases: AirtableBases['bases']) => void;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const { ask, stop } = useStoppable();
  const { busy, submit, error, errorAt } = useSubmit(() => ask(async (signal) => {
    const found = tokenProblem(token);
    setProblem(found);
    if (found) return;
    onBases((await withHelp(() => call('listAirtableBases', { params: { workspaceId }, body: { token }, signal }))).bases);
  }));
  return (
    <Step title={t('Airtable: your token')} isShown={isShown} onBack={() => { stop(); onBack(); }} next={{ label: t('Show my bases'), busy, run: submit }}>
      <TokenHelp />
      <div className={styles['narrow']}>
        <TextField label={t('Token')} type="password" value={token} onChange={(next) => { onToken(next); setProblem(null); }} autoComplete="off" spellCheck={false} error={problem ?? refused ?? errorAt('token')}
          hint={t('It stays in this window until you start. ShareTable keeps it in memory while it reads, and never saves it.')} />
      </div>
      <FormError>{error}</FormError>
    </Step>
  );
}
