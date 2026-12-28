import { phrase } from '@sharetable/shared';
import type { Said } from '@sharetable/shared';
import { dateUnitOf } from '../../../formula/functions/dateMath.ts';
import { joinsTexts, kindOf } from './kinds.ts';
import type { Kind } from './kinds.ts';
import { functionsHelp } from './ours.ts';
import { parse } from './parse.ts';
import type { Node } from './parse.ts';
import { unknownPiece } from './patterns.ts';
import { Untranslatable } from './tokens.ts';

interface Known {
  /** What a field of the same table holds. undefined: there is none with this ID. */ fieldKind(id: string): Kind | undefined;
  /** It works with `values` from linked records and knows no fields. */ isRollup: boolean;
}
type Translation = {
  formula: string; /** What people should know although it was taken over. */ notes: Said[];
  /** Its result depends on the time zone in which it is worked out. */ needsZone: boolean;
} | { refused: Said };

const ZONED: ReadonlySet<string> = new Set([
  'DATEADD', 'DATESTR', 'DATETIME_DIFF', 'DATETIME_FORMAT', 'DATETIME_PARSE', 'DAY', 'FROMNOW', 'HOUR', 'IS_SAME', 'MINUTE', 'MONTH', 'TIMESTR', 'TODAY', 'TONOW', 'WEEKDAY', 'WEEKNUM', 'WORKDAY', 'WORKDAY_DIFF', 'YEAR',
]);
/** Place of the argument that names a unit. */
const UNITS: Readonly<Record<string, number>> = { DATEADD: 2, DATETIME_DIFF: 2, IS_SAME: 2 };
const ESCAPED = /\\([\s\S])/g;
/** Those that mean the same in both languages. */
const SAME_ESCAPES = 'ntr"\'\\';
const NOTES = {
  comments: phrase('The remarks in the formula are gone, because formulas have none here'),
  recordId: 'RECORD_ID() gives the new IDs of the records, so addresses that are built with it no longer lead into the old base',
} as const;

