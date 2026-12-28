import { useDeferredValue, useMemo, useState } from 'react';
import { t, tCount } from '@sharetable/shared';
import type { LeftOut } from '@sharetable/shared';
import { names } from '../../look/names.ts';
import { TextField } from '../../parts/TextField.tsx';
import { Original } from './Original.tsx';
import { Portion } from './Portion.tsx';
import { findLeft, groupLeft, kindText } from './reportTexts.ts';
import type { LeftGroup } from './reportTexts.ts';
import styles from './Arrival.module.css';

/** From here on searching helps, and not everything is open at the beginning. */
const MANY = 20;
const TITLES: Record<'before' | 'after', readonly (readonly [LeftOut['how'], string])[]> = {
  before: [['missing', t('Won’t come along')], ['changed', t('Will come along in another form')]], after: [['missing', t('Didn’t come along')], ['changed', t('Came along in another form')]],
};

/** What is missing or changed, by kind and reason. `when`: after it came here, or before anything was started. `level`: of the headings. */
export function LeftOutList({ left, when = 'after', level = 2 }: { left: readonly LeftOut[]; when?: 'before' | 'after'; level?: 2 | 3 }) {
  const [typed, setTyped] = useState('');
  const text = useDeferredValue(typed);
  const found = useMemo(() => findLeft(left, text), [left, text]);
  const isOpen = found.length <= MANY;
  return (
    <>
      {left.length > MANY && (
        <div className={styles['search']}>
          <TextField label={when === 'after' ? t('Find in this report') : t('Find in this list')} hint={t('Part of a name or of a reason.')} type="search" value={typed} onChange={setTyped} autoComplete="off" />
        </div>
      )}
      {left.length > 0 && found.length === 0 && <p role="status">{t('Nothing here has these words.')}</p>}
      {TITLES[when].map(([how, title]) => <Side key={how} title={title} left={found} how={how} isOpen={isOpen} level={level} />)}
    </>
  );
}
function Side({ title, left, how, isOpen, level }: { title: string; left: readonly LeftOut[]; how: LeftOut['how']; isOpen: boolean; level: 2 | 3 }) {
  const Title = `h${level}` as const;
  const groups = useMemo(() => groupLeft(left, how), [left, how]);
  if (groups.length === 0) return null;
  return (
    <section className={styles['part']} aria-label={title}>
      <Title className={styles['title']}>{title}</Title>
      {groups.map((group) => <Kind key={`${group.what} ${isOpen}`} group={group} begins={isOpen} level={level} />)}
    </section>
  );
}
/** What is closed isn't drawn, because it can be thousands. */
function Kind({ group, begins, level }: { group: LeftGroup; begins: boolean; level: 2 | 3 }) {
  const Reason = level === 2 ? 'h3' : 'h4';
  const [isOpen, setOpen] = useState(begins);
  return (
    <details className={styles['kind']} open={isOpen} onToggle={(event) => { setOpen(event.currentTarget.open); }}>
      <summary>{kindText(group.what, group.count)}</summary>
      {isOpen && (
        <Portion items={group.reasons} className={styles['reasons']}>
          {(reason) => (
            <>
              <Reason className={names(styles['foreign'], styles['why'])}>{reason.why}</Reason>
              <Portion items={reason.entries} className={styles['entries']}>{(entry) => <Entry entry={entry} />}</Portion>
            </>
          )}
        </Portion>
      )}
    </details>
  );
}
const Entry = ({ entry: { where, count, original } }: { entry: LeftOut }) => (
  <>
    <p><span className={styles['foreign']}>{where || t('Without a name')}</span>{count > 1 && <span className={styles['soft']}> · {tCount(count, '{count} time', '{count} times')}</span>}</p>
    {original !== undefined && original !== '' && <Original text={original} where={where || t('something without a name')} />}
  </>
);
