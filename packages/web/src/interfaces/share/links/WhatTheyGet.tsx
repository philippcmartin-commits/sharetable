import { list, t } from '@toastable/shared';
import type { SharedTable, ViewLinkPreview } from '@toastable/shared';
import { changesText, fieldText, pagesText } from './linkWords.ts';
import styles from './Links.module.css';

/** In words what everybody with the link can read and change, as the server worked it out. */
export function WhatTheyGet({ tables, extensions = [] }: { tables: readonly SharedTable[]; extensions?: ViewLinkPreview['extensions'] }) {
  const changed = tables.flatMap((table) => { const what = changesText(table.changes); return what.length === 0 ? [] : [{ name: table.name, what }]; });
  return (
    <>
      <section className={styles['read']}>
        <h3>{t('Everybody with the link can read')}</h3>
        {tables.length === 0 && extensions.length === 0 && <p>{t('Only the texts of these pages. They show no records.')}</p>}
        {tables.map((table, index) => (
          <div key={index}>
            <h4>{table.name}</h4>
            {table.pages.length > 0 && <p className={styles['soft']}>{pagesText(table)}</p>}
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
      {changed.length > 0 && (
        <section className={styles['read']}>
          <h3>{t('Everybody with the link can change')}</h3>
          {changed.map(({ name, what }, index) => <div key={index}><h4>{name}</h4>{what.map((one) => <p key={one}>{one}</p>)}</div>)}
          <p className={styles['notice']}>{t('Nobody has to say who they are, and the link can be passed on. The history says with which link something was changed. Automations start as after any other change.')}</p>
          <p className={styles['soft']}>{t('Where an option can be chosen, all options of the field can be read. In fields with links people find records by name, from two letters on, as far as the page offers them.')}</p>
        </section>
      )}
    </>
  );
}
