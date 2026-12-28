import { useState } from 'react';
import { t, tCount } from '@sharetable/shared';
import type { OverviewAnswer, OverviewBase } from '@sharetable/shared';
import { Button } from '../parts/Button.tsx';
import { busiest, changesText } from './figures.ts';
import styles from './Overview.module.css';

const FIRST = 8;
function someOf(places: readonly string[]): string {
  const names = places.slice(0, 3).join(', '); // no text
  return places.length > 3 ? tCount(places.length - 3, '{names} and {count} more', '{names} and {count} more', { names }) : names;
}

/** Who changed something in the last week, in all bases on the page together. */
export function People({ bases, days }: { bases: readonly OverviewBase[]; days: OverviewAnswer['days'] }) {
  const [hasAll, setHasAll] = useState(false);
  const people = busiest(bases);
  const isKnown = bases.every(({ activity }) => activity !== null);
  return (
    <section className={styles['group']} aria-label={t('Who changed something')}>
      <h2>{tCount(Math.min(7, days.changes), 'Who changed something in the last {count} day', 'Who changed something in the last {count} days')}</h2>
      {people.length > 0 && <ul className={styles['people']}>
        {people.slice(0, hasAll ? undefined : FIRST).map(({ key, name, changes, bases: places }) => (
          <li key={key}><span>{name}</span><span>{changesText(changes)}</span><small>{someOf(places)}</small></li>
        ))}
      </ul>}
      {people.length > FIRST && <div><Button look="quiet" aria-expanded={hasAll} onClick={() => { setHasAll(!hasAll); }}>{hasAll ? t('Show fewer') : t('Show all {count}', { count: people.length })}</Button></div>}
      {people.length === 0 && <p className={styles['small']}>{isKnown ? t('Nobody did.') : t('Still being counted.')}</p>}
    </section>
  );
}
