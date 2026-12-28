import { t, tCount } from '@sharetable/shared';
import type { BaseDescription, PublishClient, PublishPlan } from '@sharetable/shared';
import { Check } from '../../../structure/settings/Setting.tsx';
import { TableLimit } from '../../share/TableLimit.tsx';
import shared from '../../share/Share.module.css';
import { keyOf, limitFor } from './decided.ts';
import type { Chosen } from './decided.ts';
import styles from './Publish.module.css';

const nameOf = ({ kind, name, members }: PublishClient): string => (kind === 'invite' ? t('Somebody with an open invite')
  : kind === 'group' ? tCount(members, '{name}, {count} person', '{name}, {count} people', { name: name ?? '' }) : name ?? '');

/** People who have only this interface, and what they would see of the tables of this page. With the limits, if whoever publishes may set them. */
export function Outside({ plan, base, chosen, onChosen, isMeant, onMeant }: {
  plan: PublishPlan; base: BaseDescription; chosen: Chosen; onChosen: (chosen: Chosen) => void; isMeant: boolean; onMeant: (isMeant: boolean) => void;
}) {
  if (!plan.clients) {
    return plan.open.length > 0 && (
      <section className={styles['part']}>
        <h3>{t('What people from outside see')}</h3>
        <p className={shared['warn']}>{t('People who have only this interface would see all records of these tables, because no rule limits them:')}</p>
        <ul>{plan.open.map(({ tableId, name }) => <li key={tableId}>{name ?? t('A table that you can’t see yourself')}</li>)}</ul>
        <p className={styles['note']}>{t('Somebody who manages access to this base can limit them.')}</p>
        <Check checked={isMeant} onChange={onMeant}>{t('They may see all of it')}</Check>
      </section>
    );
  }
  const clients = plan.clients.filter(({ tables }) => tables.length > 0);
  return clients.length > 0 && (
    <section className={styles['part']}>
      <h3>{t('What people from outside see')}</h3>
      <p className={styles['note']}>{t('They have this interface and nothing else in the base. Without a rule they see all records of a table, also those of other clients.')}</p>
      {plan.clients.map((client, index) => client.tables.length > 0 && (
        <section key={`${client.kind} ${client.id ?? index}`} className={shared['client']} aria-label={nameOf(client)}>
          <h4>{nameOf(client)}</h4>
          <ul className={shared['limits']}>
            {client.tables.map((table) => (
              <TableLimit key={table.tableId} table={table} base={base} isCurrent={false} limit={table.sees === 'all' ? limitFor(client, index, table.tableId, chosen) : { sees: '', filter: null }}
                {...(client.kind === 'invite' ? { why: t('There can’t be a rule for somebody without an account. To limit them, take the invite back and invite them again with “They see only what is theirs”.') } : {})}
                onChange={(limit) => { onChosen({ ...chosen, [keyOf(client, index, table.tableId)]: limit }); }} />
            ))}
          </ul>
        </section>
      ))}
    </section>
  );
}
