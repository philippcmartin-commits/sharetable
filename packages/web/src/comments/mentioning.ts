import { mentionOf, withNames } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';

export interface Person { id: string; name: string }
/** `at`: where its "@" stands. Without: the name was chosen, but then changed or taken out. */
interface Meant extends Person { at?: number }
/** A text as it is written: with names, and who is meant by them. */
export interface Draft { text: string; people: readonly Meant[] }
const isLetter = (sign: string | undefined): boolean => sign !== undefined && /[\p{L}\p{N}]/u.test(sign);

/** The word behind an "@" right before the cursor. A name can have several words. null: nobody is being mentioned. */
export function wordAt(text: string, cursor: number): { from: number; word: string } | null {
  const found = /(?:^|[\s(])@([^\n@[\]]{0,40})$/u.exec(text.slice(0, cursor));
  return found ? { from: cursor - (found[1]?.length ?? 0) - 1, word: found[1] ?? '' } : null;
}
/** Names with the word at the beginning of one of their parts, those that begin with it first. */
export function peopleFor(people: readonly Person[], word: string): Person[] {
  const wanted = word.trim().toLowerCase();
  const rank = ({ name }: Person): number => { const lower = name.toLowerCase(); return lower.startsWith(wanted) ? 0 : lower.includes(` ${wanted}`) ? 1 : 2; };
  // After a name and a space nobody is looked for any more.
  if (word.endsWith(' ') && people.some(({ name }) => name.toLowerCase() === wanted)) return [];
  return people.filter((one) => rank(one) < 2).toSorted((a, b) => rank(a) - rank(b)).slice(0, 8);
}
/** The draft after somebody typed, pasted or deleted. `cursor`: where it stands now, right behind what is new. Names before it stay, those behind it move, and one that was touched means nobody any more. */
export function typed({ text: old, people }: Draft, text: string, cursor: number): Draft {
  const more = text.length - old.length;
  // Of the same letters twice in a row, the cursor knows which ones are new.
  let until = old.slice(Math.max(0, cursor - more)) === text.slice(cursor) ? cursor - more : old.length;
  const most = Math.min(until, until + more);
  let from = 0;
  while (from < most && old[from] === text[from]) from += 1;
  // After "undo" the cursor can be far behind the change.
  while (until > from && until + more > from && old[until - 1] === text[until - 1 + more]) until -= 1;
  return {
    text,
    people: people.map(({ at, ...person }) => {
      if (at === undefined || at + 1 + person.name.length <= from) return { ...person, ...(at === undefined ? {} : { at }) };
      return at >= until ? { ...person, at: at + more } : person;
    }),
  };
}
export function mention(draft: Draft, from: number, cursor: number, person: Person): { draft: Draft; cursor: number } {
  const before = `${draft.text.slice(0, from)}@${person.name} `;
  const { text, people } = typed(draft, before + draft.text.slice(cursor).replace(/^ /, ''), before.length);
  return { draft: { text, people: [...people, { ...person, at: from }] }, cursor: before.length };
}
/** What is left to send when `sent` has arrived: what was typed behind it in the meantime. If the text was changed in the middle, all of it. */
export function leftOf(now: Draft, sent: Draft): Draft {
  if (now.text === sent.text) return { text: '', people: [] };
  if (!now.text.startsWith(sent.text)) return now;
  return typed(now, now.text.slice(sent.text.length).trimStart(), 0);
}

/** What is sent: IDs for the names that were chosen. A name that was only typed counts if just one person with it was chosen. */
export function sent({ text, people }: Draft): string {
  const placed = new Map(people.flatMap((person) => (person.at === undefined ? [] : [[person.at, person] as const])));
  const byName = new Map<string, Set<string>>();
  for (const { id, name } of people) byName.set(name, new Set([...byName.get(name) ?? [], id]));
  // "@Ben Okoye" is not "@Ben" with something behind it.
  const names = [...byName.keys()].toSorted((a, b) => b.length - a.length);
  let [result, at] = ['', 0];
  while (at < text.length) {
    const isHere = (name: string): boolean => text.startsWith(name, at + 1) && !isLetter(text[at + 1 + name.length]);
    const chosen = placed.get(at);
    const name = text[at] !== '@' ? undefined : chosen && isHere(chosen.name) ? chosen.name : isLetter(text[at - 1]) ? undefined : names.find(isHere);
    if (name === undefined) { result += text[at]; at += 1; continue; }
    const [only, second] = byName.get(name) ?? [];
    const id = chosen?.name === name ? chosen.id : second === undefined ? only : undefined;
    result += id === undefined ? `@${name}` : mentionOf(id as Id<'user'>);
    at += name.length + 1;
  }
  return result;
}
/** To change a comment. Somebody the reader doesn't know keeps the ID, so the mention isn't lost. */
export function draftOf(text: string, mentions: readonly Person[]): Draft {
  const known = new Map(mentions.map((one) => [one.id, one]));
  const people: Meant[] = [];
  let moved = 0;
  return {
    text: text.replace(/@\[usr[A-Za-z0-9]{14}\]/g, (mark, offset: number) => {
      const shown = withNames(mark, (id) => { const person = known.get(id); if (person) people.push({ ...person, at: offset + moved }); return person?.name ?? `[${id}]`; });
      moved += shown.length - mark.length;
      return shown;
    }),
    people,
  };
}
