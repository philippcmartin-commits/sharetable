import { beforeAll, expect, it } from 'vitest';
import { dashboard, list, source, when } from '../pages/studio.ts';
import { helpers } from './board.ts';

/** Whoever comes by a link gets no button that does something with a record, whatever the link allows otherwise. */
type Board = Awaited<ReturnType<typeof helpers>>;
let s: Board;
beforeAll(async () => { s = await helpers(); }, 60_000);

it('gets none, hears nothing of what they write, and can\'t press one', async () => {
  const buttons = [
    { id: 'close', label: 'Closebutton', set: [{ fieldId: s.name, to: { is: 'value', value: 'Undercover' } }], showIf: when(s.name, 'isNot', 'Hushhush') },
    { id: 'drop', label: 'Dropbutton', removes: true }, { id: 'copy', label: 'Copybutton', copiesLink: true },
  ];
  const page = await s.page(list(source(s.tasks, [{ fieldId: s.name, editable: true }], { allowDelete: true }), { buttons }), 'With buttons');
  const { secret } = await s.linkFor({ mayChange: true, mayDelete: true }, [page]);
  const place = { pageId: page };
  const all = [await s.look(secret, page), await s.records(secret, {}, place), await s.record(secret, s.roof, place)];
  expect(all.map(({ status }) => status)).toEqual([200, 200, 200]);
  for (const { text } of all) expect(text).not.toMatch(/Undercover|Hushhush|Closebutton|Dropbutton|Copybutton|fld~|showIf/);
  // Not even with the route of the people who have an account.
  await s.person('nobody', null);
  for (const id of ['close', 'drop']) expect((await s.send('nobody', 'POST', `${s.at(page)}/buttons/${id}/${s.roof}`)).status).toBeGreaterThanOrEqual(400);
  expect((await s.record(secret, s.roof, place)).body.fields[s.name]).toBe('Roof');
});

it('can\'t start an automation with one either: the link is no identity on the route of a click', async () => {
  const automationId = await s.automation({ type: 'buttonClicked', tableId: s.tasks }, []);
  const page = await s.page(list(source(s.tasks, [s.name]), { buttons: [{ id: 'go', label: 'Gobutton', automationId }] }), 'Starting');
  const { secret } = await s.linkTo([page]);
  expect((await s.look(secret, page)).text).not.toContain('Gobutton');
  const url = `${s.running.url}/api/v1${s.at(page)}/buttons/go/${s.roof}`;
  for (const more of [{}, { authorization: `Bearer ${secret}` }, { cookie: `session=${secret}` }, { 'x-link': secret }] as Record<string, string>[]) {
    const { status } = await fetch(url, { method: 'POST', headers: { origin: s.running.url, 'content-type': 'application/json', ...more }, body: JSON.stringify({ secret }) });
    expect(status).toBe(401);
  }
  await s.settled();
  expect(await s.runs()).toEqual([]);
});

it('a button on a dashboard leads only to pages of the same link', async () => {
  const [inside, outside] = [await s.page(list(source(s.tasks, [s.name])), 'Inside'), await s.page(list(source(s.tasks, [s.name])), 'Outside')];
  const lead = (title: string, more: object) => ({ kind: 'button', title, width: 3, height: 'low', pageId: null, address: '', ...more });
  const page = await s.page(dashboard(lead('To inside', { pageId: inside }), lead('To outside', { pageId: outside }), lead('Away', { address: 'https://example.com/' })), 'Leading');
  const { secret } = await s.linkTo([page, inside]);
  const { body, text } = await s.look(secret, page);
  expect(body.config.items.map(({ kind }: { kind: string }) => kind)).toEqual(['button', 'text', 'button']);
  expect(text).not.toContain(outside);
  expect(text).not.toContain('To outside');
});
