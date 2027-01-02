import { describe, expect, it } from 'vitest';
import { keepingHolders } from '../../src/access/holders.ts';
import { powersOf } from '../../src/access/powers.ts';
import { createWorld, signedIn, smallOffice } from './world.ts';

/** Accounts that nobody has entered yet, and whether somebody has more than interfaces. */
function setUp() {
  const world = createWorld();
  const office = smallOffice(world);
  const [admin, other] = [world.user(), world.user()];
  const password = (hash: string) => { world.db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, other); };
  const without = (table: string) => () => { keepingHolders(world.store, () => { world.db.prepare(`DELETE FROM ${table} WHERE principal_id = ?`).run(admin); }); };
  return { ...office, world, admin, other, password, without, portal: world.interfaceIn(office.app), inside: () => powersOf(world.store, other).inside };
}

describe('an account that nobody can enter yet', () => {
  it('is not enough as the last one who manages people, nor as the last Owner', () => {
    const { world, ws, admin, other, password, without } = setUp();
    password('');
    for (const person of [admin, other]) { world.permit(person, null, 'users.manage'); world.grant(person, ws, 'owner'); }
    expect(without('separate_grants')).toThrow('At least one active person must keep this permission');
    expect(without('role_grants')).toThrow('A workspace needs at least one active Owner');
    password('x');
    expect(without('separate_grants')).not.toThrow();
    expect(without('role_grants')).not.toThrow();
  });
  it('is handed out only by somebody who may use the same secrets, if the account may use any', () => {
    const { world, app, admin, other, password } = setUp();
    password('');
    const maker = world.user();
    const group = world.group(other);
    world.permit(admin, null, 'users.manage');
    world.grant(admin, app, 'creator');
    const tooMuch = () => world.service.exceeds(signedIn(admin), [{ kind: 'account', userId: other, action: 'resetLink' }]).map(({ what }) => what);
    world.db.prepare("INSERT INTO secrets (id, base_id, name, value_encrypted, created_by, created_at, set_by, set_at, shared) VALUES ('sec1', ?1, 'KEY', 'x', ?2, 't', ?2, 't', 'chosen')").run(app.id, maker);
    world.db.prepare("INSERT INTO secret_shares (secret_id, group_id) VALUES ('sec1', ?)").run(group);
    world.grant(other, app, 'viewer');
    expect(tooMuch()).toEqual([]);
    world.grant(group, app, 'creator');
    for (const one of [admin, group]) world.permit(one, app, 'script.edit');
    world.db.prepare('DELETE FROM role_grants WHERE principal_id = ?').run(other);
    expect(tooMuch()).toEqual(['secret']);
    password('x');
    expect(tooMuch()).toEqual([]);
    password('');
    world.join(group, admin);
    expect(tooMuch()).toEqual([]);
    // Shared with the person alone.
    world.leave(group, admin);
    world.db.exec('DELETE FROM secret_shares');
    expect(tooMuch()).toEqual([]);
    world.db.prepare("INSERT INTO secret_shares (secret_id, user_id) VALUES ('sec1', ?)").run(other);
    expect(tooMuch()).toEqual(['secret']);
  });
});

describe('whether somebody has more than interfaces', () => {
  it('a role on an interface is none, and a permission for it neither', () => {
    const { world, portal, other, app, inside } = setUp();
    world.grant(other, portal, 'editor');
    world.permit(other, portal, 'export');
    world.permit(other, app, 'export');
    expect(inside()).toBe(false);
  });
  it('what a group gives counts, unless "No access" takes it back', () => {
    const { world, app, other, inside } = setUp();
    world.grant(world.group(other), app, 'viewer');
    expect(inside()).toBe(true);
    world.grant(other, app, 'none');
    expect(inside()).toBe(false);
  });
  it('managing people or settings counts', () => {
    const { world, other, inside } = setUp();
    world.permit(other, null, 'users.manage');
    expect(inside()).toBe(true);
  });
});
