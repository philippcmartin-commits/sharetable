import { useEffect } from 'react';
import { list, t } from '@toastable/shared';
import type { BaseDescription, Id } from '@toastable/shared';
import { FormError } from '../../parts/FormError.tsx';
import { Failed, Loading } from '../../parts/Loading.tsx';
import { useLoad } from '../../parts/useLoad.ts';
import { Missing } from '../Missing.tsx';
import { readSource } from '../otherBase.ts';
import { canBring, wantedOf, withLinks } from './along.ts';
import type { Along, Linked, Wanted } from './along.ts';
import { FieldsChoice } from './FieldsChoice.tsx';
import { RecordsChoice } from './RecordsChoice.tsx';
import { Ways } from './Ways.tsx';
import { WaysChoice } from './WaysChoice.tsx';
import styles from './Making.module.css';

interface Props {
  into: BaseDescription; main: Wanted; linked: readonly Linked[]; along: Along; onChange: (change: (now: Along) => Along) => void;
  /** At which table something is missing. */ problem: { tableId: Id<'table'>; text: string | null } | null;
}
export const WHY_NOT: Record<'on' | 'paused', string> = {
  on: t('You sync this table into this base already, so the link leads there.'),
  paused: t('You sync this table into this base already, but that sync is paused. Until it goes on, the names come along as text. After that they become a link by themselves.'),
};
/** For each table that a chosen link leads to: whether it comes along, so that the link stays one, or only the names of its records. */
export function LinkedTables({ into, main, linked, along, onChange, problem }: Props) {
  const set = (id: Id<'table'>, wanted: Wanted | null): void => { onChange((now) => new Map([...now, [id, wanted]])); };
  const leave = (id: Id<'table'>): void => { onChange((now) => new Map([...now].filter(([one]) => one !== id))); };
  const coming = new Set([main.source.table.id, ...along.keys()]);
  return (
    <div className={styles['part']}>
      <p>{t('A link can only stay a link if the table it leads to is in this base too. Tables that you don\'t bring along here stay where they are.')}</p>
      {linked.map((one) => (
        <section key={one.tableId} className={styles['linked']} aria-label={one.name}>
          <h4>{one.name}</h4>
          <p>{t('Linked by {fields}', { fields: list(one.by.map((name) => `"${name}"`)) })}</p>
          {one.copy === 'another' && <p>{t('Somebody else syncs this table into this base. A link can only lead to a copy that you keep yourself, so bringing it along makes a second one.')}</p>}
          {!canBring(one) ? <p>{WHY_NOT[one.copy as 'on' | 'paused']}</p> : (
            <Ways label={t('What comes along of it')} value={along.has(one.tableId) ? 'along' : 'names'} onChange={(way) => { if (way === 'along') set(one.tableId, null); else leave(one.tableId); }} ways={[
              ['names', t('Only the names, as text'), t('Nobody can open the linked records here. You can bring the table along later.')],
              ['along', t('Bring "{table}" along too, so it stays a real link', { table: one.name }), t('It becomes a second table here, with a sync of its own. You choose what of it people can see.')],
            ]} />
          )}
          {along.has(one.tableId) && <Bring into={into} main={main} tableId={one.tableId} wanted={along.get(one.tableId) ?? null} coming={coming} onChange={(wanted) => { set(one.tableId, wanted); }} />}
          {problem?.tableId === one.tableId && <FormError>{problem.text ?? t('This table can\'t come along yet. Wait until it is loaded, or choose only the names.')}</FormError>}
        </section>
      ))}
    </div>
  );
}
interface BringProps { into: BaseDescription; main: Wanted; tableId: Id<'table'>; wanted: Wanted | null; coming: ReadonlySet<Id<'table'>>; onChange: (wanted: Wanted | null) => void }
/** The same three questions as for the table itself. */
export function Bring({ into, main, tableId, wanted, coming, onChange }: BringProps) {
  const baseId = main.source.base.id;
  const loaded = useLoad(`source-${tableId}`, () => readSource({ baseId, tableId }, into.id));
  const missing = loaded.data?.offer.missing ?? [];
  useEffect(() => { if (!wanted && loaded.data && missing.length === 0) onChange(wantedOf(loaded.data)); }, [loaded.data, wanted]);
  if (loaded.state === 'failed') return <Failed error={loaded.error} onRetry={loaded.reload} />;
  if (missing.length > 0) return <Missing title={t('You can\'t bring this table along. For that you need these rights:')} missing={missing} />;
  if (!wanted) return <Loading what={t('Looking at the table')} />;
  const { source, draft } = wanted;
  const fields = withLinks(wanted.fields, coming);
  const change = (next: Wanted['draft']): void => { onChange({ ...wanted, draft: next }); };
  return (
    <div className={styles['bring']}>
      <FieldsChoice broughtBy={main.source.table} table={source.table} fields={fields} zones={source.offer.zones} draft={draft} onChange={change} />
      <p>{t('All records of this table that you choose here come along, not only those that are linked.')}</p>
      <RecordsChoice base={source.base} table={source.table} fields={fields} draft={draft} onChange={change} />
      <WaysChoice fields={fields} missingFor={source.offer.missingFor} draft={draft} onChange={change} />
    </div>
  );
}
