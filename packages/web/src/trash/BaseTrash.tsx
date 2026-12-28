import { useState } from 'react';
import { locale, t } from '@sharetable/shared';
import type { Id, TrashItem } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { Empty, Failed, Loading } from '../parts/Loading.tsx';
import { Labelled, TextField } from '../parts/TextField.tsx';
import { say, tell } from '../parts/Toasts.tsx';
import { useLoad } from '../parts/useLoad.ts';
import { askBeforeOpening } from '../state/openQuestion.ts';
import { usePlace } from '../state/place.ts';
import { loadBase, useBase } from '../state/places.ts';
import { restoreMessages } from './restoreMessages.ts';
import { filterTrash, tableNameOf, TRASH_KINDS } from './trashList.ts';
import type { TrashKind } from './trashList.ts';
import styles from './BaseTrash.module.css';

const WHEN = new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'short' });
const KIND: Record<TrashItem['kind'], string> = {
  table: t('Table'), field: t('Field'), view: t('View'), record: t('Record'), automation: t('Automation'), interface: t('Interface'), page: t('Page'), extensionPlace: t('Extension'),
};
const nameOf = ({ name, kind }: TrashItem): string => name || t('{kind} without a name', { kind: KIND[kind] });
type TrashId = Id<'table'> | Id<'field'> | Id<'view'> | Id<'record'> | Id<'automation'> | Id<'extensionPlace'>;

export default function BaseTrash() {
  const place = usePlace();
  const baseId = place.page === 'base' ? place.baseId : null;
  const base = useBase();
  const loaded = useLoad(baseId ?? 'none', () => (baseId
    ? call('listTrash', { params: { baseId } }).then((answer) => answer.items)
    : Promise.resolve([])));
  const [kind, setKind] = useState<TrashKind>('all');
  const [table, setTable] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const names = new Map<string, string>();
  for (const live of base.data?.tables ?? []) names.set(live.id, live.name);
  const nameOfTable = (item: TrashItem): string => tableNameOf(item, names);
  const items = loaded.state === 'ready' ? filterTrash(loaded.data, kind, table, nameOfTable) : [];
  const isSynced = (item: TrashItem): boolean => item.kind === 'record' && base.data?.tables.find(({ id }) => id === item.tableId)?.sync !== undefined;
  const restore = (item: TrashItem): void => {
    if (!baseId || busyId !== null) return;
    setBusyId(item.id);
    tell(askBeforeOpening((open) => call('restore', { params: { baseId }, body: { id: item.id as TrashId, open: open as Id<'table'>[] } })).then((answer) => {
      for (const message of restoreMessages(item.name, answer)) say(message);
      loaded.reload();
      void loadBase();
    }).finally(() => { setBusyId(null); }));
  };
  const chooseKind = (value: string): void => {
    const found = TRASH_KINDS.find((option) => option.value === value);
    if (found) setKind(found.value);
  };
  return (
    <div className={styles['trash']}>
      <header className={styles['header']}>
        <h1>{t('Trash')}</h1>
        <p className={styles['note']}>{t('Things here are deleted for good after some time that an admin sets.')}</p>
      </header>
      <div className={styles['filters']}>
        <Labelled label={t('Kind')}>
          {(ids) => (
            <select {...ids} className={styles['select']} value={kind}
              onChange={(event) => { chooseKind(event.target.value); }}>
              {TRASH_KINDS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          )}
        </Labelled>
        <TextField label={t('Table')} hint={t('Part of the table name.')} value={table} onChange={setTable} autoComplete="off" />
      </div>
      {loaded.state === 'loading' && <Loading what={t('Loading the trash')} />}
      {loaded.state === 'failed' && <Failed error={loaded.error} onRetry={loaded.reload} />}
      {loaded.state === 'ready' && loaded.data.length === 0 && (
        <Empty title={t('Nothing in the trash')}>
          <p>{t('Deleted tables, fields, views, records, automations, extensions, interfaces and pages of this base show here.')}</p>
        </Empty>
      )}
      {loaded.state === 'ready' && loaded.data.length > 0 && items.length === 0 && (
        <p className={styles['note']}>{t('Nothing matches these filters. Clear them to see everything.')}</p>
      )}
      {items.length > 0 && (
        <ul className={styles['list']}>
          {items.map((item) => (
            <li key={`${item.kind}-${item.id}`} className={styles['item']}>
              <div className={styles['what']}>
                <p className={styles['name']}>{nameOf(item)}</p>
                <p className={styles['meta']}>
                  {item.kind === 'table' || item.tableId === null ? KIND[item.kind] : t('{kind} in {table}', { kind: KIND[item.kind], table: nameOfTable(item) })}
                  {' · '}{t('Deleted {when}', { when: WHEN.format(new Date(item.deletedAt)) })}
                </p>
                {isSynced(item) && <p className={styles['meta']}>{t('This table comes from another base. Restoring the record brings it back there too.')}</p>}
              </div>
              <Button busy={busyId === item.id} disabled={busyId !== null && busyId !== item.id}
                aria-label={t('Restore {name}', { name: nameOf(item) })}
                onClick={() => { restore(item); }}>{t('Restore')}</Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
