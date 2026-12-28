import { t, tCount } from '@sharetable/shared';
import type { DraftStep, Id } from '@sharetable/shared';
import { grantPrincipalOptions } from '../../../access/principals.ts';
import { call } from '../../../api/call.ts';
import { ChoiceList } from '../../../parts/ChoiceList.tsx';
import { Failed } from '../../../parts/Loading.tsx';
import { useLoad } from '../../../parts/useLoad.ts';
import { Setting } from '../../../structure/settings/Setting.tsx';
import { useEditing, useScope, useStepChange } from '../../editing.ts';
import { OneValue } from '../../values/OneValue.tsx';
import { ValueField } from '../../values/ValueField.tsx';
import styles from '../Settings.module.css';
import { WideSetting } from './WideSetting.tsx';

/** Who is told, what they read, and the record that it leads to. */
export function NotifyForm({ step }: { step: Extract<DraftStep, { type: 'notify' }> }) {
  const { base } = useEditing();
  const scope = useScope(step.id);
  const change = useStepChange(step);
  const loaded = useLoad(`people-to-notify-${base.id}`, () => call('peopleInBase', { params: { baseId: base.id } }));
  const choices = grantPrincipalOptions(loaded.data ?? { users: [], groups: [] }).map(([id, name]) => ({ id, name }));
  const chosen = [...(step.userIds ?? []).map((id) => `user:${id}`), ...(step.groupIds ?? []).map((id) => `group:${id}`)];
  const unknown = loaded.data ? chosen.filter((id) => !choices.some((choice) => choice.id === id)) : [];
  const choose = (ids: readonly string[]): void => {
    const of = (kind: string): string[] => ids.flatMap((id) => (id.startsWith(`${kind}:`) ? [id.slice(kind.length + 1)] : []));
    change({ userIds: of('user') as Id<'user'>[], groupIds: of('group') as Id<'group'>[] }, 'people');
  };
  return (
    <>
      <Setting plain label={t('People and groups')} hint={t('Only people who can open this base are told, and nobody who has turned notifications off.')}>
        <ChoiceList label={t('People and groups')} many chosen={chosen} choices={choices} isLoading={loaded.state === 'loading'} onChange={choose} />
      </Setting>
      {loaded.state === 'failed' && <Failed error={loaded.error} onRetry={loaded.reload} />}
      {unknown.length > 0 && <div className={styles['trouble']}><span>{tCount(unknown.length, 'And one person or group whose name you can\'t see.', 'And {count} people or groups whose names you can\'t see.')}</span>
        <button type="button" onClick={() => { choose(chosen.filter((id) => !unknown.includes(id))); }}>{t('Take out')}</button></div>}
      <Setting plain label={t('People from a field')} hint={t('For example whoever is responsible for the record.')}>
        <OneValue label={t('People from a field')} scope={scope} target={{ takes: 'people' }} value={step.people} onChange={(people) => { change({ people }, 'field'); }} />
      </Setting>
      <WideSetting label={t('Text')} hint={t('Each person reads only the values that they can see in the base. The others become "…".')}>
        <ValueField long label={t('Text')} scope={scope} target={{ takes: 'text' }} value={step.text} onChange={(text) => { change({ text }, 'text'); }} />
      </WideSetting>
      <Setting plain label={t('Leads to this record')} hint={t('Whoever can\'t open it gets the message without it.')}>
        <OneValue label={t('Leads to this record')} scope={scope} target={{ takes: 'record', tableId: null }} value={step.recordId} onChange={(recordId) => { change({ recordId }, 'record'); }} />
      </Setting>
    </>
  );
}