/** One formula in our language, or why not. It reads the whole text first and then changes only the places that differ, so its lines stay as somebody wrote them. */
export function translate(source: string, known: Known): Translation {
  const edits: { start: number; end: number; text: string }[] = [];
  const notes = new Set<string>();
  let needsZone = false;
  const change = (start: number, end: number, text: string): void => { edits.push({ start, end, text }); };
  const insert = (at: number, text: string): void => { change(at, at, text); };
  const kind = (node: Node): Kind => kindOf(node, known.fieldKind);

  /** `isInSum`: + - * or / stands around it. */
  function visit(node: Node, isInSum: boolean): void {
    switch (node.kind) {
      case 'number': return;
      case 'text': change(node.start + 1, node.end - 1, node.value.replace(ESCAPED, (whole, next: string) => (SAME_ESCAPES.includes(next) ? whole : `\\${whole}`))); return;
      case 'field':
        if (known.isRollup) throw new Untranslatable(phrase('A rollup can only use the word “values” here, and this one names a field'));
        if (known.fieldKind(node.id) === undefined) throw new Untranslatable(phrase('It names a field that is not there'));
        return;
      case 'word':
        if (!known.isRollup || node.name.toLowerCase() !== 'values') throw new Untranslatable(phrase('Nobody knows what “{name}” means in it', { name: node.name }));
        return;
      case 'negative': visit(node.value, true); return;
      case 'brackets': visit(node.inside, false); return;
      case 'binary': visitBinary(node, isInSum); return;
      case 'call': visitCall(node);
    }
  }
  function visitBinary(node: Extract<Node, { kind: 'binary' }>, isInSum: boolean): void {
    const { operator, sign, left, right } = node;
    if (operator === '+' && joinsTexts(left, right, known.fieldKind)) {
      change(sign.start, sign.end, '&');
      if (isInSum) { insert(node.start, '('); insert(node.end, ')'); }
      // A plus inside of it that adds keeps its place, because ours adds before it joins.
      visit(left, false); visit(right, false);
      return;
    }
    if (operator === '=' || operator === '!=') compare(left, right);
    const isSum = '+-*/'.includes(operator);
    visit(left, isSum); visit(right, isSum);
  }
  /** There a ticked box is 1, and an empty number is 0. Here both are something of their own. */
  function compare(left: Node, right: Node): void {
    for (const [one, other] of [[left, right], [right, left]] as const) {
      const text = source.slice(other.start, other.end);
      if (kind(one) === 'checkbox' && kind(other) === 'number') {
        if (other.kind === 'number' && /^[01]$/.test(text)) change(other.start, other.end, text === '1' ? 'TRUE()' : 'FALSE()');
        else if (one.kind === 'binary') { insert(one.start, '('); insert(one.end, ') + 0'); } else insert(one.end, ' + 0');
        return;
      }
      const isNothing = kind(other) === 'blank' || (other.kind === 'number' && Number(text) === 0);
      if (kind(one) === 'number' && one.kind !== 'number' && isNothing) {
        // Whatever was added up is a number already.
        if (one.kind !== 'binary' && one.kind !== 'negative') insert(one.end, ' + 0');
        if (kind(other) === 'blank') change(other.start, other.end, '0');
        return;
      }
    }
  }
  function visitCall({ name, args }: Extract<Node, { kind: 'call' }>): void {
    const ours = functionsHelp.get(name);
    if (!ours || (ours.isAboutRecord && known.isRollup)) throw new Untranslatable(phrase('There is no function {name} here', { name }));
    if (args.length < ours.least || args.length > ours.most) throw new Untranslatable(wrongNumber(name, ours, args.length));
    if (ZONED.has(name)) needsZone = true;
    if (name === 'RECORD_ID') notes.add(NOTES.recordId);
    const literal = (index: number): string | null => { const arg = args[index]; return arg?.kind === 'text' ? arg.value : null; };
    if (name === 'DATETIME_FORMAT' || name === 'DATETIME_PARSE') {
      const piece = unknownPiece(literal(1) ?? '', name === 'DATETIME_FORMAT' ? 'write' : 'read');
      if (piece !== null) throw new Untranslatable(phrase('{name} does not know “{piece}” in a pattern here', { name, piece }));
    }
    const unit = name in UNITS ? literal(UNITS[name]!) : null;
    if (unit !== null && unit !== '' && dateUnitOf(unit) === null) throw new Untranslatable(phrase('{name} does not know the unit “{unit}” here', { name, unit: unit.slice(0, 40) }));
    const start = args[2];
    // Both count from 1, but there 0 is allowed and means the beginning too.
    if ((name === 'FIND' || name === 'SEARCH') && start?.kind === 'number' && Number(source.slice(start.start, start.end)) === 0) change(start.start, start.end, '1');
    for (const arg of args) visit(arg, false);
  }

  try {
    const { root, comments } = parse(source);
    visit(root, false);
    if (comments.length > 0) notes.add(NOTES.comments);
    for (const { start, end } of comments) change(start, end, ' ');
    return { formula: edited(source, edits).trim(), notes: [...notes], needsZone };
  } catch (error) {
    if (error instanceof Untranslatable) return { refused: error.said };
    throw error;
  }
}

function wrongNumber(name: string, { least, most }: { least: number; most: number }, number: number): Said {
  if (least === most) return phrase('{name} takes {least} values here, and this one has {number}', { name, least, number });
  if (most === Infinity) return phrase('{name} takes at least {least} values here, and this one has {number}', { name, least, number });
  return phrase('{name} takes {least} to {most} values here, and this one has {number}', { name, least, most, number });
}

/** Two at the same place are equal openings, or closings of which the inner one was asked for last. */
function edited(source: string, edits: readonly { start: number; end: number; text: string }[]): string {
  const ordered = edits.map((edit, index) => ({ ...edit, index })).sort((a, b) => a.start - b.start || a.end - b.end || b.index - a.index);
  let [text, at] = ['', 0];
  for (const edit of ordered) { text += source.slice(at, edit.start) + edit.text; at = edit.end; }
  return text + source.slice(at);
}
