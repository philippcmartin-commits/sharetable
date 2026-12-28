import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BackupsAnswer, Id } from '@sharetable/shared';
import type { KeyOptions } from '../../src/app/key/keyFile.ts';
import { restore } from '../../src/app/restore.ts';
import type { Screen } from '../../src/app/screen.ts';
import { create, from, say } from '../automations/running.ts';
import { PASSWORD } from '../accounts/world.ts';
import { pageLinks } from '../data/pageLinks.ts';
import { ask, fileForm, house } from '../forms/house.ts';
import { folder } from './shelves.ts';

export const BACKUP_PASSWORD = 'Invented words, 17 of them';
export const SECRET = 'invented-Value-7391';
export type Original = Awaited<ReturnType<typeof original>>;

/** A server with a bit of everything, and a folder for its backups. */
export async function original() {
  const o = await house();
  const target = folder();
  const ben = await o.person('ben', 'editor');
  const task = await o.add(o.tasks, { [o.name]: 'House' });
  await o.must('ada', 'POST', `${o.records(o.tasks)}/${task}/fields/${o.files}/attachments`, fileForm('Topsecret plan', 'plan.txt'));
  await o.must('ada', 'POST', `${o.inBase}/secrets`, { name: 'API_KEY', value: SECRET });
  const automation = await o.automation({ type: 'recordCreated', tableId: o.tasks }, [create(o.log, { [o.entry]: from('trigger', 'cells', o.name) })]);
  const plan = await o.automation({ type: 'schedule', schedule: { every: 'hours', step: 2, start: '2026-12-14T08:00:00.000Z' }, missed: 'runOnceLate' }, [create(o.log, { [o.entry]: say('Planned') })], 'Plan');
  const isOff = await o.automation({ type: 'recordCreated', tableId: o.tasks }, [], 'Off');
  await o.must('ada', 'POST', `${o.all}/${isOff}/state`, { on: false });
  const form = await o.form('view', [ask(o.name)]);
  const link = await o.publish(form);
  const [owner] = o.db.prepare('SELECT id FROM users ORDER BY created_at LIMIT 1').all();
  const viewLink = pageLinks(o.db)(o.interfaceId, owner?.['id'] as Id<'user'>, []);
  const token = (await o.must('ada', 'POST', '/me/tokens', { name: 'Sync', baseIds: [o.base], canWrite: true })).secret as string;
  const invite = (await o.must('ada', 'POST', '/users/invites', { email: 'cleo@example.com' })).secret as string;
  const backups = async (): Promise<BackupsAnswer> => o.must('ada', 'GET', '/backups');
  return {
    ...o, target, ben, task, automation, plan, isOff, form, link, viewLink, token, invite, backups,
    async set(change: object): Promise<BackupsAnswer> { await o.must('ada', 'POST', '/session/confirm', { password: PASSWORD }); return o.must('ada', 'PATCH', '/backups', change); },
    /** Until the copy is finished. */
    async take(): Promise<BackupsAnswer> {
      await o.must('ada', 'POST', '/backups/take');
      for (;;) {
        const answer = await backups();
        if (!answer.running) return answer;
        await new Promise((resolve) => { setTimeout(resolve, 20); });
      }
    },
  };
}

/** Somebody at the new computer, who answers in this order. */
export async function restoreFrom(from: string, answers: readonly string[], { data = join(folder(), 'data'), key = { protection: null }, nowMs = Date.parse('2026-12-15T09:00:00.000Z') }: { data?: string; key?: KeyOptions; nowMs?: number } = {}) {
  const lines: string[] = [];
  const left = [...answers];
  const next = (question: string): Promise<string> => {
    lines.push(question);
    const answer = left.shift();
    return answer === undefined ? Promise.reject(new Error(`No answer for: ${question}`)) : Promise.resolve(answer);
  };
  const screen: Screen = { say: (line) => { lines.push(line); }, ask: next, askHidden: next };
  let error: Error | null = null;
  try { await restore({ from, data, key, screen, nowMs }); } catch (caught) { error = caught as Error; }
  return { data, text: lines.join('\n'), error, left };
}
export const keyIn = (data: string): Buffer => Buffer.from(readFileSync(join(data, 'encryption.key'), 'utf8').trim().split('\n').at(-1) ?? '', 'base64');
