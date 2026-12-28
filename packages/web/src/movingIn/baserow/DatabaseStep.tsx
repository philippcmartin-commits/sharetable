import { t } from '@sharetable/shared';
import type { BaserowLook } from '@sharetable/shared';
import { call } from '../../api/call.ts';
import { ChoiceList } from '../../parts/ChoiceList.tsx';
import { FormError } from '../../parts/FormError.tsx';
import { useSubmit } from '../../parts/useSubmit.ts';
import { Setting } from '../../structure/settings/Setting.tsx';
import { withHelp } from '../problems.ts';
import { Step } from '../Step.tsx';
import { useStoppable } from '../useStoppable.ts';
import { databaseText, loginOf } from './baserowTexts.ts';
import { refusedIn } from './LoginStep.tsx';
import type { StepProps } from './LoginStep.tsx';
import styles from '../MovingIn.module.css';

export function DatabaseStep({ workspaceId, isShown, entered, databases, databaseId, onDatabase, onLook, onRefused, onBack }: StepProps & {
  databases: BaserowLook['databases']; databaseId: number | null; onDatabase: (id: number) => void; onLook: (look: NonNullable<BaserowLook['database']>) => void;
}) {
  const { ask, stop } = useStoppable();
  const { busy, submit, error } = useSubmit(() => ask(async (signal) => {
    if (databaseId === null) return;
    try {
      const { database } = await withHelp(() => call('lookAtBaserow', { params: { workspaceId }, body: { address: entered.address.trim(), login: loginOf(entered), databaseId }, signal }));
      if (!database) throw new Error(t('This database isn’t there any more. Go back and look again.'));
      onLook(database);
    } catch (failed) {
      const about = signal.aborted ? null : refusedIn(failed);
      if (!about) throw failed;
      onRefused(about);
    }
  }));
  const next = { label: t('Look at it'), busy, disabled: databaseId === null, run: submit };
  return (
    <Step title={t('Baserow: which database')} isShown={isShown} onBack={() => { stop(); onBack(); }} next={databases.length > 0 ? next : undefined}>
      {databases.length === 0
        ? <p className={styles['text']}>
          {t('This login shows no database.')} {entered.kind === 'token' ? t('Give the token the right to read in Baserow, then go back and try again.') : t('Go back and sign in with an account that sees it.')}
        </p>
        : (
          <>
            <p className={styles['text']}>{t('One database becomes one base. ShareTable first looks at it, which changes nothing here or there.')}</p>
            <Setting label={t('Database')} plain>
              <ChoiceList label={t('Database')} many={false} chosen={databaseId === null ? [] : [String(databaseId)]} choices={databases.map((one) => ({ id: String(one.id), name: databaseText(one) }))}
                onChange={([id]) => { if (id !== undefined) onDatabase(Number(id)); }} />
            </Setting>
          </>
        )}
      {busy && <p role="status">{t('The server is being asked. That can take a minute.')}</p>}
      <FormError>{error}</FormError>
    </Step>
  );
}
