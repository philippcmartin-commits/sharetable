import { useState } from 'react';
import type { ReactNode } from 'react';
import { t } from '@sharetable/shared';
import type { AccessAnswer, PeopleAnswer, RoleSummary, Scope } from '@sharetable/shared';
import { losesText } from '../admin/signOutText.ts';
import { Sure } from '../parts/Sure.tsx';
import { FormError } from '../parts/FormError.tsx';
import { Button } from '../parts/Button.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { Empty } from '../parts/Loading.tsx';
import { Select } from '../parts/Select.tsx';
import { say } from '../parts/Toasts.tsx';
import { useSubmit } from '../parts/useSubmit.ts';
import type { PeopleRow } from './accessRows.ts';
import { roleGrantBody } from './bodies.ts';
import type { GrantPlace } from './grantPlace.ts';
import { concernedBy, grantPrincipalFromOption, grantPrincipalOption, principalName, roleName, roleOptions, scopeOfOption, scopeOptionValue, wholeOption } from './principals.ts';
import type { RoleRef } from './principals.ts';
import { PrincipalSelect } from './PrincipalSelect.tsx';
import styles from './People.module.css';

type Asking = { kind: 'give' } | { kind: 'change'; row: PeopleRow; role: RoleRef } | { kind: 'revoke'; row: PeopleRow };

const optionOf = (place: GrantPlace, scope: Scope): string => (place.baseId ? scopeOptionValue(scope) : wholeOption(scope));

