import { useState } from 'react';
import { t } from '@sharetable/shared';
import { Failed, Loading } from '../parts/Loading.tsx';
import { Say } from '../parts/Say.tsx';
import { usePlace } from '../state/place.ts';
import { loadBase, useBase } from '../state/places.ts';
import { Go } from '../shell/Go.tsx';
import { peopleRows, separateRows } from './accessRows.ts';
import { AiInstructions } from './AiInstructions.tsx';
import { Check } from './Check.tsx';
import { FieldRules } from './FieldRules.tsx';
import { Frame } from './Frame.tsx';
import { basePlaceOf } from './grantPlace.ts';
import { loadAccess } from './loadAccess.ts';
import type { AccessState } from './loadAccess.ts';
import { People } from './People.tsx';
import { RecordRules } from './RecordRules.tsx';
import { Separate } from './Separate.tsx';
import { useAccess } from './useAccess.ts';

type Tab = 'people' | 'separate' | 'fields' | 'records' | 'ai' | 'check';
const TABS: readonly (readonly [Tab, string])[] = [
  ['people', t('People')], ['separate', t('Separate rights')], ['fields', t('Field rules')], ['records', t('Record rules')], ['ai', t('AI')], ['check', t('Check')],
];

/** Access rules of one base, in six sections. The tab lives in this screen, not in the address. */
export default function Access() {
  const place = usePlace();
  const baseId = place.page === 'base' ? place.baseId : null;
  const baseState = useBase();
  const base = baseState.data;
  const { data, isOld, error, reload } = useAccess<AccessState | null>(`access-${baseId ?? ''}-${base?.workspaceId ?? ''}`, () => (baseId && base ? loadAccess(baseId, base.workspaceId) : Promise.resolve(null))); // no text
  const [tab, setTab] = useState<Tab>('people');
  if (!base) {
    return baseState.error ? <Failed error={baseState.error} onRetry={() => { void loadBase(); }} /> : <Loading />;
  }
  if (error) return <Failed error={error} onRetry={reload} />;
  if (!data) return <Loading what={t('Loading access')} />;
  const { roles, people, access, workspace } = data;
  return (
    <Frame name={base.name} tabs={TABS} tab={tab} onTab={setTab} isOld={isOld} onRetry={reload}>
      {tab === 'people' && <People place={basePlaceOf(base)} rows={peopleRows(workspace?.roles ?? [], access, roles, people, base)}
        given={access.roles} roles={roles} people={people} onChanged={reload}
        note={workspace ? <Say text="Roles given on the workspace show here too and apply to this base. Change them <there>on the workspace</there>."
          there={(words) => <Go to={{ page: 'workspaceAccess', workspaceId: base.workspaceId }}>{words}</Go>} />
          : t('You can\'t see who has access from the workspace. Its owners and others may have a role here too. This list only has what was given in this base.')}
        empty={workspace ? t('No roles in this base') : t('No roles were given in this base')} />}
      {tab === 'separate' && <Separate place={basePlaceOf(base)} rows={separateRows([...workspace?.permissions ?? [], ...access.permissions], roles, people, base)} roles={roles} people={people} mayInWorkspace={workspace !== null}
        notes={[t('Owners have these rights, and people with a role that includes them. Everyone else needs them given here or on the workspace. They only work where the person also has a role.'),
          ...(workspace ? [] : [t('You can\'t see who has access from the workspace. Someone may have a right from there that isn\'t in this list.')])]}
        empty={workspace ? t('No separate rights') : t('No separate rights were given in this base')} onChanged={reload} />}
      {tab === 'fields' && <FieldRules base={base} roles={roles} people={people} rules={access.fieldRules} onChanged={reload} />}
      {tab === 'records' && <RecordRules base={base} roles={roles} people={people} rules={access.recordRules} onChanged={reload} />}
      {tab === 'ai' && <AiInstructions base={base} />}
      {tab === 'check' && <Check base={base} people={people} />}
    </Frame>
  );
}
