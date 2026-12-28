import { locale, t } from '@sharetable/shared';
import type { RunStatus, RunSummary, StepStatus } from '@sharetable/shared';
import type { IconName } from '../../parts/Icon.tsx';

/** How something went: always a word and a picture, the colour only adds to them. */
export interface StatusWords { word: string; icon: IconName; tone: 'good' | 'bad' | 'open' | 'quiet' }
export const RUN_WORDS: Readonly<Record<RunStatus, StatusWords>> = {
  queued: { word: t('Waiting'), icon: 'clock', tone: 'open' }, running: { word: t('Running'), icon: 'play', tone: 'open' }, succeeded: { word: t('Worked'), icon: 'check', tone: 'good' },
  failed: { word: t('Failed'), icon: 'cross', tone: 'bad' }, stoppedLoop: { word: t('Stopped: loop'), icon: 'repeat', tone: 'bad' }, skippedMissed: { word: t('Missed'), icon: 'minus', tone: 'quiet' },
  interrupted: { word: t('Interrupted'), icon: 'warn', tone: 'bad' },
};
const STEP_STATUS: Readonly<Record<StepStatus, StatusWords>> = {
  running: RUN_WORDS.running, succeeded: RUN_WORDS.succeeded, failed: RUN_WORDS.failed, interrupted: RUN_WORDS.interrupted, skipped: { word: t('Not reached'), icon: 'minus', tone: 'quiet' },
};
/** null: nothing is written down about this step. What that means depends on whether the run goes on. */
export const stepWords = (status: StepStatus | null, isRunOver: boolean): StatusWords => (status === null ? { ...STEP_STATUS.skipped, word: isRunOver ? t('Not reached') : t('Not yet') } : STEP_STATUS[status]);

/** What else has to be known about a run, in a few words each. */
export function signsOf({ version, isTest, onlyStep, late }: Pick<RunSummary, 'version' | 'isTest' | 'onlyStep' | 'late'>): string[] {
  return [isTest ? (onlyStep === null ? t('Test|run') : t('Test of one step')) : t('Version {version}', { version: String(version) }), ...(late ? [t('Late')] : [])];
}
/** What a status means where the server has no error to tell. null: the word says it all. */
export function explained({ status, late }: Pick<RunSummary, 'status' | 'late'>): string | null {
  if (status === 'skippedMissed') return t('The server wasn\'t running at the planned time, and this automation leaves out times it has missed.');
  if (status === 'queued') return t('It waits for its turn. Runs of one automation follow each other, and so do runs for the same record.');
  return late ? t('The server wasn\'t running at the planned time, so this run came later.') : null;
}

const DAY_MS = 86_400_000;
/** "Today, 14:03", "Yesterday, 09:00", "3 May, 14:03". */
export function momentText(moment: string, now: number, place = locale()): string {
  const at = new Date(moment);
  const time = at.toLocaleTimeString(place, { hour: '2-digit', minute: '2-digit' });
  if (at.toDateString() === new Date(now).toDateString()) return t('Today, {time}', { time });
  if (new Date(at.getTime() + DAY_MS).toDateString() === new Date(now).toDateString()) return t('Yesterday, {time}', { time });
  const isThisYear = at.getFullYear() === new Date(now).getFullYear();
  return `${at.toLocaleDateString(place, { day: 'numeric', month: 'short', ...(isThisYear ? {} : { year: 'numeric' }) })}, ${time}`;
}
// Not British, which writes "12 secs".
const unit = (value: number, name: string, digits = 0): string => new Intl.NumberFormat(locale() === 'en-GB' ? 'en' : locale(), { style: 'unit', unit: name, unitDisplay: 'short', maximumFractionDigits: digits }).format(value);
/** "0.4 sec", "12 sec", "3 min 5 sec", "1 hr 4 min". null: it hasn't begun or isn't over. */
export function durationText({ startedAt, finishedAt }: { startedAt: string | null; finishedAt: string | null }): string | null {
  if (startedAt === null || finishedAt === null) return null;
  const ms = Math.max(0, Date.parse(finishedAt) - Date.parse(startedAt));
  if (ms < 50) return t('under {time}', { time: unit(0.1, 'second', 1) });
  if (ms < 9950) return unit(ms / 1000, 'second', 1);
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return unit(seconds, 'second');
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return [unit(minutes, 'minute'), seconds % 60 > 0 && unit(seconds % 60, 'second')].filter(Boolean).join(' ');
  return [unit(Math.floor(minutes / 60), 'hour'), minutes % 60 > 0 && unit(minutes % 60, 'minute')].filter(Boolean).join(' ');
}
