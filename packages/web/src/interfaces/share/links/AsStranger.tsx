import { useState } from 'react';
import { list, t } from '@sharetable/shared';
import type { ViewLinkPreview } from '@sharetable/shared';
import { LinkView } from '../../link/LinkView.tsx';
import { NOWHERE } from '../../link/place.ts';
import type { PlaceByLink } from '../../link/place.ts';
import { fieldText, pagesText } from './linkWords.ts';
import styles from './Links.module.css';

/** The pages through a link for half an hour, and in words what can be read there. */
export function AsStranger({ shown: { secret, tables, extensions } }: { shown: ViewLinkPreview }) {
  const [at, setAt] = useState<PlaceByLink>({ pageId: null, spot: NOWHERE });
  return (
    <>
      <section className={styles['stage']} aria-label={t('The pages as strangers see them')}><LinkView secret={secret} at={at} go={setAt} /></section>
      <section className={styles['read']}>
        <h3>{t('Everybody with the link can read')}</h3>
        {tables.length === 0 && extensions.length === 0 && <p>{t('Only the texts of these pages. They show no records.')}</p>}
        {tables.map((table, index) => (
          <div key={index}>
            <h4>{table.name}</h4>
            <p className={styles['soft']}>{pagesText(table)}</p>
            <p>{table.fields.length === 0 ? t('Only how many records there are.') : list(table.fields.map(fieldText))}</p>
            {table.names.length > 0 && <p>{t('Names or values of records from {tables}, because fields here lead to them.', { tables: list(table.names) })}</p>}
            {table.workedOutFrom.length > 0 && <p>{t('Something here is worked out from {tables}, such as a sum. All records count there, also those that a rule hides.', { tables: list(table.workedOutFrom) })}</p>}
            {table.used.length > 0 && <p>{t('The pages sort or filter by {fields} without showing it. Which records are there, and in which order, says something about it.', { fields: list(table.used) })}</p>}
            {table.hasOtherRules && <p className={styles['notice']}>{t('There are access rules for certain people, groups or roles. A stranger is none of them, so these rules hide nothing here. Only rules for everyone count.')}</p>}
          </div>
        ))}
        {extensions.map(({ page, name }) => <p key={page}>{t('The code of the extension “{name}” on “{page}”.', { name, page })}</p>)}
        <p className={styles['soft']}>{t('Also what is written into these fields later, and files in them.')}</p>
      </section>
    </>
  );
}
