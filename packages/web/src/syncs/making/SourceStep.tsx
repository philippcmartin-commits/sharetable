import { useEffect } from 'react';
import { t } from '@sharetable/shared';
import type { BaseDescription, Id } from '@sharetable/shared';
import { Failed, Loading } from '../../parts/Loading.tsx';
import { Select } from '../../parts/Select.tsx';
import { TextField } from '../../parts/TextField.tsx';
import { useLoad } from '../../parts/useLoad.ts';
import { useWorkspaces } from '../../state/places.ts';
import { Setting } from '../../structure/settings/Setting.tsx';
import { Missing } from '../Missing.tsx';
import { readOther, readSource } from '../otherBase.ts';
import type { Source } from '../otherBase.ts';
import styles from './Making.module.css';

export interface ChosenSource { baseId: Id<'base'> | null; tableId: Id<'table'> | null }
interface Props {
  into: BaseDescription; chosen: ChosenSource; onChoose: (chosen: ChosenSource) => void; /** null: not chosen, or something is missing for it. */ onSource: (source: Source | null) => void;
  /** Of the new table. */ name: string; nameError: string | null; onName: (name: string) => void;
}
/** The base and the table that the copy is taken from. */
export function SourceStep({ into, chosen, onChoose, onSource, name, nameError, onName }: Props) {
  const { baseId, tableId } = chosen;
  const workspaces = useWorkspaces().data ?? [];
  const bases = workspaces.flatMap((workspace) => workspace.bases.filter(({ id, manages }) => manages && id !== into.id)
    .map(({ id, name: called }) => [id, workspaces.length > 1 ? `${called} (${workspace.name})` : called] as const));
  const other = useLoad(`other-${baseId}`, () => (baseId ? readOther(baseId) : Promise.resolve(null)));
  const source = useLoad(`source-${tableId}`, () => (baseId && tableId ? readSource({ baseId, tableId }, into.id) : Promise.resolve(null)));
  const isReady = source.data !== null && source.data.offer.missing.length === 0;
  // Not while it loads: whoever comes back to this step keeps what they chose in the next ones.
  useEffect(() => { if (tableId && source.state === 'ready') onSource(isReady ? source.data : null); }, [source.data, isReady]);
  if (bases.length === 0) {
    return (
      <div className={styles['part']}>
        <p>{t('A sync needs a second base in which you manage access, and there is none.')}</p>
        <p>{t('Somebody who manages access in the other base can give you that right, or make the sync for you. Inside one base, use links and lookups.')}</p>
      </div>
    );
  }
  return (
    <div className={styles['part']}>
      <p>{t('A sync keeps a copy of a table from another base in this one. Changes there arrive here within moments.')}</p>
      <Setting label={t('Base')} hint={t('Only bases in which you manage access are listed.')}>
        <Select<string> label={t('Base')} value={baseId ?? ''} options={[...(baseId ? [] : [['', t('Choose a base')] as const]), ...bases]} onChange={(id) => { onChoose({ baseId: id as Id<'base'>, tableId: null }); }} />
      </Setting>
      {baseId && other.state === 'loading' && <Loading what={t('Loading the tables')} />}
      {other.state === 'failed' && <Failed error={other.error} onRetry={other.reload} />}
      {other.data && (other.data.tables.length === 0 ? <p>{t('This base has no table that you can see.')}</p> : (
        <Setting label={t('Table')}>
          <Select<string> label={t('Table')} value={tableId ?? ''} options={[...(tableId ? [] : [['', t('Choose a table')] as const]), ...other.data.tables.map((table) => [table.id, table.name] as const)]}
            onChange={(id) => { onChoose({ baseId, tableId: id as Id<'table'> }); }} />
        </Setting>
      ))}
      {tableId && source.state === 'loading' && <Loading what={t('Looking at the table')} />}
      {source.state === 'failed' && <Failed error={source.error} onRetry={source.reload} />}
      {source.data && <Missing title={t('You can\'t sync this table yet. For that you need these rights:')} missing={source.data.offer.missing} />}
      {isReady && <TextField label={t('Name of the table here')} value={name} onChange={onName} required maxLength={255} autoComplete="off" error={nameError} />}
    </div>
  );
}
