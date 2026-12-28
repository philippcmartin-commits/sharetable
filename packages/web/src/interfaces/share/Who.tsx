import type { ReactNode } from 'react';
import { list, t, tCount } from '@sharetable/shared';
import type { Id, InterfaceSummary, PeopleAnswer, RoleGrantEntry, RoleSummary, SharedPerson, SharingAnswer } from '@sharetable/shared';
import { concernedBy, principalName, roleName, roleOptions } from '../../access/principals.ts';
import type { RoleRef } from '../../access/principals.ts';
import { losesText, signOutText } from '../../admin/signOutText.ts';
import { call } from '../../api/call.ts';
import { Button, IconButton } from '../../parts/Button.tsx';
import { Select } from '../../parts/Select.tsx';
import { Sure } from '../../parts/Sure.tsx';
import { ByLink, Covers } from './Covers.tsx';
import styles from './Share.module.css';

interface Props { inside: InterfaceSummary; sharing: SharingAnswer; people: PeopleAnswer; roles: RoleSummary[]; onChanged: () => void; onBeside: (window: ReactNode) => void }

/** Who has the interface now: what was given here can be changed here, and for everybody else it says where it comes from. */
export function Who({ inside, sharing, people, roles, onChanged, onBeside }: Props) {
  const ask = (question: { title: string; button: string; text: string; onYes: () => Promise<unknown> }): void => {
    onBeside(<Sure {...question} onYes={async () => { await question.onYes(); onChanged(); }} onClose={() => { onBeside(null); }} />);
  };
  const nameOf = ({ principal }: RoleGrantEntry): string => principalName(principal, people, roles);
  const signedOut = ({ principal }: RoleGrantEntry): string => losesText([concernedBy(principal, people)]);
  const change = (grant: RoleGrantEntry, next: RoleRef): void => { ask({
    title: t('Change the role of {who}?', { who: nameOf(grant) }), button: t('Change role'),
    text: `${t('{who} has {role} here now and gets {next}.', { who: nameOf(grant), role: roleName(roles, grant.role), next: roleName(roles, next) })} ${signedOut(grant)}`,
    onYes: () => call('grantInBase', { params: { baseId: inside.baseId }, body: { principal: grant.principal, scope: grant.scope, role: next } }),
  }); };
  const takeAway = (grant: RoleGrantEntry): void => { ask({
    title: t('Take away the role of {who}?', { who: nameOf(grant) }), button: t('Take away'),
    text: `${t('{who} loses {role} on this interface.', { who: nameOf(grant), role: roleName(roles, grant.role) })} ${signedOut(grant)}`,
    onYes: () => call('revokeInBase', { params: { baseId: inside.baseId, grantId: grant.id } }),
  }); };
  const leave = (groupId: Id<'group'>, group: string, { id, name }: SharedPerson): void => { ask({
    title: t('Take {who} out of {group}?', { who: name, group }), button: t('Take out'),
    text: `${t('{who} loses everything that they have through this group, also elsewhere.', { who: name })} ${signOutText([{ id, name }])}`,
    onYes: () => call('updateGroup', { params: { groupId }, body: { remove: [id] } }),
  }); };
  const here = sharing.grants.toSorted((a, b) => nameOf(a).localeCompare(nameOf(b)));
  const above = sharing.people.filter(({ grants }) => grants.every(({ level }) => level !== 'interface'));
  return (
    <section className={styles['part']}>
      <h3>{t('Who can open it')}</h3>
      {here.length === 0 && <p>{t('Nobody has a role only here yet.')}</p>}
      <ul className={styles['people']}>
        {here.map((grant) => {
          const group = sharing.groups.find(({ id }) => id === grant.principal.id);
          const members = group ? sharing.people.filter(({ grants }) => grants.some(({ groupId }) => groupId === group.id)) : [];
          return (
            <li key={grant.id}>
              <div className={styles['row']}>
                <span>{nameOf(grant)}{group && <small>{tCount(group.members, '{count} person', '{count} people')}</small>}</span>
                <Select<RoleRef> label={t('Role of {who}', { who: nameOf(grant) })} value={grant.role as RoleRef} options={roleOptions(roles)} onChange={(next) => { if (next !== grant.role) change(grant, next); }} />
                <IconButton icon="cross" label={t('Take away the role of {who}', { who: nameOf(grant) })} onClick={() => { takeAway(grant); }} />
              </div>
              {group && (members.length > 0 || group.tables) && (
                <details>
                  <summary>{t('Who is in it, and what they see')}</summary>
                  <ul className={styles['members']}>
                    {members.map((person) => <li key={person.id}>{person.name}{sharing.inviting && <Button look="quiet" aria-label={t('Take {who} out of {group}', { who: person.name, group: group.name })}
                      onClick={() => { leave(group.id, group.name, person); }}>{t('Take out')}</Button>}</li>)}
                  </ul>
                  {group.tables && <Covers tables={group.tables} />}
                  {group.tables && <ByLink tables={group.tables.filter(({ sees }) => sees !== 'all')} byLink={sharing.byLink} />}
                </details>
              )}
            </li>
          );
        })}
      </ul>
      {above.length > 0 && <><h4>{t('Not only here')}</h4><ul className={styles['members']}>{above.map((person) => <li key={person.id}>{person.name}: {fromText(person, people, roles)}</li>)}</ul></>}
    </section>
  );
}
function fromText({ roles: has, grants }: SharedPerson, { groups }: PeopleAnswer, roles: readonly RoleSummary[]): string {
  const role = list(has.map((id) => roleName(roles, id)));
  const from = grants.some(({ level }) => level === 'base') ? t('{role}, from the base', { role }) : t('{role}, from the workspace', { role });
  const names = [...new Set(grants.flatMap(({ groupId }) => groups.find(({ id }) => id === groupId)?.name ?? []))];
  return names.length > 0 ? t('{from}, through {groups}', { from, groups: list(names) }) : from;
}
