import { useEffect, useRef, useState } from 'react';
import { ColumnChanges, t, tCount } from '@sharetable/shared';
import type { BodyInput, Id } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { messageOf } from '../api/ApiError.ts';
import { newKey } from '../api/newKey.ts';
import { isPassing } from '../api/patiently.ts';
import { say } from '../parts/Toasts.tsx';
import { holdPage } from '../state/leaving.ts';
import { currentBase, loadBase } from '../state/places.ts';
import type { Changed } from './Changed.tsx';
import type { ImportRow, LeftOutRow, Target } from './columns.ts';
import { tellLeftBehind } from './leftBehind.ts';
import type { Asked } from './leftBehind.ts';
import { importBatches } from './sendBatches.ts';
import type { ImportProgress, ImportResult } from './sendBatches.ts';
import { senderFor } from './sendToServer.ts';

type Where =
  | { tableId: Id<'table'>; targets: readonly Target[] }
  | { tableId: null; newTable: { name: string; fields: readonly BodyInput<'createField'>[]; targets: readonly Omit<Target, 'fieldId'>[] } };

type StartOptions = Where & {
  baseId: Id<'base'>;
  /** Of the base, for times that name none. */ timeZone: string;
  rows: readonly ImportRow[];
  before: readonly LeftOutRow[];
};

type RunState =
  | { kind: 'idle' }
  | { kind: 'creating' }
  | { kind: 'running'; progress: ImportProgress; stopping: boolean }
  | { kind: 'paused'; progress: ImportProgress; message: string }
  | { kind: 'report'; result: ImportResult; changed: Changed[]; tableId: Id<'table'> };

const STOPPED = t('The import was stopped before this row was sent.');

const endOf = ({ created, total, stopped }: ImportResult): string => (stopped
  ? tCount(total, 'The import was stopped: {done} of {count} rows are in the table.', 'The import was stopped: {done} of {count} rows are in the table.', { done: created })
  : tCount(total, 'The import is finished: {done} of {count} rows are in the table.', 'The import is finished: {done} of {count} rows are in the table.', { done: created }));

/** Runs an import once: creates the table when asked, sends batches, pauses on errors and stops on demand. */
export function useImportRun(): {
  state: RunState;
  failure: string | null;
  start: (options: StartOptions) => void;
  retry: () => void;
  stop: () => void;
} {
  const [state, setState] = useState<RunState>({ kind: 'idle' });
  const [failure, setFailure] = useState<string | null>(null);
  const busy = useRef(false);
  const stopRef = useRef(false);
  const resumeRef = useRef<((again: boolean) => void) | null>(null);
  const progressRef = useRef<ImportProgress>({ done: 0, created: 0, leftOut: 0, total: 0 });

  /** The last request for a table, for as long as nobody knows whether it was made. The same table is asked for with the same key. */
  const asked = useRef<{ body: string; key: string; asked: Asked } | null>(null);
  const isGone = useRef(false);

  useEffect(() => {
    isGone.current = false;
    return () => {
      isGone.current = true;
      if (asked.current) void tellLeftBehind(asked.current.asked);
      asked.current = null;
    };
  }, []);
  useEffect(() => () => {
    stopRef.current = true;
    resumeRef.current?.(false);
    resumeRef.current = null;
  }, []);

  const update = (progress: ImportProgress): void => {
    progressRef.current = progress;
    setState((old) => (old.kind === 'running' ? { ...old, progress } : old));
  };

  const run = async (options: StartOptions): Promise<void> => {
    let tableId: Id<'table'>;
    let targets: readonly Target[];
    if (options.tableId === null) {
      const { baseId, newTable: { name, fields } } = options;
      const body = { name, description: '', fields: [...fields] };
      const before = asked.current;
      const isSame = before?.body === JSON.stringify(body);
      const now = isSame ? before : { body: JSON.stringify(body), key: newKey(), asked: { baseId, name, known: new Set((currentBase()?.tables ?? []).map(({ id }) => id)) } };
      if (before && !isSame) void tellLeftBehind(before.asked);
      asked.current = now;
      const made = await call('createTable', { params: { baseId }, body, idempotencyKey: now.key }).catch((error: unknown) => {
        // The server has said no, so nothing was made. Otherwise nobody knows.
        if (!isPassing(error)) asked.current = null;
        else if (isGone.current) void tellLeftBehind(now.asked);
        throw error;
      });
      asked.current = null;
      // The app has to know the new table before anybody can open it.
      await loadBase();
      tableId = made.id;
      targets = options.newTable.targets.flatMap((target, at) => {
        const fieldId = made.fieldIds[at];
        return fieldId === undefined ? [] : [{ ...target, fieldId }];
      });
    } else {
      tableId = options.tableId;
      targets = options.targets;
    }
    if (stopRef.current) {
      busy.current = false;
      setState({
        kind: 'report', tableId, changed: [],
        result: {
          created: 0,
          leftOut: [...options.before, ...options.rows.map((row) => ({ values: row.values, reason: STOPPED }))],
          stopped: true,
          total: options.before.length + options.rows.length,
        },
      });
      return;
    }
    setState({ kind: 'running', progress: progressRef.current, stopping: false });
    const askResume = (error: unknown): Promise<boolean> => new Promise<boolean>((resolve) => {
      resumeRef.current = (again) => {
        resumeRef.current = null;
        resolve(again);
      };
      setState({ kind: 'paused', progress: progressRef.current, message: messageOf(error) });
    });
    const watched = targets.flatMap(({ column, type, writing, choices, timeZone = options.timeZone }) => (type && writing ? [{ column, changes: new ColumnChanges({ type, writing, timeZone, choices: choices ?? [] }) }] : []));
    const result = await importBatches({
      rows: options.rows,
      before: options.before,
      send: senderFor(options.baseId, tableId, targets),
      runKey: newKey(),
      onProgress: update,
      onCreated: (rows) => { for (const { index, values } of rows) for (const { column, changes } of watched) changes.add(values[column] ?? '', index + 1); },
      askResume,
      shouldStop: () => stopRef.current,
    });
    busy.current = false;
    setState({ kind: 'report', result, changed: watched.flatMap(({ column, changes }) => changes.found.map((change) => ({ ...change, column }))), tableId });
    // The window with the report is closed, but its end is told all the same.
    if (isGone.current) say(endOf(result));
  };

  const start = (options: StartOptions): void => {
    if (busy.current) return;
    busy.current = true;
    stopRef.current = false;
    resumeRef.current = null;
    progressRef.current = {
      done: options.before.length,
      created: 0,
      leftOut: options.before.length,
      total: options.before.length + options.rows.length,
    };
    setFailure(null);
    setState(
      options.tableId === null
        ? { kind: 'creating' }
        : { kind: 'running', progress: progressRef.current, stopping: false },
    );
    const release = holdPage();
    run(options).catch((error: unknown) => {
      busy.current = false;
      setState({ kind: 'idle' });
      setFailure(messageOf(error));
    }).finally(release);
  };

  const retry = (): void => {
    const resume = resumeRef.current;
    if (!resume) return;
    setState((old) => (old.kind === 'paused' ? { kind: 'running', progress: old.progress, stopping: false } : old));
    resume(true);
  };

  const stop = (): void => {
    stopRef.current = true;
    const resume = resumeRef.current;
    if (resume) {
      resume(false);
      return;
    }
    setState((old) => (old.kind === 'running' ? { ...old, stopping: true } : old));
  };

  return { state, failure, start, retry, stop };
}
