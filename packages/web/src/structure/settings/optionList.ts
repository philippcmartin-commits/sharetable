import { t } from '@sharetable/shared';
import type { Id, SelectOption } from '@sharetable/shared';
import { newId } from '../../api/newId.ts';
import { HUES } from '../../look/hues.ts';

export const MOST_OPTIONS = 2000;
export const LONGEST_NAME = 200;

/** The app gives new options their ID, because cells keep the ID and the server takes the whole list at once. */
export const newOptionId = (): Id<'option'> => newId('sel');
/** The colours one after the other, so neighbours differ. */
export const nextHue = (count: number): string => HUES[count % HUES.length]?.[0] ?? 'gray';
export const newOption = (count: number, name = ''): SelectOption => ({ id: newOptionId(), name, color: nextHue(count) });

const plain = (name: string): string => name.trim().toLowerCase();
/** One option per line. Empty lines, and names that are there already, are left out. */
export function optionsFromLines(text: string, there: readonly SelectOption[]): SelectOption[] {
  const known = new Set(there.map(({ name }) => plain(name)));
  const added: SelectOption[] = [];
  for (const line of text.split(/\r?\n/)) {
    const name = line.replace(/\t/g, ' ').trim().slice(0, LONGEST_NAME).trim();
    if (name === '' || known.has(plain(name)) || there.length + added.length >= MOST_OPTIONS) continue;
    known.add(plain(name));
    added.push(newOption(there.length + added.length, name));
  }
  return added;
}
/** `to`: the place it has afterwards. */
export function movedOption(options: readonly SelectOption[], from: number, to: number): SelectOption[] {
  const [moving] = options.slice(from, from + 1);
  const place = Math.max(0, Math.min(options.length - 1, to));
  return moving ? options.toSpliced(from, 1).toSpliced(place, 0, moving) : [...options];
}
/** The first option that can't be saved like this, and why. */
export function optionProblem(options: readonly SelectOption[]): { id: string; message: string } | null {
  const known = new Set<string>();
  for (const { id, name } of options) {
    if (plain(name) === '') return { id, message: t('An option has no name. Give it one or remove it.') };
    if (known.has(plain(name))) return { id, message: t('There are two options with the name "{name}". Rename or remove one.', { name: name.trim() }) };
    known.add(plain(name));
  }
  return null;
}