/** Who has which role here, given by hand. `rows`: those shown; on a base with those of the workspace, which are changed there. `given`: every role inside the place. */
export function People({ place, rows, roles, people, given, note, empty, onChanged }: {
  place: GrantPlace; rows: readonly PeopleRow[]; roles: RoleSummary[]; people: PeopleAnswer; given: AccessAnswer['roles']; note: ReactNode; empty: string; onChanged: () => void;
}) {
  const [asking, setAsking] = useState<Asking | null>(null);
  const changeRole = async (row: PeopleRow, role: RoleRef): Promise<void> => {
    const { principal, scope } = row.grant;
    await place.giveRole({ principal, scope, role });
    onChanged();
    say(t('{who} is now {role} on {where}.', { who: row.who, role: roleName(roles, role), where: row.where }));
  };
  const hasPlaces = place.baseId !== null;
  const signedOut = ({ grant: { principal, scope } }: PeopleRow): string => [place.apart(principal, scope), losesText([concernedBy(principal, people)])].filter(Boolean).join(' ');
  return (
    <section className={styles['section']} aria-label={t('People and roles')}>
      <header className={styles['header']}>
        <h2>{t('People')}</h2>
        <Button icon="plus" onClick={() => { setAsking({ kind: 'give' }); }}>{t('Give a role')}</Button>
      </header>
      <p className={styles['note']}>{note}</p>
      {rows.length === 0 && <Empty title={empty}><p>{t('Give a role to a user or a group.')}</p></Empty>}
      {rows.length > 0 && (
        <div className={styles['tableWrap']}>
          <table className={styles['table']}>
            <thead>
              <tr>
                <th scope="col">{t('Who')}</th>{hasPlaces && <th scope="col">{t('Where')}</th>}<th scope="col">{t('Role')}</th>
                <th scope="col"><span className="unseen">{t('Actions')}</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key}>
                  <td>{row.who}</td>
                  {hasPlaces && <td>{row.where}{row.fromWorkspace && <span className={styles['small']}> {t('From the workspace')}</span>}</td>}
                  <td>
                    {row.fromWorkspace ? (
                      <span>{row.roleText}<span className={styles['small']}> {t('Cannot change here')}</span></span>
                    ) : (
                      <Select<RoleRef> label={t('Role of {who} on {where}', { who: row.who, where: row.where })} value={row.grant.role as RoleRef}
                        options={roleOptions(roles)} onChange={(role) => { if (role !== row.grant.role) setAsking({ kind: 'change', row, role }); }} />
                    )}
                  </td>
                  <td>
                    {!row.fromWorkspace && (
                      <Button look="quiet" icon="cross" aria-label={t('Take away the role of {who} on {where}', { who: row.who, where: row.where })}
                        onClick={() => { setAsking({ kind: 'revoke', row }); }}>{t('Take away')}</Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {asking?.kind === 'give' && <GiveRoleDialog place={place} roles={roles} people={people} given={given} onClose={() => { setAsking(null); }} onChanged={onChanged} />}
      {asking?.kind === 'change' && (
        <Sure title={t('Change the role of {who}?', { who: asking.row.who })} button={t('Change role')}
          text={`${t('{who} has {role} on {where} now and gets {next}.', { who: asking.row.who, role: asking.row.roleText, where: asking.row.where, next: roleName(roles, asking.role) })} ${signedOut(asking.row)}`}
          onYes={() => changeRole(asking.row, asking.role)} onClose={() => { setAsking(null); }} />
      )}
      {asking?.kind === 'revoke' && (
        <Sure title={t('Take away the role of {who}?', { who: asking.row.who })} button={t('Take away')}
          text={`${t('{who} loses {role} on {where}.', { who: asking.row.who, role: asking.row.roleText, where: asking.row.where })} ${signedOut(asking.row)}`}
          onYes={() => place.takeRole(asking.row.grant.id).then(() => {
            onChanged();
            say(t('{who} no longer has a role on {where}.', { who: asking.row.who, where: asking.row.where }));
          })} onClose={() => { setAsking(null); }} />
      )}
    </section>
  );
}

function GiveRoleDialog({ place, roles, people, given, onClose, onChanged }: {
  place: GrantPlace; roles: RoleSummary[]; people: PeopleAnswer; given: AccessAnswer['roles']; onClose: () => void; onChanged: () => void;
}) {
  const [principal, setPrincipal] = useState('');
  const [scope, setScope] = useState(place.scopes[0]?.[0] ?? '');
  const [role, setRole] = useState('');
  const body = roleGrantBody({ principal, scope, role }, place.baseId);
  const who = grantPrincipalFromOption(principal);
  const where = scopeOfOption(scope, place.baseId);
  const has = given.find((grant) => grantPrincipalOption(grant.principal) === principal && optionOf(place, grant.scope) === scope);
  const { busy, submit, error } = useSubmit(async () => {
    if (!body) return;
    await place.giveRole(body);
    onChanged();
    say(t('Role given.'));
    onClose();
  });
  return (
    <Dialog title={t('Give a role')} onClose={onClose} onSubmit={submit}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy} disabled={!body}>{t('Give the role')}</Button></>}>
      <div className={styles['field']}>
        <span className={styles['label']} aria-hidden="true">{t('Who')}</span>
        <PrincipalSelect label={t('Who')} value={principal} people={people} roles={roles} onlyPeople placeholder={t('Choose a user or a group')} onChange={setPrincipal} />
      </div>
      <div className={styles['field']}>
        <span className={styles['label']} aria-hidden="true">{t('Where')}</span>
        <Select label={t('Where')} value={scope} options={place.scopes} onChange={setScope} />
      </div>
      <div className={styles['field']}>
        <span className={styles['label']} aria-hidden="true">{t('Role')}</span>
        <Select<string> label={t('Role')} value={role} options={[['', t('Choose a role')], ...roleOptions(roles)]} onChange={setRole} />
      </div>
      {who && has && <p>{t('{who} has {role} there now. The new role replaces it.', { who: principalName(who, people, roles), role: roleName(roles, has.role) })}</p>}
      {who && where && place.apart(who, where) && <p>{place.apart(who, where)}</p>}
      {who && role !== has?.role && <p className={styles['note']}>{losesText([concernedBy(who, people)])}</p>}
      <FormError>{error}</FormError>
    </Dialog>
  );
}
