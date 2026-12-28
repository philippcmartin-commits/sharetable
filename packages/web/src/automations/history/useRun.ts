import { useEffect, useRef } from 'react';
import type { Id, RunView } from '@sharetable/shared';
import { call } from '../../api/call.ts';
import { isPassing } from '../../api/patiently.ts';
import { useLoad } from '../../parts/useLoad.ts';
import { live } from '../../state/live.ts';
import { isOver } from '../testing/results.ts';

/** The server tells when a run begins and ends, but not each step. */
const AGAIN_MS = 2000;
/** One run, and what happens in it while it is open. */
export function useRun(baseId: Id<'base'>, runId: Id<'run'>): { run: RunView | null; error: unknown; reload: () => void } {
  const { data, state, error, reload } = { error: null, ...useLoad(runId, () => call('readRun', { params: { baseId, runId } })) };
  // What was there stays while the server is away.
  const last = useRef<RunView | null>(null);
  if (data) last.current = data; else if (state === 'failed' && !isPassing(error)) last.current = null;
  const run = last.current;
  useEffect(() => live.listen((news) => {
    if (news.type === 'again' || (news.type === 'runChanged' && (news.runs.length === 0 || news.runs.some((one) => one.runId === runId)))) reload();
  }), [reload, runId]);
  const isGoing = run !== null && !isOver(run.status);
  useEffect(() => {
    if (!isGoing) return undefined;
    const timer = setInterval(reload, AGAIN_MS);
    return () => { clearInterval(timer); };
  }, [isGoing, reload]);
  return { run, error: run ? null : error, reload };
}
