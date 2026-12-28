import { useState } from 'react';
import { SEPARATE_PERMISSIONS, t } from '@sharetable/shared';
import type { PeopleAnswer, RoleSummary } from '@sharetable/shared';
import { losesText } from '../admin/signOutText.ts';
import { Sure } from '../parts/Sure.tsx';
import { PERMISSION_TEXTS } from '../admin/permissionTexts.ts';
import { FormError } from '../parts/FormError.tsx';
import { Button } from '../parts/Button.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { Empty } from '../parts/Loading.tsx';
import { Select } from '../parts/Select.tsx';
import { say } from '../parts/Toasts.tsx';
import { useSubmit } from '../parts/useSubmit.ts';
import type { SeparateRow } from './accessRows.ts';
import { ONLY_IN_WORKSPACE, separateGrantBody } from './bodies.ts';
import type { GrantPlace } from './grantPlace.ts';
import { concernedBy, grantPrincipalFromOption } from './principals.ts';
import { PrincipalSelect } from './PrincipalSelect.tsx';
import styles from './Separate.module.css';

type Asking = { kind: 'give' } | { kind: 'revoke'; row: SeparateRow };

/** Export, API tokens, automations, scripts, extensions, publishing forms and sharing interfaces. `mayInWorkspace`: also what only counts in a whole workspace. */
export function Separate({ place, rows, roles, people, mayInWorkspace, notes, empty, onChanged }: {
  place: GrantPlace; rows: readonly SeparateRow[]; roles: RoleSummary[]; people: PeopleAnswer; mayInWorkspace: boolean; notes: readonly string[]; empty: string; onChanged: () => void;
}) {
  const hasPlaces = place.baseId !== null;
  const [asking, setAsking] = useState<Asking | null>(null);
  return (
    <section className={styles['section']} aria-label={t('Separate rights')}>
      <header className={styles['header']}>
        <h2>{t('Separate rights')}</h2>
        <Button icon="plus" onClick={() => { setAsking({ kind: 'give' }); }}>{t('Give a right')}</Button>
      </header>
      {notes.map((note) => <p key={note} className={styles['note']}>{note}</p>)}
      {rows.length === 0 && <Empty title={empty}><p>{t('Give someone the right to export, to use API tokens, to build automations, scripts or extensions, to send emails or to publish forms.')}</p></Empty>}
      {rows.length > 0 && (
        <div className={styles['tableWrap']}>
          <table className={styles['table']}>
            <thead>
              <tr>
                <th scope="col">{t('Who')}</th><th scope="col">{t('Right')}</th>{hasPlaces && <th scope="col">{t('Where')}</th>}
                <th scope="col"><span className="unseen">{t('Actions')}</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key}>
                  <td>{row.who}</td>
                  <td>{row.permissionLabel}</td>
                  {hasPlaces && <td>{row.where}</td>}
                  <td>
                    {row.fromWorkspace && row.grant.permission !== ONLY_IN_WORKSPACE ? <span className={styles['note']}>{t('From the workspace. Change it there.')}</span>
                      : <Button look="quiet" icon="cross" aria-label={t('Take away {right} from {who} on {where}', { right: row.permissionLabel, who: row.who, where: row.where })}
                      onClick={() => { setAsking({ kind: 'revoke', row }); }}>{t('Take away')}</Button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {asking?.kind === 'give' && <GiveRightDialog place={place} mayInWorkspace={mayInWorkspace} roles={roles} people={people} onClose={() => { setAsking(null); }} onChanged={onChanged} />}
      {asking?.kind === 'revoke' && (
        <Sure title={t('Take away {right} from {who}?', { right: asking.row.permissionLabel, who: asking.row.who })} button={t('Take away')}
          text={`${t('{who} loses {right} on {where}.', { who: asking.row.who, right: asking.row.permissionLabel, where: asking.row.where })} ${losesText([concernedBy(asking.row.grant.principal, people)])}`}
          onYes={() => place.takeRight(asking.row.grant.scope, asking.row.grant.id).then(() => {
            onChanged();
            say(t('{who} loses {right} on {where}.', { who: asking.row.who, right: asking.row.permissionLabel, where: asking.row.where }));
          })} onClose={() => { setAsking(null); }} />
      )}
    </section>
  );
}

function GiveRightDialog({ place, mayInWorkspace, roles, people, onClose, onChanged }: {
  place: GrantPlace; mayInWorkspace: boolean; roles: RoleSummary[]; people: PeopleAnswer; onClose: () => void; onChanged: () => void;
}) {
  const [principal, setPrincipal] = useState('');
  const [scope, setScope] = useState(place.scopes[0]?.[0] ?? '');
  const [permission, setPermission] = useState('');
  const chosen = SEPARATE_PERMISSIONS.find((one) => one === permission);
  const who = grantPrincipalFromOption(principal);
  const body = separateGrantBody({ principal, scope, permission }, { id: place.baseId, workspaceId: place.workspaceId });
  const isForWorkspace = permission === ONLY_IN_WORKSPACE;
  const { busy, submit, error } = useSubmit(async () => {
    if (!body) return;
    await place.giveRight(body);
    onChanged();
    say(t('Right given.'));
    onClose();
  });
  const permissionOptions: readonly (readonly [string, string])[] = [
    ['', t('Choose a right')], ...SEPARATE_PERMISSIONS.filter((one) => mayInWorkspace || one !== ONLY_IN_WORKSPACE).map((one) => [one, PERMISSION_TEXTS[one].label] as const),
  ];
  return (
    <Dialog title={t('Give a separate right')} onClose={onClose} onSubmit={submit}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy} disabled={!body}>{t('Give the right')}</Button></>}>
      <div className={styles['field']}>
        <span className={styles['label']} aria-hidden="true">{t('Who')}</span>
        <PrincipalSelect label={t('Who')} value={principal} people={people} roles={roles} onlyPeople placeholder={t('Choose a user or a group')} onChange={setPrincipal} />
      </div>
      <div className={styles['field']}>
        <span className={styles['label']} aria-hidden="true">{t('Where')}</span>
        {isForWorkspace ? <p>{t('The whole workspace')}</p> : <Select label={t('Where')} value={scope} options={place.scopes} onChange={setScope} />}
      </div>
      <div className={styles['field']}>
        <span className={styles['label']} aria-hidden="true">{t('Right')}</span>
        <Select<string> label={t('Right')} value={permission} options={permissionOptions} onChange={setPermission} />
        <p className={styles['note']} aria-live="polite">{chosen ? PERMISSION_TEXTS[chosen].text : ''}</p>
      </div>
      <FormError>{error}</FormError>
    </Dialog>
  );
}
