import { Fragment } from 'react';
import type { ReactNode } from 'react';
import { speech, wordsFor } from '@sharetable/shared';

/** What stands in a place: `{name}`, or for `<link>these words</link>` a function that gets the words. */
type Part = ReactNode | ((words: ReactNode) => ReactNode);

/**
 * A sentence with something in it that isn't text, such as a link or a name in bold: `<Say text="Ask {who}, or <help>read more</help>." who={<b>Ada</b>} help={(words) => <a href="…">{words}</a>} />`.
 * The whole sentence stays together, because another language puts its parts in another order. `one`: the form for a `count` of one.
 */
export function Say({ text, one, count, ...parts }: { text: string; one?: string; count?: number } & Record<string, Part>) {
  return <>{pieces(wordsFor({ text, one, count }, speech()), { ...parts, ...(count === undefined ? {} : { count: new Intl.NumberFormat(speech().locale).format(count) }) })}</>;
}
function pieces(text: string, parts: Record<string, Part>): ReactNode[] {
  const all: ReactNode[] = [];
  let end = 0;
  for (const match of text.matchAll(/\{(\w+)\}|<(\w+)>(.*?)<\/\2>/gs)) {
    const [whole, place, tag, words = ''] = match;
    const name = place ?? tag ?? '';
    const part = Object.hasOwn(parts, name) ? parts[name] : undefined;
    if (part === undefined) continue;
    all.push(text.slice(end, match.index), <Fragment key={match.index}>{typeof part === 'function' ? part(pieces(words, parts)) : part}</Fragment>);
    end = match.index + whole.length;
  }
  return [...all, text.slice(end)];
}
