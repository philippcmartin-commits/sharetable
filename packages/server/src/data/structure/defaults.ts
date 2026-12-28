import { AppError, phrase, t, takesDefault, takesMaker, takesNow } from '@sharetable/shared';
import type { Field, FieldDefault, Id, Said } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { recast } from '../cells/recast.ts';
import { validateCell } from '../cells/validate.ts';
import type { Gate } from '../gate.ts';
import type { BaseSchema } from '../memory/schema.ts';
import type { Stage } from '../memory/stage.ts';
import { prepared } from '../memory/statements.ts';
import { standingDefault } from '../records/defaults.ts';
import { Sight } from '../records/sight.ts';
import { isKnownPerson, textLookups } from '../records/textLookups.ts';

/** Every new record gets it, also those that strangers make through a form. */
const LONGEST_TEXT = 10_000;
const refuse = (message: Said, ...path: string[]): never => { throw new AppError('invalidValue', message, { path: ['default', ...path] }); };
export const isSameDefault = (one: FieldDefault | null | undefined, other: FieldDefault | null | undefined): boolean => JSON.stringify(one ?? null) === JSON.stringify(other ?? null);
const peopleIn = (one: FieldDefault | undefined): string[] => (one?.is === 'value' ? [one.value].flat().map(String) : []);

/** A default value as it is stored, or an error that says why it can't be one. null: none. An empty value is none either. */
export function settleDefault(field: Field, wanted: FieldDefault | null, mayName: (id: Id<'user'>) => boolean): FieldDefault | null {
  if (!wanted) return null;
  if (!takesDefault(field.type)) return refuse(phrase('This type of field has no default value'));
  if (wanted.is === 'now') return takesNow(field.type) ? wanted : refuse(phrase('Only a date can begin with the time the record is made'), 'is');
  if (wanted.is === 'maker') return takesMaker(field.type) ? wanted : refuse(phrase('Only a field for people can begin with whoever makes the record'), 'is');
  try {
    const value = validateCell(field, wanted.value);
    if (value === null) return null;
    if (typeof value === 'string' && value.length > LONGEST_TEXT) throw new AppError('invalidValue', phrase('A default value has at most {most} characters', { most: String(LONGEST_TEXT) }));
    if (takesMaker(field.type) && !([value].flat() as Id<'user'>[]).every(mayName)) throw new AppError('notFound', 'This person does not exist');
    return { is: 'value', value };
  } catch (error) {
    if (error instanceof AppError) throw new AppError(error.code, error.said, { path: ['default', 'value'] });
    throw error;
  }
}
/** The people whom somebody can name here, and those who are in it already. */
export function namesFor(db: Database, gate: Gate, schema: BaseSchema, before?: FieldDefault): (id: Id<'user'>) => boolean {
  const there = new Set(peopleIn(before));
  return (id) => there.has(id) || isKnownPerson({ db, schema }, gate, id);
}

/** What becomes of the default when type or options change and the request says nothing about it. `stage` still has the old field. */
export function carriedDefault(stage: Stage, gate: Gate, from: Field, to: Field, stored: FieldDefault): { next: FieldDefault | null; lost: boolean } {
  const gone = { next: null, lost: true };
  if (stored.is === 'now') return takesNow(to.type) ? { next: stored, lost: false } : gone;
  if (stored.is === 'maker') return takesMaker(to.type) ? { next: stored, lost: false } : gone;
  if (!takesDefault(to.type)) return gone;
  const cell = validateCell(from, stored.value);
  if (from.type !== to.type) {
    const { cell: next, problem, newOptions } = recast(from, to, cell, stage.context, textLookups(stage, gate, new Sight(stage, gate)));
    return next === null || problem !== undefined || newOptions ? gone : { next: { is: 'value', value: next }, lost: false };
  }
  if (to.type === 'multiSelect') {
    const [all, there] = [cell as string[], new Set<string>(to.options.options.map(({ id }) => id))];
    const left = all.filter((id) => there.has(id));
    return { next: left.length > 0 ? { is: 'value', value: left } : null, lost: left.length < all.length };
  }
  try { return { next: { is: 'value', value: validateCell(to, cell) }, lost: false }; } catch (error) {
    if (error instanceof AppError) return gone;
    throw error;
  }
}
export const lostWarning = (next: FieldDefault | null): string => (next
  ? t('A part of the default value does not fit any more. New records begin with the rest.') : t('The default value does not fit any more. New records begin without a value in this field.'));

export const writeDefault = (db: Database, id: Id<'field'>, next: FieldDefault | null): void => {
  prepared(db, 'UPDATE fields SET default_value = ? WHERE id = ?').run(next && JSON.stringify(next), id);
};
/** Only for people who could change it, and not through a page. For everybody else it would tell what others write into their records. */
export function toldDefault(db: Database, gate: Gate, schema: BaseSchema, field: Field): FieldDefault | undefined {
  return gate.door.via === 'base' && gate.table(field.tableId).permissions.has('schema.manage') ? standingDefault(db, field, schema.defaults.get(field.id)) : undefined;
}
