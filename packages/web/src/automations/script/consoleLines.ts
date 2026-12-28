import { isOver } from '../testing/results.ts';
import { t } from '@sharetable/shared';
import type { RunStep, RunView } from '@sharetable/shared';
import type { CodePlace } from './editor/marks.ts';
import { findStep } from '../draft/tree.ts';
import type { StepId } from '../draft/tree.ts';
import { durationText } from '../history/runWords.ts';

export interface ConsoleLine { level: 'log' | 'warning' | 'error' | 'note'; text: string }
/** The server keeps the console as one text. A warning or an error has its level in front (a script can write the same words itself, which only looks like one), and a note ends it when it was too long. */
export function linesOf(console: string | null): ConsoleLine[] {
  if (!console) return [];
  return console.split('\n').map((line): ConsoleLine => {
    const [, level, text] = /^\[(warning|error)\] (.*)$/.exec(line) ?? [];
    if (level !== undefined && text !== undefined) return { level: level as 'warning' | 'error', text };
    return /^\[The rest is left out: .*\]$/.test(line) ? { level: 'note', text: line.slice(1, -1) } : { level: 'log', text: line };
  });
}
/** "TypeError: … (line 4, column 7)" in its two parts. */
export function placedError(error: string): { text: string; place: CodePlace | null } {
  const [whole = '', line, column] = / ?\(line (\d+)(?:, column (\d+))?\)$/.exec(error) ?? [];
  return line === undefined ? { text: error, place: null } : { text: error.slice(0, -whole.length), place: { line: Number(line), column: column === undefined ? null : Number(column) } };
}

export interface Shown {
  stage: 'nothing' | 'starting' | 'running' | 'worked' | 'failed'; /** How it went, in words. */ words: string; lines: ConsoleLine[];
  problem: { text: string; place: CodePlace | null } | null; /** The code is another one than the one that ran, so lines don't fit any more. */ isOld: boolean;
}
interface Test { stage: 'none' | 'starting' | 'running' | 'over'; run: RunView | null; /** In words. The test could not run, or with a run: how it went on is not known. */ error: string | null }
/** What the console says about one step in the last test. In a repeating group: the entry that failed, or the last one. */
export function shownTest({ stage, run, error }: Test, stepId: StepId, code: string): Shown {
  const done = run?.steps.filter((one) => one.stepId === stepId) ?? [];
  const step: RunStep | undefined = done.find(({ status }) => status === 'failed') ?? done.at(-1);
  const tested = run && findStep(run.definition, stepId)?.step;
  const isOld = tested?.type === 'runScript' && (tested.code ?? '') !== code;
  const base = { lines: linesOf(step?.console ?? null), problem: null, isOld };
  if (stage === 'none') return { ...base, stage: 'nothing', words: t('Not tested yet') };
  if (stage === 'over' && error !== null) return { ...base, stage: 'failed', words: run ? t('The test could not be followed to its end') : t('The test could not run'), problem: { text: error, place: null } };
  if (stage !== 'over') return step || run?.status === 'running' ? { ...base, stage: 'running', words: t('Running…') } : { ...base, stage: 'starting', words: t('Starting…') };
  const took = step ? durationText(step) : null;
  if (step?.status === 'succeeded') return { ...base, stage: 'worked', words: took ? t('Worked, {time}', { time: took }) : t('Worked') };
  const problem = step?.error ?? (run && isOver(run.status) ? run.error : null);
  return { ...base, stage: 'failed', words: !step ? t('This step didn\'t run') : took ? t('Failed after {time}', { time: took }) : t('Failed'), problem: problem ? placedError(problem) : null };
}
