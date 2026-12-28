import { expect, it } from 'vitest';
import { ROUTES } from '@sharetable/shared';
import type { Route, RouteName } from '@sharetable/shared';
import { askFor } from '../../src/mcp/ask.ts';
import { TOOL_ROUTES, WITHOUT_TOOL } from '../../src/mcp/toolRoutes.ts';
import { TOOLS } from '../../src/mcp/tools/index.ts';

const behind = new Set<RouteName>(Object.values(TOOL_ROUTES).flat());
const all = Object.entries(ROUTES) as [RouteName, Route][];

it('has a tool for every route that takes tokens, or a reason why not', () => {
  const open = all.filter(([, route]) => route.tokens).map(([name]) => name);
  expect(open.filter((name) => !behind.has(name) && !WITHOUT_TOOL[name]), 'in neither list').toEqual([]);
  expect((Object.keys(WITHOUT_TOOL) as RouteName[]).filter((name) => behind.has(name) || !open.includes(name)), 'has no reason to be in the list of reasons').toEqual([]);
});

/** Written down by hand: whoever puts one of these behind a tool has to change this list too. */
it('never reaches rights, accounts, secrets, exports or settings', () => {
  const NEVER = /token|user|role|grant|rule|session|password|totp|invite|secret|address|export|settings|mail|link|viewas|access|instructions$|audit|group|unpublish|^remove|runagain|testautomation|attachment|click/i;
  expect([...behind].filter((name) => NEVER.test(name))).toEqual(['readBaseInstructions']);
  const [paths, guards] = [[...behind].map((name) => ROUTES[name].path), [...behind].map((name): Route['guard'] => ROUTES[name].guard)];
  for (const path of paths) expect(path).toMatch(/^\/api\/v1\/(bases\/:baseId|workspaces$)/);
  for (const guard of guards) if (guard.kind === 'permission') expect(guard.permissions.filter((one) => /access|users|settings|token|export|script/.test(one))).toEqual([]);
  for (const name of behind) expect(ROUTES[name], `${name} asks for the password`).not.toHaveProperty('confirm');
});

it('refuses a route that is not on the list of the tool, before anything is sent', async () => {
  let sent = 0;
  const app = { inject: () => { sent += 1; } } as unknown as Parameters<typeof askFor>[0];
  const ask = askFor(app, { authorization: '', host: '', address: '', ai: { tokenName: '', refused: [] } }, ['readBase']);
  await expect((ask as (name: string) => Promise<unknown>)('createToken')).rejects.toThrow('may not use the route');
  expect(sent).toBe(0);
});

it('tells of every tool whether it changes something, as its routes do', () => {
  const POST_THAT_READS: RouteName[] = ['queryRecords', 'checkFormula'];
  for (const { name, reads, input, description } of TOOLS) {
    const changes = TOOL_ROUTES[name].some((route) => ROUTES[route].method !== 'GET' && !POST_THAT_READS.includes(route));
    expect({ name, reads }).toEqual({ name, reads: !changes });
    expect(Object.keys(input.properties), name).toEqual(expect.arrayContaining([...input.required]));
    expect(description.length, name).toBeLessThan(700);
  }
});

it('keeps the whole list short, because every AI reads it before it does anything', () => {
  const list = JSON.stringify(TOOLS.map(({ name, description, input }) => ({ name, description, inputSchema: input })));
  expect(TOOLS.length).toBeLessThanOrEqual(35);
  // About 4 characters are one token, so this is far below 25,000 tokens.
  expect(list.length).toBeLessThan(40_000);
});
