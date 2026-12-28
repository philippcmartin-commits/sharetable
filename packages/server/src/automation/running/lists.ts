import type { Field, Step } from '@sharetable/shared';
import { compareKeys, sortKey } from '../../data/cells/compare.ts';
import type { SortKey } from '../../data/cells/compare.ts';
import { shownField } from '../../data/cells/context.ts';
import { textKey } from '../../data/cells/textOrder.ts';
import { sortInTurns } from '../../data/query/turns.ts';
import type { Doing, Result } from './steps.ts';
import { contextOf, entriesOf, textOf } from './text.ts';
import { evaluate, fieldAtEnd, listOf, valueAt } from './values.ts';
import type { Scope } from './values.ts';

/** Like a view: blanks first, "9" before "10", options in the order of their field. Equal ones keep their order. */
export async function sortList(step: Extract<Step, { type: 'sortList' }>, doing: Doing): Promise<Result<'sortList'>> {
  const items = listOf(evaluate(step.list, doing.scope));
  doing.input = { list: items, by: step.by };
  const sorts = step.by.map(({ path, direction }) => {
    return { keys: keysOf(items.map((item) => valueAt(item, path, doing.scope)), fieldAtEnd(path, doing.scope.base), doing.scope), turned: direction === 'desc' ? -1 : 1 };
  });
  const places = await sortInTurns([...items.keys()], (a, b) => {
    for (const { keys, turned } of sorts) {
      const order = compareKeys(keys[a] ?? null, keys[b] ?? null);
      if (order !== 0) return order * turned;
    }
    return a - b;
  }, doing.turns);
  return { output: { items: places.map((place) => items[place]) } };
}

function keysOf(values: readonly unknown[], field: Field | undefined, { base }: Scope): SortKey[] {
  const source = field && shownField(field, contextOf(base));
  const firsts = values.map((value) => entriesOf(value)[0]);
  if (source?.type === 'singleSelect' || source?.type === 'multiSelect') {
    const keyOf = sortKey(source, contextOf(base));
    return firsts.map((one) => keyOf([typeof one === 'object' && one !== null && 'id' in one ? one.id : one] as Parameters<typeof keyOf>[0]));
  }
  // Numbers and texts can't be compared with each other, so one text makes all of them texts.
  const plain = firsts.every((one) => one === undefined || typeof one === 'number' || typeof one === 'boolean');
  return plain ? firsts.map((one) => (one === undefined ? null : Number(one))) : values.map((value) => textKey(textOf(value, undefined, base)));
}
