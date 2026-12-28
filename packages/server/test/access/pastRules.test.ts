import { describe, expect, it } from 'vitest';
import type { Actor, Door, Id } from '@sharetable/shared';
import { createWorld, everyone, listPage, signedIn, smallOffice, viewAs } from './world.ts';

const through = (pageId: Id<'page'>): Door => ({ via: 'page', pageId, draft: false });

describe('managing access is a way past the rules of a table only where the person could change them', () => {
  function protectedStaff() {
    const world = createWorld();
    const office = smallOffice(world);
    const { app, staff, name, salary, portal } = office;
    world.fieldRule(everyone, salary, 'hidden');
    world.recordRule(everyone, staff, 'none');
    const page = world.page(portal, listPage(staff.id, { fields: [{ fieldId: name }, { fieldId: salary }] }));
    const person = (...grants: [typeof app | typeof staff | typeof portal, 'owner' | 'editor' | 'viewer'][]) => { const id = world.user(); for (const [scope, role] of grants) world.grant(id, scope, role); return id; };
    const seen = (actor: Actor) => { const { fields, recordFilters } = world.service.table(actor, through(page), staff.id); return [fields.get(salary), recordFilters]; };
    return { world, ...office, page, person, seen };
  }
  it('not for an Owner of the interface, nor for an Owner of the base who is limited on the table', () => {
    const { app, staff, portal, person, seen } = protectedStaff();
    expect(seen(signedIn(person([portal, 'owner'])))).toEqual(['hidden', []]);
    expect(seen(signedIn(person([app, 'editor'], [portal, 'owner'])))).toEqual(['hidden', []]);
    expect(seen(signedIn(person([app, 'owner'], [staff, 'viewer'])))).toEqual(['hidden', []]);
    expect(seen(signedIn(person([app, 'viewer'], [staff, 'owner'])))).toEqual(['hidden', []]);
    expect(seen(signedIn(person([app, 'owner'])))).toEqual(['readOnly', null]);
    // Also with a small role on the interface itself: this person can open the rules in the base.
    expect(seen(signedIn(person([app, 'owner'], [portal, 'viewer'])))).toEqual(['readOnly', null]);
  });
  it('and linked records follow the same rule', () => {
    const { world, app, staff, name, portal, person } = protectedStaff();
    const jobs = world.table(app);
    const link = world.field(jobs, 'link', { tableId: staff.id, reverseFieldId: null, side: 'from', single: false });
    const page = world.page(portal, listPage(jobs.id, { fields: [{ fieldId: link }] }));
    world.fieldRule(everyone, name, 'hidden');
    const linked = (actor: Actor) => world.service.createGate(actor, through(page), 'app').asLinks(staff.id);
    expect(linked(signedIn(person([app, 'owner'], [staff, 'viewer'])))).toEqual({ recordFilters: [], nameReadable: false });
    expect(linked(signedIn(person([app, 'owner'])))).toEqual({ recordFilters: null, nameReadable: true });
    expect(linked(viewAs(person([app, 'owner'], [staff, 'viewer']), person([app, 'owner']), app.id))).toBeNull();
  });
  it('and nobody gets past them with the eyes of someone else, or hands on what they do not see', () => {
    const { world, app, staff, portal, person, seen } = protectedStaff();
    const [limited, admin, other] = [person([app, 'owner'], [staff, 'viewer']), person([app, 'owner']), world.user()];
    expect(seen(viewAs(limited, admin, app.id))).toEqual([undefined, []]);
    expect(seen(viewAs(admin, admin, app.id))).toEqual(['readOnly', null]);
    world.changes.grantRole(signedIn(limited), app, { principal: { type: 'user', id: other }, scope: portal, role: 'owner' });
    expect(seen(signedIn(other))).toEqual(['hidden', []]);
    // A rule of its own that opens the table: whoever is limited there can't pass it on through the interface either.
    const friends = world.group();
    world.recordRule(friends, staff, 'all');
    for (const role of ['viewer', 'owner'] as const) {
      expect(() => world.changes.grantRole(signedIn(limited), app, { principal: { type: 'group', id: friends }, scope: portal, role })).toThrow('rights that you do not have');
    }
    world.changes.grantRole(signedIn(admin), app, { principal: { type: 'group', id: friends }, scope: portal, role: 'viewer' });
  });
});
