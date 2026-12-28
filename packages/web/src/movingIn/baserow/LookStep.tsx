import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { BaserowLook, MoveState } from '@sharetable/shared';
import { call } from '../../api/call.ts';
import { FormError } from '../../parts/FormError.tsx';
import { useSubmit } from '../../parts/useSubmit.ts';
import { MatchPeople } from '../MatchPeople.tsx';
import { NewBase } from '../NewBase.tsx';
import { withHelp } from '../problems.ts';
import type { Starter } from '../starting.ts';
import { StaysBehind } from '../StaysBehind.tsx';
import { Step } from '../Step.tsx';
import { TableCounts } from '../TableCounts.tsx';
import { agreedHosts, loginOf, unanswered } from './baserowTexts.ts';
import type { HostAnswers } from './baserowTexts.ts';
import { FileHosts } from './FileHosts.tsx';
import { refusedIn } from './LoginStep.tsx';
import type { StepProps } from './LoginStep.tsx';
import styles from '../MovingIn.module.css';

/** What the person decides after they have seen what is there. */
export interface Wanted { name: string; timeZone: string; matchPeople: boolean; hosts: HostAnswers }

/** What would come along, and the start. */
export function LookStep({ workspaceId, isShown, entered, start, look, wanted, onWanted, onRefused, onStarted, onBack }: StepProps & {
  start: Starter; look: NonNullable<BaserowLook['database']>; wanted: Wanted; onWanted: (wanted: Wanted) => void; onStarted: (move: MoveState) => void;
}) {
  const { name, timeZone, matchPeople, hosts } = wanted;
  const change = (changes: Partial<Wanted>): void => { onWanted({ ...wanted, ...changes }); };
  const [tried, setTried] = useState(false);
  const open = unanswered(look.fileHosts, hosts);
  const { busy, submit, error, errorAt } = useSubmit(async () => {
    setTried(true);
    if (!name.trim() || open.length > 0) return;
    const body = { address: entered.address.trim(), login: loginOf(entered), databaseId: look.id, name: name.trim(), timeZone, matchPeople: matchPeople && entered.kind === 'password', fileHosts: agreedHosts(look.fileHosts, hosts) };
    // no text: a key
    try { onStarted(await withHelp(() => start({ source: `baserow ${body.address} ${body.databaseId}`, name: body.name }, () => call('startBaserow', { params: { workspaceId }, body })))); } catch (failed) {
      const about = refusedIn(failed);
      if (!about) throw failed;
      onRefused(about);
    }
  });
  return (
    <Step title={t('Baserow: “{name}”', { name: look.name })} isShown={isShown} onBack={onBack} next={{ label: t('Move it here'), busy, run: submit }}>
      <section className={styles['part']} aria-label={t('What comes along')}>
        <h3>{t('What comes along')}</h3>
        <TableCounts columns={[t('Fields'), t('Records')]} tables={look.tables.map(({ name: table, fields, records }) => ({ name: table, numbers: [fields, records] }))} />
      </section>
      <StaysBehind left={look.left} more={look.leftCount - look.left.length} />
      {look.fileHosts.length > 0 && <FileHosts hosts={look.fileHosts} answers={hosts} missing={tried ? open : []} onAnswers={(next) => { change({ hosts: next }); }} />}
      {entered.kind === 'password' && <MatchPeople checked={matchPeople} onChange={(on) => { change({ matchPeople: on }); }} />}
      <NewBase name={name} onName={(next) => { change({ name: next }); }} error={name.trim() ? errorAt('name') : t('The new base needs a name.')}
        zone={{ value: timeZone, onChange: (zone) => { change({ timeZone: zone }); }, hint: t('Days and formulas in the new base follow this one.') }} />
      <FormError>{error ?? (tried && open.length > 0 ? t('Say yes or no for each of the other servers first.') : null)}</FormError>
    </Step>
  );
}
