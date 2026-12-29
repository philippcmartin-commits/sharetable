import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Id, Look } from '@toastable/shared';
import { newId } from '@toastable/shared';
import { PASSWORD } from '../accounts/world.ts';
import { refused } from '../automationApi/office.ts';
import { SECRET_WORD, ask, house, when } from '../forms/house.ts';
import type { House } from '../forms/house.ts';
import { shop } from '../viewLinks/shop.ts';
import type { Shop } from '../viewLinks/shop.ts';
import { png, sentPicture } from './picture.ts';

const ALL = { match: 'all' as const, items: [] };
const MINUTE = 60_000;
async function fetched(url: string, address: string) {
  const answer = await fetch(new URL(address, url));
  return { status: answer.status, bytes: Buffer.from(await answer.arrayBuffer()), headers: answer.headers };
}

describe('the look of a form by link', () => {
  let h: House;
  beforeAll(async () => { h = await house(); }, 60_000);
  afterAll(async () => { await h.running.stop(); });
  const picture = async (colour: number[] = [1, 2, 3]): Promise<Id<'picture'>> => (await h.must('ada', 'POST', `${h.inBase}/pictures?place=${h.tasks}`, sentPicture(png(2, 2, colour)))).id;
  const get = (address: string) => fetched(h.running.url, address);

  it('is the one it was published with, and its pictures come by an address that is good for minutes', async () => {
    const [old, fresh] = [await picture([9, 9, 9]), await picture([200, 0, 0])];
    const look: Look = { accent: '#aa3300', logo: old, banner: old, background: 'soft', corners: 'round', scheme: 'light', width: 'wide', logoPlace: 'middle' };
    const form = await h.form('view', [ask(h.name)], { look });
    const { id, secret } = await h.publish(form);
    await h.change(form, [ask(h.name)], { look: { accent: '#000000', logo: fresh } });
    const { body, text } = await h.open(secret);
    expect(body.look).toEqual({ accent: '#aa3300', background: 'soft', corners: 'round', scheme: 'light', width: 'wide', logoPlace: 'middle', logo: expect.stringContaining('/api/v1/forms/pictures/'), banner: body.look.logo });
    expect(text).not.toContain(SECRET_WORD);
    expect(text).not.toContain(h.base);
    const answer = await get(body.look.logo);
    expect([answer.status, answer.bytes.equals(png(2, 2, [9, 9, 9])), answer.headers.get('content-type')]).toEqual([200, true, 'image/png']);
    // Neither another picture of the base with the same signature, nor a changed end.
    expect((await get(body.look.logo.replace(old, fresh))).status).toBe(404);
    expect((await get(body.look.logo.replace(/until=\d+/, `until=${h.clock.ms + 5 * MINUTE}`))).status).toBe(404);
    h.clock.ms += 21 * MINUTE;
    expect((await get(body.look.logo)).status).toBe(404);

    const { look: now } = (await h.open(secret)).body;
    await h.signIn('ada');
    await h.link(form, id, { isOn: false });
    expect((await get(now.logo)).status).toBe(404);
    await h.must('ada', 'POST', '/session/confirm', { password: PASSWORD });
    await h.link(form, id, { isOn: true });
    expect((await get(now.logo)).status).toBe(200);
  });
  it('is left out where there is none, and members get plain addresses', async () => {
    const plain = await h.form('view', [ask(h.name)]);
    expect((await h.open((await h.publish(plain)).secret)).body).not.toHaveProperty('look');
    const logo = await picture();
    const form = await h.form('page', [ask(h.name)], { look: { logo } });
    const { look } = await h.must('ada', 'GET', h.formOf(form));
    expect(look).toEqual({ logo: `/api/v1${h.inBase}/pictures/${logo}` });
  });

  describe('records to choose', () => {
    const names = ['Twin', 'Twin'];
    beforeAll(async () => { for (const [index, name] of names.entries()) await h.makeProject(name, `Street ${index + 1}`); });
    const shows = (kind: 'view' | 'page', more = {}) => h.form(kind, [ask(h.project, { linkChoices: ALL, linkShows: h.stage, ...more })]);
    const beside = ({ body }: { body: { choices: { name: string; beside?: string }[] } }) => body.choices.map((one) => [one.name, one.beside]);

    it('can be all of the table, with a second field that tells apart what has the same name', async () => {
      const form = await shows('view');
      const { secret } = await h.publish(form);
      expect(beside(await h.search(secret, h.project, 'twin')).sort()).toEqual([['Twin', 'Street 1'], ['Twin', 'Street 2']]);
      expect(beside(await h.send('ada', 'POST', `${h.formOf(form)}/choices`, { fieldId: h.project, search: 'twin' })).sort()).toEqual([['Twin', 'Street 1'], ['Twin', 'Street 2']]);
      // Finding goes by the name alone.
      expect((await h.search(secret, h.project, 'street')).body.choices).toEqual([]);
      const [chosen] = (await h.search(secret, h.project, 'twin')).body.choices;
      expect((await h.fill(secret, { [h.project]: [chosen.id] })).status).toBe(200);
    });
    it('say nothing beside the name without that field', async () => {
      const { secret } = await h.publish(await h.form('view', [ask(h.project, { linkChoices: ALL })]));
      expect(beside(await h.search(secret, h.project, 'twin'))).toEqual([['Twin', undefined], ['Twin', undefined]]);
    });
    it('do not show a field that a rule hides from somebody, by link or on a page', async () => {
      const [form, page] = [await shows('view'), await shows('page')];
      const { secret } = await h.publish(form);
      const bea = await h.person('bea', 'editor');
      h.guest(await h.person('gus', null), 'editor');
      const onPage = (who: string) => h.send(who, 'POST', `${h.formOf(page)}/choices`, { fieldId: h.project, search: 'twin' });
      expect(beside(await onPage('gus'))[0]?.[1]).toMatch(/^Street/);
      await h.must('ada', 'PUT', `${h.inBase}/field-rules`, { principal: { type: 'user', id: bea }, fieldId: h.stage, access: 'hidden' });
      expect(beside(await h.search(secret, h.project, 'twin'))).toEqual([['Twin', undefined], ['Twin', undefined]]);
      expect(beside(await onPage('gus'))[0]?.[1]).toBeUndefined();
      expect(beside(await onPage('bea'))[0]?.[1]).toBeUndefined();
      expect(beside(await onPage('ada'))[0]?.[1]).toMatch(/^Street/);
      h.db.exec('DELETE FROM field_rules');
    });
    it('refuses a field of another table, or of a kind that says too much', async () => {
      const text = { type: 'form', title: '', intro: '', thanks: '' };
      const save = (question: object) => h.send('ada', 'POST', `${h.table}/views`, { name: 'Form', config: { ...text, fields: [question] } });
      const people = (await h.must('ada', 'POST', `${h.inBase}/tables/${h.projects}/fields`, { name: 'Who', type: 'singleUser', options: {} })).id;
      for (const linkShows of [h.name, people, newId('field')]) await refused(save(ask(h.project, { linkChoices: ALL, linkShows })), 'invalidValue');
      await refused(save(ask(h.name, { linkShows: h.stage })), 'invalidValue');
    });
  });
});

