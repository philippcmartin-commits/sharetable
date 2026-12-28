import type { FieldDescription, Id } from '@sharetable/shared';
import { itemOf, shapeOfField } from './shapes.ts';
import type { Base, Shape } from './shapes.ts';

/** What a setting takes. `record`: one record of this table (null: not chosen yet). `list`: something to go through. `any`: whatever there is. */
export type Target = { takes: 'field'; field: FieldDescription } | { takes: 'record'; tableId: Id<'table'> | null } | { takes: 'list' } | { takes: 'any' }
  /** A text in which values become text. */ | { takes: 'text' } | { takes: 'people' } | /** Email addresses and people. */ { takes: 'receivers' };

/** Kinds that turn into each other without a loss when a cell is written or compared. */
const ALIKE: Readonly<Record<string, readonly Shape['is'][]>> = {
  number: ['number'], yesNo: ['yesNo'], day: ['day', 'moment'], moment: ['moment', 'day'], option: ['option', 'text'], person: ['person'], file: ['file'], record: ['record'],
};
/** Whether this kind of value belongs here. What doesn't can still be chosen, because a text can be a number or a name as well. */
export function fits(shape: Shape, target: Target, base: Base): boolean {
  const one = itemOf(shape);
  switch (target.takes) {
    case 'any': return true;
    case 'list': return shape.is === 'list';
    case 'text': return isWritable(one);
    case 'people': return one.is === 'person';
    case 'receivers': return one.is === 'person' || one.is === 'text';
    case 'record': return shape.is === 'record' && (target.tableId === null || shape.tableId === target.tableId);
    case 'field': {
      const wanted = itemOf(shapeOfField(target.field, base));
      if (wanted.is === 'text') return isWritable(one);
      if (shape.is === 'list' && !takesMany(target.field)) return false;
      if (wanted.is === 'record') return one.is === 'record' && one.tableId === wanted.tableId;
      return ALIKE[wanted.is]?.includes(one.is) ?? true;
    }
  }
}
const isWritable = (one: Shape): boolean => one.is !== 'file' && !(one.is === 'record' && one.has === 'all');
export const takesMany = (field: FieldDescription): boolean => field.type === 'multiSelect' || field.type === 'multiUser' || field.type === 'attachment' || (field.type === 'link'
  && !field.options.single);
/** A record goes into a link field and into "which record" by its ID, not with all its cells. */
export const wantsId = (target: Target): boolean => target.takes === 'record' || (target.takes === 'field' && target.field.type === 'link');
