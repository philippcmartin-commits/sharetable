import { statfsSync } from 'node:fs';
import { t } from '../../../shared/src/language/speech.ts';
import type { Place, State } from '../place.ts';
import { h } from '../window/html.ts';
import type { Html } from '../window/html.ts';
import { sizeText, whenText } from './moments.ts';

/** Less than this, and the server warns whoever manages the settings (`packages/server/src/backup/warnings.ts`). */
const LITTLE_BYTES = 5e9;
/** The same there for backups. */
const OLD_MS = 3 * 86_400_000;

/** A name and what stands behind it. */
export const line = (name: string, value: Html | string): Html[] => [h('dt', {}, name), h('dd', {}, value)];

export const stateText = (state: State | null): string => (state?.phase === 'running' ? t('It is running') : state?.phase === 'starting' ? t('It is starting')
  : state?.phase === 'waiting' ? t('It stopped by itself and is started again soon') : t('It is not running'));

function whoText({ door = null }: State): string {
  if (door === null) return t('Only this computer');
  return door.link === null ? t('It is open for others, but nobody would get through right now') : t('Others, with an invite or an account');
}
/** `isBad`: somebody should do something. */
export function lastBackup({ copies }: Pick<Place, 'copies'>, now = Date.now()): { text: string; isBad: boolean } {
  if (copies === null) return { text: t('Not known yet'), isBad: false };
  const last = copies.folders.flatMap(({ good }) => (good === null ? [] : [good.at])).sort().at(-1);
  if (last === undefined) return { text: t('There is none'), isBad: true };
  return { text: whenText(last, new Date(now)), isBad: now - Date.parse(last) > OLD_MS };
}
function freeSpace(folder: string): { text: string; isBad: boolean } | null {
  try {
    const { bavail, blocks, bsize } = statfsSync(folder);
    return { text: t('{free} of {all}', { free: sizeText(bavail * bsize), all: sizeText(blocks * bsize) }), isBad: bavail * bsize < LITTLE_BYTES };
  } catch { return null; }
}
/** The colour never says it alone. */
const marked = ({ text, isBad }: { text: string; isBad: boolean }, what: string): Html => h('span', {}, text, isBad ? h('span', { class: 'mark' }, what) : null);

/** What somebody wants to know first. Everything comes from the files of the program and from the disk; the server isn't asked. */
export function atOneLook(place: Place, state: State | null): Html {
  const { data } = place.settings;
  const space = freeSpace(data);
  return h('dl', {},
    state?.phase === 'running' ? [line(t('Running since'), whenText(state.at)), state.url ? line(t('Address on this computer'), state.url) : [], line(t('Who can come in'), whoText(state))] : [],
    line(t('Last good backup'), marked(lastBackup(place), t('Look at “Copies of your tables”'))),
    space === null ? [] : line(t('Free space'), marked(space, t('That is little'))),
    line(t('Version'), place.current ?? ''), line(t('Folder of your tables'), data));
}
