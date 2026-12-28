import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import { PASSWORD } from '../accounts/world.ts';
import { ask, house, when } from '../forms/house.ts';

/** What must look the same in English must not be told apart by its translation either. */
const LANGUAGES = [['en', 0], ['de', 1], ['fr', 2]] as const;
const h = await house();
const refusal = async (language: string, method: string, path: string, body?: unknown, cookie = ''): Promise<string> => {
  const answer = await fetch(`${h.running.url}/api/v1${path}`, {
    method, body: body === undefined ? null : JSON.stringify(body),
    headers: { origin: h.running.url, 'x-language': language, ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(cookie ? { cookie } : {}) },
  });
  return `${answer.status} ${await answer.text()}`;
};
const told = (status: number, code: string, message: string): string => `${status} ${JSON.stringify({ error: { code, message } })}`;

it('signing in: a wrong password, an unknown address and a suspended account', async () => {
  const words = ['Email address or password is wrong.', 'E-Mail-Adresse oder Passwort ist falsch.', 'L’adresse e-mail ou le mot de passe est incorrect.'];
  await h.person('mia', null);
  await h.person('ivo', null);
  h.db.prepare("UPDATE users SET status = 'suspended' WHERE email = 'ivo@example.com'").run();
  for (const [language, at] of LANGUAGES) {
    const tries = [['mia@example.com', 'something quite wrong'], ['nobody@example.com', PASSWORD], ['ivo@example.com', PASSWORD]];
    const answers = [];
    for (const [email, password] of tries) { answers.push(await refusal(language, 'POST', '/session', { email, password })); h.clock.ms += 20 * 60_000; }
    expect(new Set(answers), language).toEqual(new Set([told(401, 'notSignedIn', words[at] ?? '')]));
  }
});
it('a record that a rule hides, one in the trash, one of a closed base and one that never was', async () => {
  await h.signIn('ada');
  const tom = await h.person('tom', 'editor');
  await h.person('eve', null);
  await h.must('ada', 'PUT', `${h.inBase}/record-rules`, { principal: { type: 'user', id: tom }, tableId: h.tasks, records: when(h.name, 'is', 'Open to Tom') });
  const [seen, hidden, gone] = [await h.add(h.tasks, { [h.name]: 'Open to Tom' }), await h.add(h.tasks, { [h.name]: 'Only for Ada' }), await h.add(h.tasks, { [h.name]: 'Open to Tom' })];
  await h.must('ada', 'POST', `${h.records(h.tasks)}/delete`, { ids: [gone] });
  await h.signIn('tom');
  expect((await h.send('tom', 'GET', `${h.records(h.tasks)}/${seen}`)).status).toBe(200);
  const all = [];
  for (const [language] of LANGUAGES) {
    const answers = [];
    for (const id of [hidden, gone, newId('record')]) answers.push(await refusal(language, 'GET', `${h.records(h.tasks)}/${id}`, undefined, h.cookieOf('tom')));
    for (const id of [seen, hidden, newId('record')]) answers.push(await refusal(language, 'GET', `${h.records(h.tasks)}/${id}`, undefined, h.cookieOf('eve')));
    expect(new Set(answers.slice(0, 3)).size, language).toBe(1);
    expect(new Set(answers.slice(3)).size, language).toBe(1);
    all.push(answers[0]);
  }
  expect(new Set(all).size).toBe(LANGUAGES.length);
});
it('a link to a form that is switched off, deleted or never was', async () => {
  const words = ['This form is closed', 'Dieses Formular ist geschlossen', 'Ce formulaire est fermé'];
  await h.signIn('ada');
  const form = await h.form('view', [ask(h.name)]);
  const [off, gone] = [await h.publish(form), await h.publish(form)];
  await h.link(form, off.id, { isOn: false });
  await h.must('ada', 'DELETE', `${h.formOf(form)}/links/${gone.id}`);
  for (const [language, at] of LANGUAGES) {
    const answers = [];
    for (const secret of [off.secret, gone.secret, `sharetable_form_${'A'.repeat(43)}`]) {
      answers.push(await refusal(language, 'POST', '/forms/open', { secret }), await refusal(language, 'POST', '/forms/send', { secret, startedAt: '1.x', key: randomUUID(), values: { [h.name]: 'x' } }));
    }
    expect(new Set(answers), language).toEqual(new Set([told(404, 'notFound', words[at] ?? '')]));
  }
});
