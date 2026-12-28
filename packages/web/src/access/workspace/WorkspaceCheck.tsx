import { useRef, useState } from 'react';
import { locale, t } from '@sharetable/shared';
import type { Explanation, Id, PeopleAnswer, Scope, WorkspaceAccessAnswer } from '@sharetable/shared';
import { messageOf } from '../../api/ApiError.ts';
import { call } from '../../api/call.ts';
import { Button } from '../../parts/Button.tsx';
import { FormError } from '../../parts/FormError.tsx';
import { Select } from '../../parts/Select.tsx';
import { Permissions } from '../Permissions.tsx';
import styles from '../Check.module.css';

interface Asked { isBusy: boolean; result: Explanation | null; error: string | null }
const NOTHING: Asked = { isBusy: false, result: null, error: null };
/** What a person may do in the workspace or one of its bases, and which grant decides. Fields and records are asked about in the base itself. */
export function WorkspaceCheck({ workspaceId, people, bases }: { workspaceId: Id<'workspace'>; people: PeopleAnswer; bases: WorkspaceAccessAnswer['bases'] }) {
  const [userId, setUserId] = useState('');
  const [baseId, setBaseId] = useState('');
  const [{ isBusy, result, error }, setAsked] = useState<Asked>(NOTHING);
  /** An answer to an earlier question belongs to somebody or something else. */
  const turn = useRef(0);
  const forget = (): void => { turn.current += 1; setAsked(NOTHING); };
  const byName = (a: { name: string }, b: { name: string }): number => a.name.localeCompare(b.name, locale());
  const named = bases.flatMap(({ id, name }) => (name === null ? [] : [{ id, name }])).sort(byName);
  const person = people.users.find(({ id }) => id === userId);
  const explain = (): void => {
    if (userId === '') return;
    forget();
    const mine = turn.current;
    const show = (asked: Asked): void => { if (mine === turn.current) setAsked(asked); };
    const target: Scope = baseId === '' ? { level: 'workspace', id: workspaceId } : { level: 'base', id: baseId as Id<'base'> };
    setAsked({ ...NOTHING, isBusy: true });
    call('explainInWorkspace', { params: { workspaceId }, body: { userId: userId as Id<'user'>, target } })
      .then((answer) => { show({ ...NOTHING, result: answer }); }, (failed: unknown) => { show({ ...NOTHING, error: messageOf(failed) }); });
  };
  return (
    <section className={styles['section']} aria-label={t('Check access')}>
      <header className={styles['header']}><h2>{t('Check')}</h2></header>
      <p className={styles['note']}>{t('Choose a person and, if you want, a base. You see what they may do there and which role decides. Fields and records are checked in the access of the base.')}</p>
      <div className={styles['form']}>
        <div className={styles['field']}>
          <span className={styles['label']} aria-hidden="true">{t('Person')}</span>
          <Select<string> label={t('Person')} value={userId} options={[['', t('Choose a person')], ...people.users.toSorted(byName).map(({ id, name }) => [id, name] as const)]} onChange={(id) => { setUserId(id); forget(); }} />
        </div>
        <div className={styles['field']}>
          <span className={styles['label']} aria-hidden="true">{t('Where')}</span>
          <Select<string> label={t('Where')} value={baseId} options={[['', t('The whole workspace')], ...named.map(({ id, name }) => [id, t('Base: {name}', { name })] as const)]} onChange={(id) => { setBaseId(id); forget(); }} />
        </div>
        <div className={styles['actions']}><Button look="main" busy={isBusy} disabled={userId === ''} onClick={explain}>{t('Check access')}</Button></div>
        <FormError>{error}</FormError>
      </div>
      {result && (
        <section className={styles['result']} aria-label={t('Result')}>
          <h3>{person ? t('What {name} may do', { name: person.name }) : t('What this person may do')}</h3>
          <Permissions permissions={result.permissions} />
        </section>
      )}
    </section>
  );
}
