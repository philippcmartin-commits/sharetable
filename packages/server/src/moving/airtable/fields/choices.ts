import { FIELD_OPTIONS } from '@sharetable/shared';
import type { Id, SelectOption } from '@sharetable/shared';
import { idFor } from '../ids.ts';
import { listAt, textAt } from '../loose.ts';

const LONGEST_NAME = 200;
const MOST = 2000;
/** The ten colours there, each in five shades, as one of ours. */
const HUES: Readonly<Record<string, string>> = { blue: 'blue', cyan: 'teal', teal: 'teal', green: 'green', yellow: 'yellow', orange: 'orange', red: 'red', pink: 'pink', purple: 'purple', gray: 'gray' };
const hueOf = (color: string | undefined): string => HUES[/^[a-z]+/.exec(color ?? '')?.[0] ?? ''] ?? 'gray';

interface Choices { options: SelectOption[]; /** By the name there, which is what a cell has. */ ids: Map<string, Id<'option'>>; /** Names that had to change. */ renamed: string[] }
/** null: more than a field here can have. Two names that only differ in upper and lower case are one name here, so the second one gets a number. */
export function choicesOf(options: unknown): Choices | null {
  const [found, taken]: [Choices, Set<string>] = [{ options: [], ids: new Map(), renamed: [] }, new Set()];
  for (const choice of listAt(options, 'choices')) {
    const there = textAt(choice, 'name');
    if (there === undefined || found.ids.has(there)) continue;
    const wanted = there.trim().slice(0, LONGEST_NAME).trim() || 'Option'; // no text
    let name = wanted;
    for (let number = 2; taken.has(name.toLowerCase()); number += 1) name = `${wanted.slice(0, LONGEST_NAME - 10)} ${number}`;
    taken.add(name.toLowerCase());
    if (name !== there) found.renamed.push(there);
    const id = idFor('option', textAt(choice, 'id') ?? there);
    found.ids.set(there, id);
    found.options.push({ id, name, color: hueOf(textAt(choice, 'color')) });
  }
  return found.options.length <= MOST && FIELD_OPTIONS.singleSelect.safeParse({ options: found.options }).success ? found : null;
}
