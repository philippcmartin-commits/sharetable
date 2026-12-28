import type { BaseDescription, TableDescription } from '@sharetable/shared';
import type { ScriptStep } from '../../draft/scripts.ts';

export type Table = TableDescription;
/** What there is around the code: the base, and what the step gives and takes. */
export interface World { tables: readonly Table[]; inputs: readonly string[]; secrets: readonly string[]; outputs: readonly { name: string; type: string }[] }
export const worldOf = (base: Pick<BaseDescription, 'tables'>, step: Pick<ScriptStep, 'inputs' | 'secretNames' | 'outputs'>): World => ({
  tables: base.tables, inputs: Object.keys(step.inputs ?? {}), secrets: step.secretNames ?? [], outputs: step.outputs ?? [],
});

/** As the runner looks: the ID first, then the first one with exactly this name. */
export const findNamed = <T extends { id: string; name: string }>(all: readonly T[], asked: string): T | null => all.find(({ id }) => id === asked) ?? all.find(({ name }) => name === asked) ?? null;

const plain = (text: string): string => text.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '');
/** Letters to add, to take away, to change or to swap on the way from one text to the other. */
function distance(a: string, b: string): number {
  let before: number[] = [];
  let line = Array.from({ length: b.length + 1 }, (_, at) => at);
  for (let row = 1; row <= a.length; row += 1) {
    const next = [row];
    for (let at = 1; at <= b.length; at += 1) {
      const isSwapped = row > 1 && at > 1 && a[row - 1] === b[at - 2] && a[row - 2] === b[at - 1];
      next.push(Math.min((next[at - 1] ?? 0) + 1, (line[at] ?? 0) + 1, (line[at - 1] ?? 0) + (a[row - 1] === b[at - 1] ? 0 : 1), isSwapped ? (before[at - 2] ?? 0) + 1 : Infinity));
    }
    [before, line] = [line, next];
  }
  return line[b.length] ?? 0;
}
/** The name that was probably meant. null: none is close enough. */
export function closest(asked: string, names: readonly string[]): string | null {
  const wanted = plain(asked.slice(0, 100));
  if (wanted === '') return null;
  const near = names.flatMap((name) => {
    const other = plain(name.slice(0, 100));
    if (other === '') return [];
    const far = distance(wanted, other);
    // One name inside of the other is worth a hint, but less than a wrong letter.
    if (other.includes(wanted) || wanted.includes(other)) return [{ name, far: Math.min(far, 2) }];
    return far <= Math.max(1, Math.floor(wanted.length / 3)) ? [{ name, far }] : [];
  }).sort((a, b) => a.far - b.far);
  return near[0]?.name ?? null;
}
