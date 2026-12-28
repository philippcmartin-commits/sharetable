import { describe, expect, it } from 'vitest';
import type { Id, RightsChange } from '@sharetable/shared';
import { createWorld, signedIn, smallOffice } from './world.ts';

/** A manager of users who is Editor in the base, someone they add to groups, and a workspace the manager knows nothing about. */
function setUp() {
  const world = createWorld();
  const { app } = smallOffice(world);
  const [manager, target] = [world.user(), world.user()];
  world.permit(manager, null, 'users.manage');
  world.grant(manager, app, 'editor');
  const puts = (groupIds: Id<'group'>[], userId = target) =>
    [...new Set(world.service.exceeds(signedIn(manager), { kind: 'membership', userId, groupIds }).map((one) => one.what))].sort();
  return { world, app, elsewhere: world.workspace(), manager, target, puts };
}

describe('joining groups', () => {
  it('joining is refused when it takes what the actor lacks, leaving another group at the same time stays free', () => {
    const { world, app, elsewhere, target, manager, puts } = setUp();
    const viewers = world.group();
    world.grant(viewers, app, 'viewer');
    world.grant(target, elsewhere, 'editor');
    expect(puts([viewers])).toEqual([]);
    const strangers = world.group();
    world.grant(strangers, elsewhere, 'none');
    expect(puts([strangers])).toEqual([]);
    world.grant(strangers, world.base(elsewhere), 'none');
    expect(puts([strangers])).toContain('record.update');
    const owners = world.group(target);
    world.grant(owners, app, 'owner');
    expect(puts([viewers])).toEqual([]);
    world.grant(target, world.store.place(app)!.path[0]!, 'owner');
    world.run('DELETE FROM group_members');
    expect(puts([viewers])).toContain('access.manage');
    expect(puts([viewers], manager)).toEqual([]);
  });
  it('several changes are answered with the first one that is too much', () => {
    const { world, elsewhere, target, manager } = setUp();
    const [free, strange] = [world.group(), world.group()];
    world.grant(strange, elsewhere, 'viewer');
    const join = (groupId: Id<'group'>, userId = target): RightsChange => ({ kind: 'membership', userId, groupIds: [groupId] });
    const ask = (...changes: RightsChange[]) => world.service.exceeds(signedIn(manager), changes).map((one) => one.userId);
    expect([ask(), ask(join(free), join(free, manager))]).toEqual([[], []]);
    expect(new Set(ask(join(free), join(strange), join(strange, manager)))).toEqual(new Set([target]));
  });
});
