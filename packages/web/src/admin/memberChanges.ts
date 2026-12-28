import type { Id } from '@sharetable/shared';

interface MemberChanges { add: Id<'user'>[]; remove: Id<'user'>[] }
/** Only who was ticked or unticked here. Somebody else may have changed the group meanwhile, and that stays. */
export const memberChanges = (before: readonly Id<'user'>[], picked: ReadonlySet<Id<'user'>>): MemberChanges => ({
  add: [...picked].filter((id) => !before.includes(id)), remove: before.filter((id) => !picked.has(id)),
});
