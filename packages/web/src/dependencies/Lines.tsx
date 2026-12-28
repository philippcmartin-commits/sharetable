import { useId, useState } from 'react';
import { locale, t } from '@sharetable/shared';
import type { DependencySide, Id } from '@sharetable/shared';
import { names } from '../look/names.ts';
import { Icon } from '../parts/Icon.tsx';
import { Failed, Loading } from '../parts/Loading.tsx';
import { Go } from '../shell/Go.tsx';
import { pathOf } from '../state/place.ts';
import type { Place } from '../state/place.ts';
import { lineOf } from './lines.ts';
import type { Line, Way } from './lines.ts';
import { useDependencies } from './useDependencies.ts';
import { GROUP_NAMES } from './words.ts';
import styles from './Dependencies.module.css';

interface Around {
  baseId: Id<'base'>; way: Way;
  /** From the field that was asked about down to here. Whatever stands in it already ends a circle. */ path: readonly Id<'field'>[];
  /** Over a dialog in which something may be written. */ inNewTab: boolean;
}
export function Groups({ side, ...around }: Around & { side: DependencySide }) {
  return side.groups.map(({ kind, count, items, hasMore }) => (
    <section key={kind} className={styles['group']} aria-label={GROUP_NAMES[kind]}>
      <h4>{GROUP_NAMES[kind]} <span>{count.toLocaleString(locale())}</span></h4>
      <ul>{items.map((item) => lineOf(item, around.way, around.baseId)).map((line) => <OneLine key={line.key} line={line} {...around} />)}</ul>
      {hasMore && <p className={styles['soft']}>{t('Only the first {count} are listed.', { count: items.length })}</p>}
    </section>
  ));
}
function OneLine({ line, ...around }: Around & { line: Line }) {
  const id = useId();
  const [isOpen, setOpen] = useState(false);
  const { icon, name, where, notes, does, spots, to, next } = line;
  const further = around.way === 'usedBy' ? t('What uses {name}', { name }) : t('What {name} uses', { name });
  // A key, no text.
  const isCircle = line.key.startsWith('field ') ? around.path.some((one) => line.key === `field ${one}`) : next !== null && around.path.includes(next.fieldId);
  return (
    <li>
      <div className={styles['line']}>
        {next && !isCircle ? (
          <button type="button" className={names(styles['more'], isOpen && styles['open'])} aria-expanded={isOpen} aria-controls={isOpen ? id : undefined} aria-label={further} title={further}
            onClick={() => { setOpen(!isOpen); }}><Icon name="right" size={14} /></button>
        ) : <span className={styles['more']} />}
        <Icon name={icon} size={14} />
        <div className={styles['text']}>
          <p>{to ? <Lead to={to} inNewTab={around.inNewTab}>{name}</Lead> : <strong>{name}</strong>}{where !== null && <span className={styles['where']}>{where}</span>}
            {notes.map((note) => <span key={note} className={styles['note']}>{note}</span>)}</p>
          {does.length > 0 && <ul className={styles['does']}>{does.map((one) => <li key={one}>{one}</li>)}</ul>}
          {spots.length > 0 && <ul className={styles['spots']}>{spots.map((spot) => (
            <li key={spot.key}><b>{spot.name}</b> <span>{spot.does}</span>{spot.note && <span className={styles['note']}>{spot.note}</span>}</li>
          ))}</ul>}
          {isCircle && <p className={styles['soft']}>{t('This field stands further up already. The circle ends here.')}</p>}
        </div>
      </div>
      {next && isOpen && !isCircle && <div id={id} className={styles['further']}><Further {...around} baseId={next.baseId} path={[...around.path, next.fieldId]} fieldId={next.fieldId} /></div>}
    </li>
  );
}
/** One step on, in the same direction. */
function Further({ fieldId, ...around }: Around & { fieldId: Id<'field'> }) {
  const loaded = useDependencies(around.baseId, fieldId);
  if (loaded.state === 'failed') return <Failed error={loaded.error} onRetry={loaded.reload} />;
  if (!loaded.data) return <Loading />;
  const side = loaded.data[around.way];
  return (
    <>
      <Groups side={side} {...around} />
      {side.count === 0 && !side.hidden && <p className={styles['soft']}>{t('Nothing more that you can see.')}</p>}
      {side.hidden && <p className={styles['hidden']}>{t('There is something here that you can’t see, or that is gone.')}</p>}
    </>
  );
}
function Lead({ to, inNewTab, children }: { to: Place; inNewTab: boolean; children: string }) {
  if (!inNewTab) return <Go to={to}>{children}</Go>;
  return <a href={pathOf(to)} target="_blank" rel="noopener" title={t('Opens in a new tab')}>{children}</a>;
}
