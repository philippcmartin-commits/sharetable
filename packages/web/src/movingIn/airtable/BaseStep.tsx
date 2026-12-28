import { t } from '@sharetable/shared';
import type { AirtableBases, AirtableLook } from '@sharetable/shared';
import { ApiError } from '../../api/ApiError.ts';
import { call } from '../../api/call.ts';
import { ChoiceList } from '../../parts/ChoiceList.tsx';
import { FormError } from '../../parts/FormError.tsx';
import { useSubmit } from '../../parts/useSubmit.ts';
import { Setting } from '../../structure/settings/Setting.tsx';
import { withHelp } from '../problems.ts';
import { Step } from '../Step.tsx';
import { useStoppable } from '../useStoppable.ts';
import type { StepProps } from './TokenStep.tsx';
import styles from '../MovingIn.module.css';

export const isAboutToken = (error: unknown): error is ApiError => error instanceof ApiError && error.path.includes('token');

export function BaseStep({ workspaceId, isShown, token, bases, baseId, timeZone, onBase, onLook, onRefused, onBack }: StepProps & {
  bases: AirtableBases['bases']; baseId: string | null; timeZone: string; onBase: (id: string) => void; onLook: (look: AirtableLook) => void;
}) {
  const { ask, stop } = useStoppable();
  const { busy, submit, error } = useSubmit(() => ask(async (signal) => {
    if (baseId === null) return;
    try { onLook(await withHelp(() => call('lookAtAirtable', { params: { workspaceId }, body: { token, baseId, timeZone }, signal }))); } catch (failed) {
      if (!isAboutToken(failed)) throw failed;
      onRefused(failed.message);
    }
  }));
  const next = { label: t('Look at it'), busy, disabled: baseId === null, run: submit };
  return (
    <Step title={t('Airtable: which base')} isShown={isShown} onBack={() => { stop(); onBack(); }} next={bases.length > 0 ? next : undefined}>
      {bases.length === 0
        ? <p className={styles['text']}>{t('This token shows no base. Add the bases you want to move under “Access” of the token in Airtable, then go back and try again.')}</p>
        : (
          <>
            <p className={styles['text']}>{t('These are the bases that your token shows. ShareTable first looks at the tables only, which changes nothing here or there. Move one base after the other.')}</p>
            <Setting label={t('Base')} plain>
              <ChoiceList label={t('Base')} many={false} chosen={baseId === null ? [] : [baseId]} choices={bases.map(({ id, name }) => ({ id, name: name || t('Without a name') }))}
                onChange={([id]) => { if (id !== undefined) onBase(id); }} />
            </Setting>
          </>
        )}
      {busy && <p role="status">{t('Airtable is being asked. That can take a minute.')}</p>}
      <FormError>{error}</FormError>
    </Step>
  );
}
