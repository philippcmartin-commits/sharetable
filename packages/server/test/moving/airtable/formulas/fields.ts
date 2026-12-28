import { spoken } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import type { Kind } from '../../../../src/moving/airtable/formulas/kinds.ts';
import { translate } from '../../../../src/moving/airtable/formulas/translate.ts';

const KINDS = {
  Name: 'text', Notes: 'text', Price: 'number', Count: 'number', Done: 'checkbox', Due: 'date', Start: 'date', Tags: 'list', Mixed: 'other',
} as const satisfies Record<string, Kind>;
export type Name = keyof typeof KINDS;
export const idOf = (name: string): Id<'field'> => `fld${name.padEnd(14, '0')}`;
export const names = Object.keys(KINDS) as Name[];
const kinds = new Map<string, Kind>(names.map((name) => [idOf(name), KINDS[name]]));
/** Formulas in tests have names instead of IDs. */
export const withIds = (formula: string): string => formula.replace(/\{(\w+)\}/g, (_, name: string) => `{${idOf(name)}}`);
export const withNames = (formula: string): string => formula.replace(/\{fld(\w{14})\}/g, (_, id: string) => `{${id.replace(/0+$/, '')}}`);
/** The formula here, or "✗ " and why not. */
export function translated(formula: string, isRollup = false): string {
  const result = translate(withIds(formula), { fieldKind: (id) => kinds.get(id), isRollup });
  return 'refused' in result ? `✗ ${spoken(result.refused)}` : withNames(result.formula);
}
