import { t, tCount } from '@sharetable/shared';
import type { MoveKind, MovePhase, MoveProblem, MoveState } from '@sharetable/shared';

export const isOver = ({ status }: Pick<MoveState, 'status'>): boolean => status !== 'waiting' && status !== 'running';
/** What it is, before anybody knows how it ends. */
export const titleOf = ({ kind, name }: Pick<MoveState, 'kind' | 'name'>): string =>
  ({
    snapshot: t('Snapshot "{name}"', { name }), restore: t('New base "{name}"', { name }), import: name === 'Import' ? t('Import|noun') : t('Import of "{name}"', { name }),
    export: t('ZIP file of "{name}"', { name }), table: t('Table "{name}"', { name }),
  })[kind];

const PHASES: Record<Exclude<MovePhase, 'reading'>, string> = {
  tables: t('Making tables and fields'), records: t('Adding records'), links: t('Linking records'), results: t('Working out formulas'), views: t('Adding views, automations and interfaces'), comparing: t('Comparing both sides'),
};
const READING: Record<MoveKind, string> = {
  snapshot: t('Reading the base'), restore: t('Reading what the new base is made of'), import: t('Reading what is to be moved in'), export: t('Packing the base'), table: t('Reading the table'),
};
/** What happens right now. */
export function phaseText({ kind, status, phase }: Pick<MoveState, 'kind' | 'status' | 'phase'>): string {
  if (status === 'waiting') return t('Waiting. Another one has to finish first, then this begins by itself.');
  if (phase === null) return t('Beginning|move');
  if (kind === 'table' && phase === 'views') return t('Adding views and rules');
  return phase === 'reading' ? READING[kind] : PHASES[phase];
}
/** How far this phase is. null: nobody knows, or it is nothing that can be counted. */
export function countText({ status, done, total }: Pick<MoveState, 'status' | 'done' | 'total'>): string | null {
  if (status !== 'running' || (done === 0 && total === 0)) return null;
  return total === 0 ? tCount(done, '{count} record', '{count} records') : tCount(total, '{done} of {count} record', '{done} of {count} records', { done: Math.min(done, total) });
}

/** Why it failed, and what helps. */
export function problemText(kind: MoveKind, problem: MoveProblem | null): { why: string; help: string } {
  switch (problem) {
    case 'broken': return kind === 'import'
      ? { why: t('What was to be moved in can’t be read.'), help: t('Get it from the other program once more and start again.') }
      : { why: t('What the new base was to be made of can’t be read.'), help: t('Try once more, or take another snapshot. If that can’t be read either, whoever runs the server should look at the disk and at the backups.') };
    case 'noSpace': return { why: t('There is not enough space on the server.'), help: t('Delete snapshots or files that nobody needs, or ask whoever runs the server for more space. Then start again.') };
    case 'tooLarge': return { why: t('This base is too large for one ZIP file.'), help: t('Leave the files out, or use a backup, which has no such limit.') };
    case 'refused': return { why: t('The other program refused the login, or it may not read all of this.'), help: t('Check the login and its rights there, then start again.') };
    case 'gone': return {
      why: t('What was to be moved in isn’t in the other program any more, or this login doesn’t see all of it.'),
      help: t('Look there whether the base and its tables are still there, then start again from the beginning.'),
    };
    case 'ownNetwork': return {
      why: t('The other program runs in your own network, or its address doesn’t begin with https://, and it is not open to imports.'),
      help: t('Whoever manages the settings of this installation can open it under “Servers in your own network for moving bases in”. Then start again.'),
    };
    case 'unreachable': return { why: t('The other program didn’t answer.'), help: t('Check its address and whether it runs, then start again.') };
    case 'changed': return kind === 'table'
      ? { why: t('The table, one that it links to or your rights changed in the meantime.'), help: t('Look whether the table is as you want it, then start again.') }
      : { why: t('Your rights changed in the meantime, or the place for it is gone.'), help: t('Ask whoever manages access here, then start again.') };
    default: return { why: t('Something went wrong on the server.'), help: t('Start again. If it fails a second time, the file logs/server.log in the data folder says why.') };
  }
}
export const LEFT_NOTHING: Record<MoveKind, string> = {
  snapshot: t('No snapshot was kept.'), restore: t('Nothing of the new base was kept.'), import: t('Nothing of the new base was kept.'), export: t('No file was kept.'), table: t('Nothing of the copy was kept.'),
};
/** The same before it is stopped. */
export const WILL_LEAVE_NOTHING: Record<MoveKind, string> = {
  snapshot: t('No snapshot will be kept.'), restore: t('Nothing of the new base will be kept.'), import: t('Nothing of the new base will be kept.'), export: t('No file will be kept.'), table: t('Nothing of the copy will be kept.'),
};

/** One sentence for somebody who is on another screen by now. */
export function endText(move: Pick<MoveState, 'kind' | 'name' | 'status' | 'problem'>): string {
  const title = titleOf(move);
  if (move.status === 'ready') return t('{title} is ready.', { title });
  if (move.status === 'stopped') return t('{title} was stopped. {left}', { title, left: LEFT_NOTHING[move.kind] });
  const { why, help } = problemText(move.kind, move.problem);
  return t('{title} didn’t work. {why} {help}', { title, why, help });
}
