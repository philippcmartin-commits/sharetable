import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { Step } from '@sharetable/shared';
import { PASSWORD } from '../accounts/world.ts';
import { cell, join, mailStep, say, studio } from '../automationMail/studio.ts';
import type { Studio } from '../automationMail/studio.ts';
import { ask } from '../forms/house.ts';

/** A form that strangers have a link to. Its first question decides who gets an email, its second one what is in it. */
let s: Studio;
let secret: string;
const NONE = { title: '', intro: '', thanks: '', sendLabel: '', again: true, mayPrefill: false };
beforeEach(async () => {
  s = await studio();
  const { office } = s;
  const { id } = await office.must('ada', 'POST', `${office.inBase}/tables/${office.tasks}/views`, { name: 'Form', config: { type: 'form', ...NONE, fields: [ask(office.name), ask(office.notes)] } });
  await office.must('ada', 'POST', '/session/confirm', { password: PASSWORD });
  secret = (await office.must('ada', 'POST', `${office.inBase}/forms/${id}/links`, { name: 'Fair' })).secret;
}, 30_000);
const thanks = (): Step => mailStep({ to: cell(s.office.name), subject: join('Thank you ', cell(s.office.notes)), text: join('You wrote: ', cell(s.office.notes)) });
async function stranger(name: string, notes: string): Promise<void> {
  const { office } = s;
  const post = async (path: string, body: object) => (await fetch(`${office.running.url}/api/v1${path}`, { method: 'POST', headers: { origin: office.running.url, 'content-type': 'application/json' }, body: JSON.stringify(body) })).json() as Promise<any>;
  const { startedAt } = await post('/forms/open', { secret });
  office.clock.ms += 20_000;
  await post('/forms/send', { secret, startedAt, key: randomUUID(), trap: '', values: { [office.name]: name, [office.notes]: notes } });
  await office.settled();
  await s.round();
}

describe('what a stranger writes into a form that sends an email', () => {
  it('adds no receiver, no header and no markup', async () => {
    await s.makes(thanks());
    await stranger('kim@example.com', '<img src=x onerror=1> [Pay here](https://evil.example) **now**\r\nBcc: lee@example.com');
    expect(s.fake.taken.map(({ to }) => to)).toEqual(['kim@example.com']);
    const [mail] = s.fake.taken;
    expect(mail?.data.split('\r\n\r\n')[0]).not.toMatch(/^bcc:/im);
    expect(mail?.html).not.toMatch(/<img|<a [^>]*evil|<strong>/i);
    for (const to of ['kim@example.com, lee@example.com', 'kim@example.com\r\nRCPT TO:<lee@example.com>', 'Kim <kim@example.com>, <lee@example.com>', 'kim@example.com> <lee@example.com']) await stranger(to, 'x');
    expect(s.fake.taken.filter(({ to }) => to.includes('lee'))).toEqual([]);
  });
  it('doesn’t use up the emails of all other automations', async () => {
    await s.settings({ mailsPerDay: 5 });
    await s.makes(thanks());
    for (let time = 0; time < 5; time += 1) await stranger(`kim${time}@example.com`, 'x');
    // Another automation, which no stranger can start.
    await s.makes(mailStep({ to: say('boss@example.com') }));
    await s.start({ [s.office.name]: 'no address' });
    expect(s.fake.taken.map(({ to }) => to)).toContain('boss@example.com');
    // Half of five, rounded up.
    expect(s.fake.taken.filter(({ to }) => to.startsWith('kim'))).toHaveLength(3);
  });
  it('doesn’t use them up through another automation either', async () => {
    await s.settings({ mailsPerDay: 4 });
    const { office } = s;
    await s.makes({ id: newId('step'), type: 'createRecord', tableId: office.tasks, fields: { [office.name]: say('made by the first') } } as Step);
    await s.makes(mailStep({ to: say('kim@example.com') }));
    for (let time = 0; time < 4; time += 1) await stranger('x', 'y');
    expect(s.fake.taken.length).toBeLessThanOrEqual(2);
    expect(s.fake.taken.length).toBeGreaterThan(0);
  });
});
