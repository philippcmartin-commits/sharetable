import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { cell, mailStep, say, studio } from './studio.ts';

describe('an email goes out once', () => {
  it('also when the server ends before it was handed over', async () => {
    const s = await studio({ fake: { answers: { MAIL: '451 Later' } } });
    await s.makes(mailStep());
    await s.start({});
    expect(s.fake.taken).toHaveLength(0);
    delete s.fake.answers['MAIL'];
    await s.office.restart(() => { s.office.clock.ms += 3_600_000; });
    await s.round();
    await s.round();
    expect(s.fake.taken).toHaveLength(1);
    expect((await s.office.run((await s.office.runs())[0]!.id)).steps[0]?.mails).toMatchObject([{ state: 'sent' }]);
  });

  it('and not again when nobody knows whether it arrived', async () => {
    // It takes the text and never answers.
    const s = await studio({ fake: { answers: { end: null } }, start: { smtp: { takenMs: 50 } } });
    await s.makes(mailStep());
    await s.start({});
    const mails = async () => (await s.office.run((await s.office.runs())[0]!.id)).steps[0]?.mails;
    expect(await mails()).toMatchObject([{ state: 'unknown' }]);
    delete s.fake.answers['end'];
    s.office.clock.ms += 3_600_000;
    await s.round();
    expect([s.fake.taken, s.fake.commands.filter((one) => one === 'DATA')]).toEqual([[], ['DATA']]);
  });

  it('nor when the server ended in the middle of handing it over', async () => {
    const s = await studio({ fake: { answers: { end: null } } });
    await s.makes(mailStep());
    await s.office.add(s.office.tasks, {});
    await expect.poll(() => s.fake.commands.at(-1)).toBe('DATA');
    const left = () => s.office.db.prepare("SELECT * FROM mails WHERE kind = 'step'").get();
    await expect.poll(() => left()?.['handed_at']).toBeTruthy();
    const crashed = left();
    delete s.fake.answers['end'];
    // A stop in order still writes down how it ended. After a crash the row is as it was in this moment.
    await s.office.restart(() => {
      const db = new DatabaseSync(join(s.office.folder, 'sharetable.db'));
      db.prepare("UPDATE mails SET state = ?, handed_at = ?, next_try_at = ?, tries = ?, ended_at = ?, problem = ? WHERE kind = 'step'")
        .run(...(['state', 'handed_at', 'next_try_at', 'tries', 'ended_at', 'problem'] as const).map((name) => crashed?.[name] ?? null));
      db.close();
      s.office.clock.ms += 3_600_000;
    });
    await s.round();
    expect(s.fake.taken).toHaveLength(0);
    expect((await s.office.run((await s.office.runs())[0]!.id)).steps[0]?.mails).toMatchObject([{ state: 'unknown' }]);
  });

  it('one receiver whom the mail server refuses keeps it from no other', async () => {
    const s = await studio();
    await s.makes(mailStep({ to: say('kim@example.com, lee@example.com') }));
    s.fake.answers['RCPT'] = '550 No such person';
    await s.start({});
    delete s.fake.answers['RCPT'];
    const { run } = await s.start({});
    expect(run.steps[0]?.mails?.map(({ state }) => state)).toEqual(['sent', 'sent']);
    const [, first] = await s.office.runs();
    expect((await s.office.run(first!.id)).steps[0]?.mails?.map(({ state }) => state)).toEqual(['failed', 'failed']);
  });

  it('its text is gone from the queue once nobody waits for it', async () => {
    const s = await studio();
    await s.makes(mailStep({ text: cell(s.office.name) }));
    await s.start({ [s.office.name]: 'secret words' });
    expect(s.office.db.prepare('SELECT content FROM step_mails').all()).toEqual([{ content: null }]);
  });
});
