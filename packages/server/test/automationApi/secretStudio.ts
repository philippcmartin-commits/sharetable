import { constants } from 'node:os';
import { newId } from '@sharetable/shared';
import type { AutomationDraft, Id, SecretSharing, SecretSummary, Step } from '@sharetable/shared';
import { create, say, script } from '../automations/running.ts';
import { office } from './office.ts';
import type { Office } from './office.ts';

export const NOT_SHARED = /uses the secret “KEY”, which is not shared with you/;
export const secretsOf = (o: Office) => `${o.inBase}/secrets`;
export const list = async (o: Office, who: string): Promise<SecretSummary[]> => (await o.must(who, 'GET', secretsOf(o))).secrets;
export const maker: SecretSharing = { with: 'maker' };
export const chosen = (userIds: Id<'user'>[], groupIds: Id<'group'>[] = []): SecretSharing => ({ with: 'chosen', userIds, groupIds });
export const code = "await base.getTable('Log').createRecordAsync({ Entry: input.secret('KEY').length + '' });";

/** Ada owns the base and manages its access. Ben, Cleo and Dora build automations and write scripts there. KEY is Ben's alone, and his automation uses it. */
export async function studio(sharing?: SecretSharing, roleOfBen = 'editor') {
  // On a busy computer a process with low priority even takes seconds to end.
  const o = await office({ scripts: { priority: constants.priority.PRIORITY_NORMAL } });
  const [ben, cleo, dora] = [await o.person('ben', roleOfBen, { builds: true, scripts: true }), await o.person('cleo', 'editor', { builds: true, scripts: true }), await o.person('dora', 'editor', { builds: true, scripts: true })];
  const secret = (await o.must('ben', 'POST', secretsOf(o), { name: 'KEY', value: 'twelve-chars', ...(sharing ? { sharing } : {}) })).id as Id<'secret'>;
  const [theirs, other] = [script(code, { secretNames: ['KEY'] }), create(o.log, { [o.entry]: say('x') })];
  const draft = (...steps: Step[]): AutomationDraft => ({ trigger: { type: 'recordCreated', tableId: o.tasks }, steps });
  const { id } = await o.must('ben', 'POST', o.all, { name: 'Of Ben', draft: draft(theirs, other) }) as { id: Id<'automation'> };
  await o.must('ben', 'POST', `${o.all}/${id}/publish`, { andSwitchOn: true });
  const share = (one: SecretSharing, who = 'ben') => o.send(who, 'PUT', `${secretsOf(o)}/${secret}/sharing`, one);
  const save = (one: AutomationDraft, who = 'cleo') => o.send(who, 'PATCH', `${o.all}/${id}`, { draft: one });
  /** The runs that a new record starts, the newest first: how each ended, and why. */
  const runs = async (): Promise<unknown[]> => {
    await o.add(o.tasks, { [o.name]: 'One' });
    await o.settled();
    const [first] = await o.runs();
    return first ? [first.status, (await o.run(first.id)).steps[0]?.error ?? null] : [];
  };
  return { o, ben, cleo, dora, secret, theirs, other, draft, id, share, save, runs };
}
export const group = async (o: Office, ...userIds: Id<'user'>[]): Promise<Id<'group'>> => {
  const { id } = await o.must('ada', 'POST', '/groups', { name: `Group ${newId('group')}` });
  await o.must('ada', 'PATCH', `/groups/${id}`, { add: userIds });
  await o.must('ada', 'PUT', `${o.inBase}/access`, { principal: { type: 'group', id }, scope: { level: 'base', id: o.base }, role: 'viewer' });
  return id;
};
