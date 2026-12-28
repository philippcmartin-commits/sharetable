import { phrase } from '@sharetable/shared';
import type { ResultFormat, Said } from '@sharetable/shared';
import { translate } from '../formulas/translate.ts';
import type { Kind } from '../formulas/kinds.ts';
import { idFor } from '../ids.ts';
import { at, textAt } from '../loose.ts';
import type { FieldThere } from '../schema.ts';
import { resultFormatOf, zoneOf } from './looks.ts';

type ComputedPlan = { type: 'formula' | 'rollup' | 'lookup' | 'count'; options: object; notes: Said[] } | { refused: Said };

const BROKEN = phrase('It was broken there already');
/** Everything that is worked out. `isLink`: whether a field of this table is a link that comes along. */
export function computedOf(field: FieldThere, around: { fieldKind(id: string): Kind | undefined; isLink(id: string): boolean; /** Of the new base. */ timeZone: string }): ComputedPlan {
  const { options, type } = field;
  if (at(options, 'isValid') === false) return { refused: BROKEN };
  if (type === 'formula') return ofFormula(options, around);
  const [link, target] = [textAt(options, 'recordLinkFieldId'), textAt(options, 'fieldIdInLinkedTable')];
  if (link === undefined || !around.isLink(link)) return { refused: phrase('It goes over a link that doesn’t come along') };
  const over = { linkFieldId: idFor('field', link), filter: null };
  if (type === 'count') return { type: 'count', options: over, notes: [] };
  if (target === undefined) return { refused: phrase('Airtable doesn’t say which field it shows') };
  const both = { ...over, targetFieldId: idFor('field', target) };
  if (type !== 'rollup') return { type: 'lookup', options: both, notes: [] };
  const formula = textAt(options, 'formula');
  if (formula === undefined) return { refused: phrase('Airtable doesn’t say how this rollup is worked out') };
  const translated = translate(formula, { fieldKind: () => undefined, isRollup: true });
  if ('refused' in translated) return translated;
  return { type: 'rollup', options: { ...both, formula: translated.formula, ...shownAs(options, translated.needsZone, around.timeZone) }, notes: translated.notes };
}

function ofFormula(options: unknown, { fieldKind, timeZone }: { fieldKind(id: string): Kind | undefined; timeZone: string }): ComputedPlan {
  const formula = textAt(options, 'formula');
  if (formula === undefined) return { refused: phrase('Airtable doesn’t say what the formula is') };
  const translated = translate(formula, { fieldKind, isRollup: false });
  if ('refused' in translated) return translated;
  const [shown, zone] = [shownAs(options, translated.needsZone, timeZone), zoneOf(at(options, 'result', 'options'))];
  const notes = [...translated.notes];
  if (textAt(options, 'result', 'type') === 'dateTime' && translated.needsZone && zone !== 'UTC') notes.push(phrase('Times are worked out in UTC as before, and are now shown in UTC, too'));
  return { type: 'formula', options: { formula: translated.formula, ...shown }, notes };
}
/** Everything there is worked out in UTC. Where that makes no difference, a time is shown in the zone that was chosen for it. */
function shownAs(options: unknown, needsZone: boolean, baseZone: string): { timeZone: string; format: ResultFormat | null } {
  return { timeZone: needsZone ? 'UTC' : zoneOf(at(options, 'result', 'options')) ?? baseZone, format: resultFormatOf(at(options, 'result')) };
}
