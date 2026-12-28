import { useCallback, useEffect, useRef, useState } from 'react';
import { t } from '@sharetable/shared';
import type { BaseDescription, FieldDescription, HistoryAnswer, HistoryChange, HistoryEntry, ReadCell, TableDescription } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { CellView } from '../fields/CellView.tsx';
import { isWritable } from '../fields/fieldTypes.ts';
import { isNumeric, itemsOf, lookOf } from '../fields/look.ts';
import { Button, IconButton } from '../parts/Button.tsx';
import { Failed, Loading } from '../parts/Loading.tsx';
import { say, tell } from '../parts/Toasts.tsx';
import { Say } from '../parts/Say.tsx';
import { When } from '../parts/When.tsx';
import { changesOf } from '../table/openChanges.ts';
import type { Known } from '../table/TableData.ts';
import { SELF_EVIDENT, cameAndWent, entryText } from './historyTexts.ts';
import styles from './HistoryList.module.css';

/** What happened to a record, newest first. With a new revision the first page is fetched again. */
export function HistoryList({ base, table, record }: { base: BaseDescription; table: TableDescription; record: Known }) {
  const { id: recordId, revision } = record;
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const turn = useRef(0);
  const load = useCallback(async (before: string | null): Promise<void> => {
    const mine = ++turn.current;
    try {
      const answer: HistoryAnswer = await call('recordHistory', { params: { baseId: base.id, tableId: table.id, recordId }, query: before ? { before } : {} });
      if (mine !== turn.current) return;
      setEntries((now) => (before && now ? [...now, ...answer.entries] : answer.entries));
      setNext(answer.next); setError(null);
    } catch (problem) { if (mine === turn.current) setError(problem); }
  }, [base.id, table.id, recordId]);
  useEffect(() => { void load(null); return () => { turn.current += 1; }; }, [load, revision]);
  if (error !== null && !entries) return <Failed error={error} onRetry={() => { void load(null); }} />;
  if (!entries) return <Loading />;
  if (entries.length === 0) return <p className={styles['none']}>{t('Nothing has been recorded yet.')}</p>;
  const restore = table.permissions.includes('record.update') ? (entry: string, field: FieldDescription, side: 'before' | 'after'): void => {
    // A name of an entry only lasts until the server is started again. Then the list is fetched anew.
    tell(call('restoreValue', { params: { baseId: base.id, tableId: table.id, recordId }, body: { entry, fieldId: field.id, side, ifRevision: revision } })
      .then(({ records: [now], readAt }) => {
        if (now) changesOf({ baseId: base.id, tableId: table.id }).adopt(t('Restore {field}|change', { field: field.name }), { ...now, readAt }, { [field.id]: record.fields[field.id] ?? null });
        say(t('{field} has the value of that time again.', { field: field.name }));
      }, (problem: unknown) => { void load(null); throw problem; }));
  } : null;
  return (
    <>
      <ol className={styles['entries']}>{entries.map((entry, index) => <Entry key={`${entry.at} ${index}`} entry={entry} base={base} table={table} onRestore={restore} />)}</ol>
      {next !== null && <Button onClick={() => { void load(next); }}>{t('Show older changes')}</Button>}
    </>
  );
}
type Restore = (entry: string, field: FieldDescription, side: 'before' | 'after') => void;
function Entry({ entry, base, table, onRestore }: { entry: HistoryEntry; base: BaseDescription; table: TableDescription; onRestore: Restore | null }) {
  const changes = table.fields.flatMap((field) => { const change = entry.changes[field.id]; return change && !SELF_EVIDENT.has(field.type) ? [{ field, change: cameAndWent(change) }] : []; });
  const isAlone = entry.kind === 'recordUpdated' && changes.length === 1;
  const isNew = entry.kind === 'recordCreated';
  const { who, what } = entryText(entry, isAlone ? changes[0]?.field.name : undefined);
  return (
    <li>
      <p className={styles['who']}><Say text="<b>{who}</b> {what} {when}" who={who} what={what} when={<When at={entry.at} />} b={(words) => <strong>{words}</strong>} /></p>
      {changes.length > 0 && <dl>{changes.map(({ field, change }) => <div key={field.id}>{!isAlone
        && <dt>{field.name}</dt>}<dd><div><Change field={field} change={change} base={base} isNew={isNew} /></div>
        {onRestore && isWritable(field) && !('tooLong' in change) && <IconButton icon="undo" 
          label={isNew ? t('Restore {field} as it was at the beginning', { field: field.name }) : t('Restore {field} as it was before this change', { field: field.name })}
          onClick={() => { onRestore(entry.id, field, isNew ? 'after' : 'before'); }} />}</dd></div>)}</dl>}
    </li>
  );
}
function Change({ field, change, base, isNew }: { field: FieldDescription; change: HistoryChange; base: BaseDescription; isNew: boolean }) {
  const look = lookOf(field, base);
  const draw = (value: ReadCell) => (itemsOf(value).length === 0 && look.as !== 'checkbox' ? <span className={styles['none']}>{t('empty')}</span> : <CellView value={value} look={look} size="full" />);
  if ('tooLong' in change) return <span className={styles['none']}>{t('Changed. The values were too long to keep.')}</span>;
  if ('added' in change) {
    if (change.added.length + change.removed.length === 0) return <span className={styles['none']}>{t('Another order')}</span>;
    return <>{change.removed.length > 0 && <del>{draw(change.removed)}</del>}{change.added.length > 0 && <ins>{draw(change.added)}</ins>}</>;
  }
  if (isNew) return <ins>{draw(change.to)}</ins>;
  return <span className={isNumeric(look) ? styles['short'] : undefined}><del><span className="unseen">{t('Before:')} </span>{draw(change.from)}</del> <ins><span className="unseen">{t('After:')} </span>{draw(change.to)}</ins></span>;
}
