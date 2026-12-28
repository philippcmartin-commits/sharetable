import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { Id, TokenRight, TokenView } from '@sharetable/shared';
import { ApiError } from '../api/ApiError.ts';
import { call } from '../api/call.ts';
import { Failed, Loading } from '../parts/Loading.tsx';
import { Select } from '../parts/Select.tsx';
import { useLoad } from '../parts/useLoad.ts';
import { lostTables, withTable } from './tokenDraft.ts';
import type { BaseChoice } from './tokenDraft.ts';
import { CLOSED_TABLE, PRESET_TEXTS, RIGHT_TEXTS, presetOf, rightsFor, withRight } from './tokenRights.ts';
import type { Preset } from './tokenRights.ts';
import styles from './TokenForm.module.css';

type Rights = readonly TokenRight[];
interface Listed { id: Id<'table'>; name: string }
/** A base that has been closed to the person still has the tables of their token. They can only be taken out. */
const readableTables = (baseId: Id<'base'>): Promise<Listed[]> => call('readBase', { params: { baseId } }).then(
  ({ tables }) => tables.filter(({ permissions }) => permissions.includes('record.read')).map(({ id, name }) => ({ id, name })),
  (error: unknown) => { if (error instanceof ApiError && error.code === 'notFound') return []; throw error; },
);

/** The tables of one base with what the token may do in each. */
export function TokenTables({ token, baseId, baseName, chosen, onChange }: { token: TokenView | null; baseId: Id<'base'>; baseName: string; chosen: Exclude<BaseChoice, 'all'>; onChange: (next: BaseChoice) => void }) {
  const loaded = useLoad(`token-tables-${baseId}`, () => readableTables(baseId));
  if (loaded.state === 'loading') return <Loading what={t('Loading tables')} />;
  if (loaded.state === 'failed') return <Failed error={loaded.error} onRetry={loaded.reload} />;
  const lost = lostTables(token, baseId, new Set(loaded.data.map(({ id }) => id))).map(({ tableId, tableName }) => ({ id: tableId, name: tableName ?? CLOSED_TABLE }));
  const tables = [...loaded.data, ...lost];
  return (
    <>
      {tables.length === 0 && <p className={styles['note']}>{t('You can read no table of this base.')}</p>}
      <ul className={styles['tables']} aria-label={t('What the token may do in {name}', { name: baseName })}>
        {tables.map((table) => <OneTable key={table.id} name={table.name} rights={chosen.get(table.id) ?? []} onChange={(rights) => { onChange(withTable(chosen, table.id, rights)); }} />)}
      </ul>
      <p className={styles['note']}>
        {t('A table that is made later isn’t in the token. Links to a table that isn’t in it are empty and can’t be changed.')}{' '}
        {t('But rollups and formulas are worked out once for everybody: in a table you choose they can show results from tables that you don’t.')}
      </p>
    </>
  );
}

function OneTable({ name, rights, onChange }: { name: string; rights: Rights; onChange: (rights: Rights) => void }) {
  const [isOwn, setOwn] = useState(presetOf(rights) === 'own');
  const pick = (preset: Preset): void => { setOwn(preset === 'own'); onChange(rightsFor(preset, rights)); };
  return (
    <li className={styles['table']}>
      <div className={styles['row']}><span aria-hidden="true">{name}</span><Select label={t('Rights in {name}', { name })} value={isOwn ? 'own' : presetOf(rights)} options={PRESET_TEXTS} onChange={pick} /></div>
      {!isOwn && presetOf(rights) === 'add' && <p className={styles['note']}>{t('It sees no record, not even its own: the answer has only the ID and what it sent.')}</p>}
      {isOwn && (
        <div role="group" aria-label={t('Single rights in {name}', { name })} className={styles['rights']}>
          {RIGHT_TEXTS.map(({ right, label }) => (
            <label key={right} className={styles['check']}><input type="checkbox" checked={rights.includes(right)} onChange={(event) => { onChange(withRight(rights, right, event.target.checked)); }} /><span>{label}</span></label>
          ))}
        </div>
      )}
    </li>
  );
}
