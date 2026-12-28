import { t } from '@sharetable/shared';
import type { BaseDescription, Id } from '@sharetable/shared';
import { ApiError } from '../../api/ApiError.ts';
import { call } from '../../api/call.ts';
import { useLoad } from '../../parts/useLoad.ts';
import { Go } from '../../shell/Go.tsx';
import { basePlace } from '../../state/place.ts';
import styles from './Readable.module.css';

/**
 * A record that a run was about. The history names all of them, but not everybody who builds automations can open each one, and it can be deleted
 * by now. So it becomes a link only once it is clear that it leads somewhere. The server says the same for hidden and deleted.
 */
export function RecordLink({ base, tableId, id, name }: { base: BaseDescription; /** null: it isn't known. */ tableId: Id<'table'> | null; id: Id<'record'>; /** As it was called in the run. */ name: string }) {
  const table = base.tables.find((one) => one.id === tableId);
  const tried = useLoad(`${table?.id ?? ''} ${id}`, async () => { if (table) await call('readRecord', { params: { baseId: base.id, tableId: table.id, recordId: id } }); return table !== undefined; });
  const canOpen = tried.data === true;
  // Without an answer nobody knows, so nothing is said.
  const isGone = tried.data === false || (tried.state === 'failed' && tried.error instanceof ApiError && (tried.error.code === 'notFound' || tried.error.code === 'notAllowed'));
  if (table && canOpen) return <Go to={basePlace(base.id, { tableId: table.id, viewId: table.views[0]?.id ?? null, recordId: id })} className={styles['record']}>{name}</Go>;
  return <span className={styles['record']}>{name}{isGone && <small> {t('It was deleted, or you can\'t see it.')}</small>}</span>;
}
