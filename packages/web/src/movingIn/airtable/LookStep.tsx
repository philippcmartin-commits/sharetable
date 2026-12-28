import { t } from '@sharetable/shared';
import type { AirtableLook, MoveState } from '@sharetable/shared';
import { call } from '../../api/call.ts';
import { FormError } from '../../parts/FormError.tsx';
import { useSubmit } from '../../parts/useSubmit.ts';
import { Check } from '../../structure/settings/Setting.tsx';
import { NewBase } from '../NewBase.tsx';
import { withHelp } from '../problems.ts';
import type { Starter } from '../starting.ts';
import { StaysBehind } from '../StaysBehind.tsx';
import { Step } from '../Step.tsx';
import { TableCounts } from '../TableCounts.tsx';
import { automationsText, cantStart, commentTime, mayComment, recordTime } from './airtableTexts.ts';
import { isAboutToken } from './BaseStep.tsx';
import type { StepProps } from './TokenStep.tsx';
import styles from '../MovingIn.module.css';

/** What the person decides after they have seen what is there. */
export interface Wanted { name: string; timeZone: string; comments: boolean }

/** What would come along, and the start. */
export function LookStep({ workspaceId, isShown, token, start, look, wanted, onWanted, onRefused, onStarted, onBack }: StepProps & {
  start: Starter; look: AirtableLook; wanted: Wanted; onWanted: (wanted: Wanted) => void; onStarted: (move: MoveState) => void;
}) {
  const { name, timeZone, comments } = wanted;
  const change = (changes: Partial<Wanted>): void => { onWanted({ ...wanted, ...changes }); };
  const [canComment, refused] = [mayComment(look), cantStart(look)];
  const { busy, submit, error, errorAt } = useSubmit(async () => {
    if (!name.trim()) return;
    const body = { token, baseId: look.base.id, timeZone, name: name.trim(), comments: comments && canComment };
    // no text: a key
    try { onStarted(await withHelp(() => start({ source: `airtable ${body.baseId}`, name: body.name }, () => call('importAirtable', { params: { workspaceId }, body })))); } catch (failed) {
      if (!isAboutToken(failed)) throw failed;
      onRefused(failed.message);
    }
  });
  return (
    <Step title={t('Airtable: “{name}”', { name: look.base.name })} isShown={isShown} onBack={onBack} next={{ label: t('Move it here'), busy, disabled: refused !== null, run: submit }}>
      {refused && <p className={styles['warning']} role="alert">{refused}</p>}
      <section className={styles['part']} aria-label={t('What comes along')}>
        <h3>{t('What comes along')}</h3>
        <TableCounts columns={[t('Fields'), t('Views')]} tables={look.tables.map(({ name: table, fields, views }) => ({ name: table, numbers: [fields, views] }))} />
        <p className={styles['text']}>{automationsText(look.automations)}</p>
        <p className={styles['text']}>{recordTime(look.recordsPerSecond)}</p>
        <p className={styles['text']}>{t('People in the records become the accounts in this workspace with the same email address, which gives them no access. All others come along as names.')}</p>
        <Check checked={comments && canComment} disabled={!canComment} onChange={(on) => { change({ comments: on }); }}
          hint={canComment ? commentTime(look.commentedPerSecond)
            : t('This token may not read comments. If you want them, give it the right data.recordComments:read in Airtable, then go back and look again.')}>{t('Bring comments along')}</Check>
      </section>
      <StaysBehind left={look.left} more={look.more} />
      <NewBase name={name} onName={(next) => { change({ name: next }); }} error={name.trim() ? errorAt('name') : t('The new base needs a name.')}
        zone={{ value: timeZone, onChange: (zone) => { change({ timeZone: zone }); }, hint: t('Airtable shows times to each person in their own zone. In the new base, days and formulas follow this one.') }} />
      <FormError>{error}</FormError>
    </Step>
  );
}
