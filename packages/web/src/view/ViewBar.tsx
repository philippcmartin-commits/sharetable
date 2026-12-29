import type { ReactNode } from 'react';
import { t } from '@toastable/shared';
import type { BaseDescription, TableDescription, ViewDescription } from '@toastable/shared';
import { messageOf } from '../api/ApiError.ts';
import { Button } from '../parts/Button.tsx';
import { usePlain } from '../state/plain.ts';
import { useStore } from '../state/store.ts';
import { SyncButton } from '../syncs/SyncButton.tsx';
import { maySave } from '../table/ViewDraft.ts';
import { NewRecordButton } from './NewRecordButton.tsx';
import { SearchBox } from './SearchBox.tsx';
import { ViewSettings } from './settings/ViewSettings.tsx';
import { UndoButtons } from './UndoButtons.tsx';
import type { OpenTable } from './useOpenTable.ts';
import styles from './ViewBar.module.css';

/** Name of the view, what can be set in it, search, undo and redo. `children`: more buttons. */
export function ViewBar({ base, table, view, open, search, onSearch, children }: {
  base: BaseDescription; table: TableDescription; view: ViewDescription; open: OpenTable; search: string; onSearch: (text: string) => void; children?: ReactNode;
}) {
  const { busy } = useStore(open.changes.state);
  if (usePlain()) return <h1 className="unseen">{table.name} / {view.name}</h1>;
  return (
    <header className={styles['bar']}>
      <h1>{table.name}<span> / {view.name}</span></h1>
      <SyncButton base={base} table={table} />
      <ViewSettings base={base} table={table} config={open.config} onChange={(changes) => { open.draft.change(changes); }} />
      <div className={styles['space']} />
      {open.isOwn && <p className={styles['own']}>{t('Only you see these changes.')} <Button look="quiet" onClick={() => { open.draft.reset(); }}>{t('Reset')}</Button>
        {maySave(table, view) && <Button look="quiet" onClick={() => { open.draft.save(); }}>{view.personal ? t('Save') : t('Save for everyone')}</Button>}</p>}
      {open.error !== null && <p role="alert" className={styles['bad']}>{t('The view was not saved: {why}', { why: messageOf(open.error) })} <Button look="quiet" onClick={() => { open.draft.save(); }}>{t('Try again')}</Button></p>}
      <span role="status" className={styles['state']}>{busy > 0 ? t('Saving…') : ''}</span>
      {children}
      <NewRecordButton data={open.data} />
      <UndoButtons changes={open.changes} />
      <SearchBox label={t('Search in this view')} search={search} onSearch={onSearch} />
    </header>
  );
}
