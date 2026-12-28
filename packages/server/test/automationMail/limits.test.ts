import { describe, expect, it } from 'vitest';
import { cell, mailStep, say, studio } from './studio.ts';

const HOUR = 3_600_000;
describe('the limits of emails', () => {
  it('of receivers, in one email', async () => {
    const s = await studio();
    await s.settings({ mailReceivers: 2 });
    await s.makes(mailStep({ to: say('a@example.com, b@example.com'), cc: say('c@example.com') }));
    const { run } = await s.start({});
    expect(run).toMatchObject({ status: 'failed', steps: [{ error: 'This email would go to 3 receivers. The most is 2, which somebody who manages the settings can change.' }] });
    expect(s.fake.taken).toEqual([]);
  });
  it('of one automation in any 60 minutes, counting receivers', async () => {
    const s = await studio();
    await s.settings({ mailsPerAutomationPerHour: 3 });
    await s.makes(mailStep({ to: say('a@example.com, b@example.com') }));
    await s.start({});
    s.office.clock.ms += HOUR - 1000;
    expect((await s.start({})).run).toMatchObject({ status: 'failed', steps: [{ error: expect.stringContaining('This automation may send 3 emails in an hour') }] });
    expect(s.fake.taken).toHaveLength(2);
    s.office.clock.ms += 2000;
    expect((await s.start({})).run.status).toBe('succeeded');
  });
  it('of all together in any 24 hours, also over a restart', async () => {
    const s = await studio();
    await s.settings({ mailsPerDay: 1 });
    await s.makes(mailStep());
    await s.start({});
    await s.office.restart();
    const other = await s.start({});
    expect(other.run).toMatchObject({ status: 'failed', steps: [{ error: expect.stringContaining('All automations together may send 1 emails in a day') }] });
    s.office.clock.ms += 24 * HOUR + 1000;
    await s.office.signIn('ada');
    expect((await s.start({})).run.status).toBe('succeeded');
  });
  it('0 a day means none at all', async () => {
    const s = await studio();
    await s.settings({ mailsPerDay: 0 });
    await s.makes(mailStep());
    expect((await s.start({})).run.status).toBe('failed');
    expect(s.fake.taken).toEqual([]);
  });
  it('the protection against loops counts what one record has sent', async () => {
    const s = await studio();
    await s.settings({ maxRunsPerRecordPerMinute: 10, mailReceivers: 100 });
    const id = await s.office.automation({ type: 'recordUpdated', tableId: s.office.tasks, viewId: null, fieldIds: 'all' }, [mailStep({ to: say(Array.from({ length: 6 }, (_, index) => `p${index}@example.com`).join()) })]);
    const task = await s.office.add(s.office.tasks, {});
    for (const text of ['a', 'b', 'c', 'd']) { await s.office.change(task, { [s.office.name]: text }); await s.office.settled(); }
    await s.round();
    expect(await s.office.read(id)).toMatchObject({ state: 'pausedLoop', stateReason: expect.stringContaining('it sent 12 emails') });
    expect(s.fake.taken).toHaveLength(12);
  });
  it('an address from a formula in many records stops at the limit', async () => {
    const s = await studio();
    await s.settings({ mailsPerAutomationPerHour: 5 });
    await s.makes(mailStep({ to: cell(s.office.name) }));
    for (let index = 0; index < 8; index += 1) await s.office.add(s.office.tasks, { [s.office.name]: `p${index}@example.com` });
    await s.office.settled();
    await s.round();
    expect(s.fake.taken).toHaveLength(5);
  });
});
