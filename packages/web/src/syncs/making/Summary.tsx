import { list, t, tCount } from '@sharetable/shared';
import type { BaseDescription } from '@sharetable/shared';
import { Loading } from '../../parts/Loading.tsx';
import { useLoad } from '../../parts/useLoad.ts';
import { peopleOf } from '../../state/people.ts';
import { waysText } from '../words.ts';
import type { Wanted } from './along.ts';
import { wishFrom } from './draft.ts';
import styles from './Making.module.css';

const MOST_NAMES = 12;
/** "Ada, Ben", or the first dozen and how many more. */
function namesText(people: readonly { name: string }[]): string {
  const names = people.slice(0, MOST_NAMES).map(({ name }) => name);
  const others = people.length - MOST_NAMES;
  return others > 0 ? list([...names, tCount(others, '{count} more', '{count} more')]) : names.join(', ');
}
interface NewTable extends Wanted { /** In the copy. */ name: string }
/** Before anything is made: what happens, and above all who will see it. The tables that come along follow the one that brings them. */
export function Summary({ into, tables }: { into: BaseDescription; tables: readonly NewTable[] }) {
  const sourceBase = tables[0]!.source.base;
  const people = useLoad(`people-${into.id}-${sourceBase.id}`, () => Promise.all([peopleOf(into.id), peopleOf(sourceBase.id)]));
  const [here, there] = people.data ?? [[], []];
  const strangers = here.filter(({ id }) => !there.some((one) => one.id === id));
  const isBothWays = tables.some(({ draft }) => draft.isBothWays);
  return (
    <div className={styles['tables']}>
      <dl className={styles['summary']}>
        <dt>{t('What is made')}</dt>
        <dd>{tables.map(({ source, name }) => <p key={source.table.id}>
          {t('The table "{name}" in "{base}", as a copy of "{source}" in "{sourceBase}".', { name, base: into.name, source: source.table.name, sourceBase: sourceBase.name })}
        </p>)}</dd>
        <dt>{t('Who can see it')}</dt>
        <dd>
          <p>{t('Everybody who can open "{base}" sees these fields there, now and later, as far as the access rules of "{base}" allow. The rules of the source don\'t hold in the copy.', { base: into.name })}</p>
          {people.state === 'loading' && <Loading what={t('Looking who that is')} />}
          {people.state === 'failed' && <p>{t('Who that is could not be found out. Look at the page Access of this base before you go on.')}</p>}
          {people.state === 'ready' && <p><strong>{t('At the moment:')}</strong> {namesText(here)}</p>}
          {people.state === 'ready' && <p className={strangers.length > 0 ? styles['notice'] : undefined}>{strangers.length > 0 ? <><strong>{t('They can\'t open the source, but will see this part of it:')}</strong> {namesText(strangers)}</>
            : t('All of them can open the base of the source already.')}</p>}
        </dd>
        {tables.length === 1 && <Contents table={tables[0]!} />}
        {isBothWays && <><dt>{t('Who can change the source')}</dt><dd>{t('Everybody who can edit these tables in "{base}" changes the source with it, in the fields that go back.', { base: into.name })}</dd></>}
        <dt>{t('Whose rights it uses')}</dt>
        <dd>{t('Yours. If you lose one of them, the sync pauses and nothing is deleted. Somebody else with the same rights can then take it over.')}</dd>
      </dl>
      {tables.length > 1 && tables.map((table) => (
        <section key={table.source.table.id} aria-label={table.name}>
          <h4>{t('What they see of "{table}"', { table: table.name })}</h4>
          <dl className={styles['summary']}><Contents table={table} /></dl>
        </section>
      ))}
    </div>
  );
}
function Contents({ table: { source, fields, draft } }: { table: NewTable }) {
  const wish = wishFrom(draft, fields);
  const chosen = fields.filter(({ id }) => draft.chosen.has(id));
  const back = fields.filter(({ id }) => wish.fields.some(({ fieldId, goesBack }) => fieldId === id && goesBack));
  const limited = chosen.filter(({ isLimited }) => isLimited);
  return (
    <>
      <dt>{t('Fields')}</dt>
      <dd>
        <p>{chosen.map(({ name }) => name).join(', ')}</p>
        {limited.length > 0 && <p className={styles['notice']}>{t('Rules in the source hide something of these from some people. In the copy everybody sees it: {fields}', { fields: limited.map(({ name }) => name).join(', ') })}</p>}
      </dd>
      <dt>{t('Records')}</dt>
      <dd>
        <p>{wish.conditions ? t('Only those that match your conditions.') : t('All records, also those that are added later.')}</p>
        {source.offer.isLimited && <p className={styles['notice']}>{t('Some people have limited access to "{table}" in the source. That doesn\'t hold in the copy.', { table: source.table.name })}</p>}
      </dd>
      <dt>{t('Which way')}</dt>
      <dd>
        <p>{waysText(wish)}</p>
        {back.length > 0 && <p><strong>{t('These go back:')}</strong> {back.map(({ name }) => name).join(', ')}</p>}
      </dd>
    </>
  );
}
