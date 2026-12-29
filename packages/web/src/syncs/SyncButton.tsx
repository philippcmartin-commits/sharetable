import { useState } from 'react';
import { t } from '@toastable/shared';
import type { BaseDescription, TableDescription } from '@toastable/shared';
import { Button } from '../parts/Button.tsx';
import { Popover } from '../parts/Popover.tsx';
import { Go } from '../shell/Go.tsx';
import { basePlace } from '../state/place.ts';
import { may } from '../structure/rights.ts';
import { whatIsOpen } from './whatIsOpen.ts';
import styles from './SyncButton.module.css';

/** Beside the name of a copy: where it comes from, and what can be changed here. Nothing for an ordinary table. */
export function SyncButton({ base, table }: { base: BaseDescription; table: TableDescription }) {
  const [anchor, setAnchor] = useState<Element | null>(null);
  const { sync } = table;
  if (!sync) return null;
  const { from, state } = sync;
  return (
    <>
      <Button look="quiet" icon="fromElsewhere" aria-haspopup="dialog" aria-expanded={anchor !== null} onClick={(event) => { setAnchor(event.currentTarget); }}>{state === 'paused' ? t('Synced, paused') : t('Synced')}</Button>
      {anchor && (
        <Popover anchor={anchor} label={t('Where this table comes from')} onClose={() => { setAnchor(null); }}>
          <div className={styles['panel']}>
            <h3>{from ? t('This table comes from "{table}" in "{base}".', { table: from.tableName, base: from.baseName }) : t('This table comes from another base.')}</h3>
            {state === 'paused' && <p>{t('It is paused: nothing arrives from there at the moment.')}</p>}
            <ul>{whatIsOpen(sync).map((line) => <li key={line}>{line}</li>)}</ul>
            <p className={styles['links']}>
              {from && <Go to={basePlace(from.baseId, { tableId: from.tableId })}>{t('Open the source')}</Go>}
              {may(base, 'access.manage') && <Go to={basePlace(base.id, { part: 'syncs', tableId: table.id })}>{t('Open the sync')}</Go>}
              <Go to={{ page: 'help', topic: 'syncs' }}>{t('How syncs work')}</Go>
            </p>
          </div>
        </Popover>
      )}
    </>
  );
}
