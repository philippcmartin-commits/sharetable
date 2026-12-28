import { describe, expect, it } from 'vitest';
import { mailStep, studio } from '../automationMail/studio.ts';

const LATER = 2 * 60_000;
/** Ben publishes an automation that writes to strangers. The mail server says "later" once, and then takes everything. */
async function waiting() {
  const s = await studio({ fake: { answers: { MAIL: '451 4.3.0 Later' } } });
  const { office } = s;
  const ben = await office.person('ben', 'editor', { builds: true });
  const grant = await s.allow(ben, 'mail.send');
  await office.signIn('ben');
  const { id } = await office.must('ben', 'POST', office.all, { name: 'A', draft: { trigger: s.created, steps: [mailStep()] } });
  await office.must('ben', 'POST', `${office.all}/${id}/publish`, { andSwitchOn: true });
  await s.start({});
  expect(s.fake.taken).toEqual([]);
  return { s, office, ben, grant, async goesOn() { delete s.fake.answers['MAIL']; office.clock.ms += LATER; await s.round(); return s.fake.taken.map(({ to }) => to); } };
}

describe('emails of an automation that still wait', () => {
  it('go out when nothing changed', async () => { expect(await (await waiting()).goesOn()).toEqual(['kim@example.com']); });
  it('don’t go out after whoever published it lost the right to send emails', async () => {
    const { office, grant, goesOn } = await waiting();
    await office.must('ada', 'DELETE', `${office.inBase}/permissions/${grant.id}`);
    expect(await goesOn()).toEqual([]);
  });
  it('don’t go out after the account of whoever published it was suspended', async () => {
    const { office, ben, goesOn } = await waiting();
    await office.must('ada', 'PATCH', `/users/${ben}`, { suspended: true });
    expect(await goesOn()).toEqual([]);
  });
});
