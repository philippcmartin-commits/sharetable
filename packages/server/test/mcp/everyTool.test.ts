import { expect, it } from 'vitest';
import { MARK, newSite } from '../everyRoute/cast.ts';
import type { ActorName, Site } from '../everyRoute/cast.ts';
import { stored } from '../everyRoute/matrix.ts';
import type { ToolName } from '../../src/mcp/toolRoutes.ts';
import { TOOLS } from '../../src/mcp/tools/index.ts';
import { aiProgram, only } from './client.ts';
import { TOOL_CASES } from './toolCases.ts';

const TOKENS = ['readToken', 'otherToken', 'lapsedToken', 'besideToken', 'tableToken', 'writeToken'] as const satisfies ActorName[];
/** Without what the door itself writes down about its use. */
const kept = (site: Site): object => Object.fromEntries(Object.entries(stored(site)).filter(([name]) => name !== 'ai_connections' && name !== 'ai_calls'));
async function openSite(): Promise<Site> {
  const site = await newSite();
  const opened = await site.send('boss', 'PATCH', '/ai/settings', { isOn: true, groups: only('read', 'records', 'structure', 'automations', 'publishing', 'scripts') });
  if (opened.status !== 200) throw new Error(opened.text);
  return site;
}
const callWith = async (site: Site, actor: ActorName, name: ToolName) => {
  const { url, headers } = site.as(actor);
  return aiProgram(url, headers).call(name, TOOL_CASES[name].args(site.t));
};

it('has a case for every tool', () => { expect(Object.keys(TOOL_CASES).sort()).toEqual(TOOLS.map(({ name }) => name).sort()); });

it.each(TOOLS.map(({ name }) => name))('%s gives every token what the route behind it gives, and never more', async (name) => {
  const [site, byHand] = [await openSite(), await openSite()];
  for (const actor of TOKENS) {
    let refusal: string | undefined;
    for (const [method, path, body] of TOOL_CASES[name].byHand(byHand.t)) refusal ??= (await byHand.send(actor, method, path, body)).code;
    // The base answers without this table, and the view is looked up in what the base answers.
    if (name === 'read_view' && actor === 'besideToken') refusal = 'notFound';
    const before = refusal ? kept(site) : null;
    const reply = await callWith(site, actor, name);
    expect({ actor, said: reply.isError ? /\((\w+)\)/.exec(reply.text)?.[1] : undefined }, reply.text).toEqual({ actor, said: refusal });
    if (refusal) expect(reply.text, `${actor} learns something from the refusal`).not.toContain(MARK);
    if (actor === 'otherToken') expect(reply.text.replaceAll(`${MARK} Studio`, '').replaceAll(`${MARK} Elsewhere`, ''), 'a token of another base').not.toContain(MARK);
    if (before) expect(kept(site), `the refused call of ${actor} changed something`).toEqual(before);
  }

  site.db.exec("UPDATE api_tokens SET expires_at = '2020-01-01T00:00:00.000Z'");
  const { url, headers } = site.as('writeToken');
  const late = await aiProgram(url, headers).ask('tools/call', { name, arguments: TOOL_CASES[name].args(site.t) });
  expect(late.status, 'a token that has expired').toBe(401);
  await Promise.all([site.stop(), byHand.stop()]);
}, 20_000);

it('shows a token that only reads no tool that changes something', async () => {
  const site = await openSite();
  const names = async (actor: ActorName) => (await aiProgram(site.as(actor).url, site.as(actor).headers).tools()).map(({ name }) => name);
  expect(await names('writeToken')).toEqual(TOOLS.map(({ name }) => name));
  expect(await names('readToken')).toEqual(TOOLS.filter(({ reads }) => reads).map(({ name }) => name));
  await site.stop();
});
