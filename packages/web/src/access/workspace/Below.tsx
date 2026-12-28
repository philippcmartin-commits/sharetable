import { useState } from 'react';
import { t, tCount } from '@sharetable/shared';
import type { PeopleAnswer } from '@sharetable/shared';
import { losesText } from '../../admin/signOutText.ts';
import { Button } from '../../parts/Button.tsx';
import { Empty } from '../../parts/Loading.tsx';
import { Sure } from '../../parts/Sure.tsx';
import { say } from '../../parts/Toasts.tsx';
import { Go } from '../../shell/Go.tsx';
import { basePlace } from '../../state/place.ts';
import { grantLine, isDifferent, shownBase } from './baseRows.ts';
import type { BaseRow, OwnGrant } from './baseRows.ts';
import type { GrantPlace } from '../grantPlace.ts';
import { concernedBy } from '../principals.ts';
import styles from './Below.module.css';

const Name = ({ base: { id, name } }: { base: BaseRow }) => (name === null ? <>{shownBase(null)}</> : <Go to={basePlace(id, { part: 'access' })}>{name}</Go>);

interface Taking { base: BaseRow; grant: OwnGrant }
const whatFollows = ({ base, grant: { kind, who, what } }: Taking): string =>
  (kind === 'role' ? t('After that, what the workspace says counts for {who}.', { who }) : t('{who} loses {right} on {where}.', { who, right: what, where: shownBase(base.name) }));

/** Each base of the workspace, and what counts there instead of what was given above. */
export function Below({ place, bases, people, onChanged }: { place: GrantPlace; bases: readonly BaseRow[]; people: PeopleAnswer; onChanged: () => void }) {
  const [taking, setTaking] = useState<Taking | null>(null);
  const [different, same] = [bases.filter(isDifferent), bases.filter((base) => !isDifferent(base))];
  const take = async ({ base, grant }: Taking): Promise<void> => {
    await (grant.kind === 'role' ? place.takeRole(grant.id) : place.takeRight({ level: 'base', id: base.id }, grant.id));
    onChanged();
    say(t('{what} was taken away from {who}.', { what: grant.what, who: grant.who }));
  };
  return (
    <section className={styles['section']} aria-label={t('Bases')}>
      <h2>{t('Bases')}</h2>
      <p className={styles['note']}>{t('A role on a base replaces the one from the workspace, for the same person and for whoever is in a group that has one there. Rules for fields and records are set in each base.')}</p>
      {bases.length === 0 && <Empty title={t('No bases in this workspace')} />}
      {different.length > 0 && <ul className={styles['bases']}>
        {different.map((base) => (
          <li key={base.id}>
            <h3><Name base={base} /></h3>
            {base.own.length > 0 && <ul className={styles['own']}>
              {base.own.map((grant) => (
                <li key={grant.id}><span>{grantLine(grant)}</span>
                  <Button look="quiet" icon="cross" aria-label={t('Take away {right} from {who} on {where}', { right: grant.what, who: grant.who, where: shownBase(base.name) })}
                    onClick={() => { setTaking({ base, grant }); }}>{t('Take away')}</Button></li>
              ))}
            </ul>}
            {base.rules > 0 && <p className={styles['note']}>{tCount(base.rules, '{count} rule for fields or records', '{count} rules for fields and records')}</p>}
          </li>
        ))}
      </ul>}
      {same.length > 0 && <>
        <h3>{t('The same as in the workspace')}</h3>
        <ul className={styles['same']}>{same.map((base) => <li key={base.id}><Name base={base} /></li>)}</ul>
      </>}
      {taking && (
        <Sure title={t('Take away {right} from {who}?', { right: taking.grant.what, who: taking.grant.who })} button={t('Take away')}
          text={`${whatFollows(taking)} ${losesText([concernedBy(taking.grant.principal, people)])}`}
          onYes={() => take(taking)} onClose={() => { setTaking(null); }} />
      )}
    </section>
  );
}
