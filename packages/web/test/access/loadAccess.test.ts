import { afterEach, expect, it, vi } from 'vitest';
import type { Id } from '@sharetable/shared';
import { ApiError } from '../../src/api/ApiError.ts';
import { loadAccess } from '../../src/access/loadAccess.ts';

const { workspace } = vi.hoisted((): { workspace: { answer: () => unknown } } => ({ workspace: { answer: () => null } }));
vi.mock('../../src/api/call.ts', () => ({ call: (name: string) => Promise.resolve().then(() => (name === 'listWorkspaceAccess' ? workspace.answer() : { roles: [] })) }));
const load = () => loadAccess('appA' as Id<'base'>, 'wspA' as Id<'workspace'>);
const refuse = (code: 'notAllowed' | 'notFound' | 'offline') => { workspace.answer = () => { throw new ApiError(code, 'No'); }; };
afterEach(() => { workspace.answer = () => null; });

it('tells "nobody" from "you may not know"', async () => {
  refuse('notAllowed');
  expect((await load()).workspace).toBeNull();
  refuse('notFound');
  expect((await load()).workspace).toBeNull();
  workspace.answer = () => ({ roles: [], permissions: [] });
  expect((await load()).workspace).toEqual({ roles: [], permissions: [] });
});
it('fails when the server can not be reached, instead of leaving people out', async () => {
  refuse('offline');
  await expect(load()).rejects.toThrow('No');
});
it('takes what counts for the whole workspace, and leaves out what was given in single bases', async () => {
  const at = (level: string) => ({ id: level, scope: { level } });
  workspace.answer = () => ({ roles: [at('workspace'), at('base')], permissions: [at('table'), at('workspace')] });
  expect((await load()).workspace).toEqual({ roles: [at('workspace')], permissions: [at('workspace')] });
});
