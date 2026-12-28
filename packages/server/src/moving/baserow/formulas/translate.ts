import { phrase } from '@sharetable/shared';
import { FUNCTIONS, quoted } from './functions.ts';
import type { Kind, Part } from './functions.ts';
import { Untranslatable, parse } from './parse.ts';
import type { Expression } from './parse.ts';

/** What the names in a formula mean. Both throw `Untranslatable` if there is no such field here, or it is another thing here than there. */
interface Names { field(name: string): { id: string; kind: Kind }; /** A field here that has the values of that field behind that link. null: none does. */ lookup(link: string, name: string): string | null }
/** A sum over a link is a field type of its own here. */
type Translated = { type: 'formula'; formula: string } | { type: 'rollup'; link: string; target: string; formula: string } | { type: 'lookup'; link: string; target: string };

/** Sums that a rollup can do, by their name in Baserow. */
export const SUMS: Readonly<Record<string, string>> = { sum: 'SUM(values)', avg: 'AVERAGE(values)', min: 'MIN(values)', max: 'MAX(values)', count: 'COUNTA(values)' };

/** A formula of Baserow in our language, with the IDs that `names` gives. Throws `Untranslatable` with the reason. */
export function translate(source: string, names: Names): Translated {
  const expression = parse(source);
  if (expression.kind === 'lookup') return { type: 'lookup', link: expression.link, target: expression.name };
  if (expression.kind === 'call' && Object.hasOwn(SUMS, expression.name)) {
    const [only] = expression.args;
    if (expression.args.length === 1 && only?.kind === 'lookup') return { type: 'rollup', link: only.link, target: only.name, formula: SUMS[expression.name]! };
  }
  const { kind, text } = partOf(expression, names);
  if (kind === 'interval') throw new Untranslatable(phrase('Its result is a period of time'));
  return { type: 'formula', formula: text };
}

function partOf(expression: Expression, names: Names): Part {
  switch (expression.kind) {
    case 'number': return { kind: 'number', text: expression.text };
    case 'text': return { kind: 'text', text: quoted(expression.value), literal: expression.value };
    case 'boolean': return { kind: 'boolean', text: expression.value ? 'TRUE()' : 'FALSE()' };
    case 'field': { const { id, kind } = names.field(expression.name); return { kind, text: `{${id}}` }; }
    case 'lookup': {
      const id = names.lookup(expression.link, expression.name);
      if (id === null) throw new Untranslatable(phrase('It reads another table itself. Here that needs a field of its own, a lookup'));
      return { kind: 'list', text: `{${id}}` };
    }
    case 'call': {
      const known = Object.hasOwn(FUNCTIONS, expression.name) ? FUNCTIONS[expression.name]! : null;
      if (!known) throw new Untranslatable(phrase('There is no counterpart for “{name}” here', { name: expression.name.slice(0, 60) }));
      const [least, most] = known.args;
      if (expression.args.length < least || expression.args.length > most) throw new Untranslatable(phrase('“{name}” has another number of values than we know', { name: expression.name }));
      const args = expression.args.map((one) => partOf(one, names));
      if (args.some(({ kind }) => kind === 'interval') && expression.name !== 'add' && expression.name !== 'minus') throw new Untranslatable(phrase('It uses a period of time for something else than moving a date'));
      return known.to(args);
    }
  }
}
