import type { BaseDescription, FieldDescription, TableDescription } from '@sharetable/shared';

/** Where a field on the screen belongs: the base, or what a page of an interface shows of it (`../api/door.ts`). */
export interface Home { base: BaseDescription; table: TableDescription }
const homes = new WeakMap<FieldDescription, Home>();
const newest = new Map<string, BaseDescription>();

/** Whoever gets a description from the server, or makes one for a page, says so here. */
export function settle(base: BaseDescription): void {
  newest.set(base.id, base);
  for (const table of base.tables) for (const field of table.fields) homes.set(field, { base, table });
}
/**
 * For editors and buttons, which only get a field. The same field can be on the screen through two doors with other rights, so it is asked by the
 * object and not by its ID. null: nobody has said where it belongs, and then there is nothing to choose from and nothing to click.
 */
export const homeOf = (field: FieldDescription): Home | null => homes.get(field) ?? null;
/** The last description under this ID. */
export const describedAs = (baseId: string): BaseDescription | null => newest.get(baseId) ?? null;
export const forgetHomes = (): void => { newest.clear(); };
