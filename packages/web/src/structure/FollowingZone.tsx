import { followsBase, t, tCount } from '@toastable/shared';
import type { BaseDescription } from '@toastable/shared';
import { placeOf } from '../fields/moments.ts';
import { exampleText } from '../fields/zones.ts';
import styles from './Structure.module.css';

const MOST = 20;
/** What another time zone of the base changes, before it is saved. */
export function FollowingZone({ base, timeZone }: { base: BaseDescription; timeZone: string }) {
  if (timeZone === base.timeZone) return null;
  const names = base.tables.flatMap((table) => table.fields.filter(followsBase).map((field) => ({ id: field.id, text: t('{table}: {field}', { table: table.name, field: field.name }) })));
  return (
    <section className={styles['following']} aria-label={t('What changes')}>
      <p>{exampleText(base.timeZone, timeZone) || t('Clocks in {one} and {other} show the same, so no time changes.', { one: placeOf(base.timeZone), other: placeOf(timeZone) })}</p>
      {names.length === 0 ? <p>{t('No field that you see follows the time zone of the base.')}</p> : <>
        <p>{t('These fields follow the base. Their moments stay the same, but the times that they show move with it, and so may their days:')}</p>
        <ul>{names.slice(0, MOST).map(({ id, text }) => <li key={id}>{text}</li>)}{names.length > MOST && <li>{tCount(names.length - MOST, '{count} more|fields', '{count} more|fields')}</li>}</ul>
        <p>{t('To keep a time as it is, first choose its time zone in the settings of the field.')}</p>
      </>}
    </section>
  );
}
