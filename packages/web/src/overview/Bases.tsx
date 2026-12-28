import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { Id, OverviewAnswer } from '@sharetable/shared';
import { sizeText } from '../files/fileKinds.ts';
import { IconButton } from '../parts/Button.tsx';
import { Icon } from '../parts/Icon.tsx';
import { Select } from '../parts/Select.tsx';
import { When } from '../parts/When.tsx';
import { Go } from '../shell/Go.tsx';
import { basePlace } from '../state/place.ts';
import { DayBars } from './DayBars.tsx';
import { Inside } from './Inside.tsx';
import { SORTS, UNKNOWN, actorName, numberText, sorted, sortedBy, startsDown } from './figures.ts';
import type { BaseIn, SortKey, Sorting } from './figures.ts';
import styles from './Bases.module.css';

/** All bases in one table. Each can be opened to see its tables. On a narrow screen every row is a block, and a list above them sorts. */
export function Bases({ bases, hasWorkspaces, days }: { bases: readonly BaseIn[]; /** Say in which workspace each one is. */ hasWorkspaces: boolean; days: OverviewAnswer['days'] }) {
  const [sorting, setSorting] = useState<Sorting>({ by: 'records', isDown: true });
  const [open, setOpen] = useState<ReadonlySet<Id<'base'>>>(new Set());
  const turn = (id: Id<'base'>): void => { setOpen(open.has(id) ? new Set([...open].filter((one) => one !== id)) : new Set([...open, id])); };
  // Roles are written out, because browsers forget what a table is once its rows are drawn as blocks.
  return (
    <section className={styles['bases']} aria-label={t('Bases')}>
      <header>
        <h2>{t('Bases')}</h2>
        <div className={styles['narrow']}><span aria-hidden="true">{t('Sort by')}</span><Select label={t('Sort by')} value={sorting.by} options={SORTS} onChange={(by) => { setSorting({ by, isDown: startsDown(by) }); }} /></div>
      </header>
      <table role="table" className={styles['table']}>
        <thead role="rowgroup"><tr role="row">
          <Head by="name" sorting={sorting} onSort={setSorting} /><Head by="records" sorting={sorting} onSort={setSorting} /><Head by="data" sorting={sorting} onSort={setSorting} />
          <Head by="files" sorting={sorting} onSort={setSorting} /><th role="columnheader" scope="col">{t('Changes')}</th><Head by="change" sorting={sorting} onSort={setSorting} />
        </tr></thead>
        {sorted(bases, sorting).map(({ base, workspace }) => {
          const isOpen = open.has(base.id);
          const { content, activity, lastChange } = base;
          return (
            <tbody role="rowgroup" key={base.id} data-open={isOpen || undefined}>
              <tr role="row">
                <th role="rowheader" scope="row">
                  <span className={styles['name']}>
                    <IconButton icon={isOpen ? 'up' : 'down'} label={t('Details of {name}', { name: base.name })} aria-expanded={isOpen} aria-controls={isOpen ? `inside-${base.id}` : undefined} onClick={() => { turn(base.id); }} />
                    <span><Go to={basePlace(base.id)}>{base.name}</Go>{hasWorkspaces && <small>{workspace.name}</small>}</span>
                  </span>
                </th>
                <td role="cell" data-name={t('Records')}>{content ? numberText(content.records) : UNKNOWN}</td>
                <td role="cell" data-name={t('Data')}>{content ? sizeText(content.dataBytes) : UNKNOWN}</td>
                <td role="cell" data-name={t('Files')}>{content ? sizeText(content.fileBytes) : UNKNOWN}</td>
                <td role="cell" data-name={t('Changes')} className={styles['wide']}>{activity ? <DayBars activity={activity} /> : UNKNOWN}</td>
                <td role="cell" data-name={t('Last change')} className={styles['wide']}>
                  <span className={styles['change']}>{lastChange ? <><When at={lastChange.at} /><small>{actorName(lastChange)}</small></> : content && activity ? t('None yet') : UNKNOWN}</span>
                </td>
              </tr>
              {isOpen && <tr role="row" id={`inside-${base.id}`}><td role="cell" colSpan={6} className={styles['inside']}><Inside base={base} days={days} /></td></tr>}
            </tbody>
          );
        })}
      </table>
    </section>
  );
}
function Head({ by, sorting, onSort }: { by: SortKey; sorting: Sorting; onSort: (sorting: Sorting) => void }) {
  const isOn = sorting.by === by;
  return (
    <th role="columnheader" scope="col" aria-sort={isOn ? (sorting.isDown ? 'descending' : 'ascending') : undefined}>
      <button type="button" onClick={() => { onSort(sortedBy(sorting, by)); }}>{SORTS.find(([one]) => one === by)?.[1]}{isOn && <Icon name={sorting.isDown ? 'arrowDown' : 'arrowUp'} size={12} />}</button>
    </th>
  );
}