describe('the look of an interface by link', () => {
  let s: Shop;
  beforeAll(async () => { s = await shop(); }, 60_000);
  afterAll(async () => { await s.running.stop(); });
  it('goes along with its navigation, always as it is now, and closes with the link', async () => {
    const logo = (await s.must('ada', 'POST', `${s.inBase}/pictures?place=${s.portal}`, sentPicture())).id;
    const { id, secret } = await s.linkTo();
    const plain = (await s.open(secret)).body;
    expect([plain.look, plain.navigation]).toEqual([undefined, undefined]);
    await s.must('ada', 'PATCH', s.inPortal, { look: { logo, accent: '#123456' }, navigation: 'hidden' });
    const { body, text } = await s.open(secret);
    expect(body).toMatchObject({ look: { accent: '#123456', logo: expect.stringContaining(`/api/v1/view/pictures/${id}/${logo}`) }, navigation: 'hidden' });
    expect(text).not.toContain(s.base);
    const get = (address = body.look.logo) => fetched(s.running.url, address);
    expect((await get()).status).toBe(200);
    expect((await get(body.look.logo.replace(id, newId('viewLink')))).status).toBe(404);
    await s.must('ada', 'PATCH', s.inPortal, { look: { accent: '#123456' } });
    expect((await get()).status).toBe(404);
    await s.must('ada', 'PATCH', s.inPortal, { look: { logo } });
    // With another password everybody has to come in again, and so do the pictures.
    await s.update(id, { password: `long enough ${randomUUID()}` });
    expect((await get()).status).toBe(404);
  });
  it('is not told to somebody who still has to give the password', async () => {
    const { secret } = await s.linkTo(undefined, { password: 'a long password' });
    const { body } = await s.open(secret);
    expect(JSON.stringify(body)).not.toContain('look');
  });
});
