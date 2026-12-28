import { describe, expect, it } from 'vitest';
import { newId, SCOPED_PERMISSIONS } from '@sharetable/shared';
import type { FilterGroup, Id } from '@sharetable/shared';
import { createWorld, everyone, is, signedIn, smallOffice } from './world.ts';

function setUp() {
  const asked: { filter: FilterGroup; userId: Id<'user'> }[] = [];
  const answers = { matches: false };
  const world = createWorld((_recordId, filter, { userId }) => { asked.push({ filter, userId }); return answers.matches; });
  const office = smallOffice(world);
  const [admin, person] = [world.user(), world.user()];
  world.grant(admin, office.app, 'owner');
  const grant = world.grant(person, office.app, 'viewer');
  const why = (target: Parameters<typeof world.service.explain>[2], by = admin) => world.service.explain(signedIn(by), person, target);
  return { world, ...office, admin, person, grant, why, asked, answers };
}

describe('explain', () => {
  it('lists every permission with the grant that decided', () => {
    const { app, grant, why } = setUp();
    const { permissions } = why(app);
    expect(Object.keys(permissions).sort()).toEqual([...SCOPED_PERMISSIONS].sort());
    expect(permissions['record.read']).toMatchObject({ allowed: true, reasons: [{ grantId: grant }] });
    expect(permissions['export']).toMatchObject({ allowed: false, reasons: [{ grantId: grant }] });
  });
  it('names the rule that decided about a field, or the role where that allows less', () => {
    const { world, name, salary, grant, why } = setUp();
    const rule = world.fieldRule(everyone, salary, 'hidden');
    expect(why({ fieldId: salary }).field).toMatchObject({ access: 'hidden', reasons: [{ level: 'field', grantId: rule }] });
    expect(why({ fieldId: name }).field).toMatchObject({ access: 'readOnly', reasons: [{ level: 'default' }, { grantId: grant }] });
  });
  it('names the other side of a link', () => {
    const { world, app, staff, person, why } = setUp();
    world.run("UPDATE role_grants SET role = 'editor' WHERE principal_id = ?", person);
    const tasks = world.table(app);
    const back = world.field(tasks, 'link', { tableId: staff.id, reverseFieldId: null, side: 'to', single: false });
    const link = world.field(staff, 'link', { tableId: tasks.id, reverseFieldId: back, side: 'from', single: false });
    expect(why({ fieldId: link }).field).toMatchObject({ access: 'editable' });
    world.fieldRule(everyone, back, 'readOnly');
    expect(why({ fieldId: link }).field).toEqual({ access: 'readOnly', reasons: [{ level: 'default', text: expect.any(String) }, { level: 'field', text: expect.stringContaining('other side') }] });
  });
  it('names the rules that decided about a record', () => {
    const { world, staff, name, person, why, asked, answers } = setUp();
    const record = world.record(staff);
    expect(why({ recordId: record }).record).toMatchObject({ allowed: true, reasons: [{ level: 'default' }] });
    const none = world.recordRule(everyone, staff, 'none');
    expect(why({ recordId: record }).record).toMatchObject({ allowed: false, reasons: [{ grantId: none }] });
    const filter = world.recordRule(person, staff, is(name, 'x'));
    expect(why({ recordId: record }).record?.allowed).toBe(false);
    expect(asked).toEqual([{ filter: is(name, 'x'), userId: person }]);
    answers.matches = true;
    expect(why({ recordId: record }).record).toMatchObject({ allowed: true, reasons: [{ grantId: filter }] });
    const all = world.recordRule(world.group(person), staff, 'all');
    expect(why({ recordId: record }).record).toMatchObject({ allowed: true, reasons: [{ grantId: all }] });
  });
  it('says when rules do not apply and when the account is not active', () => {
    const { world, app, staff, salary, person, why } = setUp();
    world.run("UPDATE role_grants SET role = 'owner' WHERE principal_id = ?", person);
    world.fieldRule(everyone, salary, 'hidden');
    world.recordRule(everyone, staff, 'none');
    expect(why({ fieldId: salary }).field).toMatchObject({ access: 'editable' });
    expect(why({ recordId: world.record(staff) }).record?.allowed).toBe(true);
    world.setStatus(person, 'suspended');
    expect(why(app).permissions['record.read']).toMatchObject({ allowed: false, reasons: [{ text: 'This account is not active' }] });
  });
  it('is only for people who manage access there; for others nothing exists', () => {
    const { world, app, staff, salary, person, admin, why } = setUp();
    expect(() => why(app, person)).toThrow('Not found');
    expect(() => why(world.workspace())).toThrow('Not found');
    expect(() => why({ fieldId: newId('field') })).toThrow('Not found');
    expect(() => world.service.explain(signedIn(admin), newId('user'), app)).toThrow('Not found');
    const record = world.record(staff);
    world.trash('record', record);
    expect(() => why({ recordId: record })).toThrow('Not found');
    world.trash('field', salary);
    expect(() => why({ fieldId: salary })).toThrow('Not found');
  });
});
