import { fieldsInFilter } from '@sharetable/shared';
import type { FilterGroup } from '@sharetable/shared';
import type { FieldId } from './uses.ts';

/** What some settings do with each field they name. */
export class Roles<R extends string> {
  readonly #all = new Map<FieldId, Set<R>>();
  add(role: R, ...ids: readonly (FieldId | null | undefined)[]): this {
    for (const id of ids) {
      if (!id) continue;
      const roles = this.#all.get(id);
      if (roles) roles.add(role); else this.#all.set(id, new Set([role]));
    }
    return this;
  }
  filter(role: R, group: FilterGroup | null | undefined): this { return group ? this.add(role, ...fieldsInFilter(group)) : this; }
  /** Leaves out one that says nothing beside another. */
  drop(role: R, beside: (others: ReadonlySet<R>) => boolean): this {
    for (const roles of this.#all.values()) if (roles.has(role) && roles.size > 1 && beside(roles)) roles.delete(role);
    return this;
  }
  of(id: FieldId): R[] { return [...this.#all.get(id) ?? []]; }
}

/** What the person is told of it, and whether there is more. `told` comes from the settings as this person gets them. */
export function toldOf<R extends string>(all: readonly R[], told: readonly R[]): { roles: R[]; isCut: boolean } {
  const roles = all.filter((role) => told.includes(role));
  return { roles, isCut: roles.length < all.length };
}
