import { newId } from '@sharetable/shared';
import type { Expression, Id, Step } from '@sharetable/shared';
import { office as wholeOffice } from '../automationApi/office.ts';
import type { StartOptions } from '../../src/app/start.ts';
import { fakeServer } from '../mail/fakeServer.ts';
import type { FakeOptions } from '../mail/fakeServer.ts';

export const say = (value: string): Expression => ({ k: 'value', value });
export const cell = (field: string, ...path: string[]): Expression => ({ k: 'ref', from: 'trigger', path: ['cells', field, ...path] });
export const join = (...parts: (string | Expression)[]): Expression => ({ k: 'text', parts: parts.map((part) => (typeof part === 'string' ? say(part) : part)) });
type Mail = Extract<Step, { type: 'sendEmail' }>;
export const mailStep = (settings: Partial<Mail> = {}): Mail => ({ id: newId('step'), description: '', type: 'sendEmail', to: say('kim@example.com'), cc: null, replyTo: null, subject: say('Hello'), text: say('A letter'), ...settings });
type Notice = Extract<Step, { type: 'notify' }>;
export const noticeStep = (settings: Partial<Notice> = {}): Notice => ({ id: newId('step'), description: '', type: 'notify', userIds: [], groupIds: [], people: null, text: say('Look at this'), recordId: null, ...settings });

/** A whole server with invented tasks and a mail server of our own that sends nothing on. */
export async function studio({ fake: answers, withMail = true, start }: { fake?: FakeOptions; withMail?: boolean; start?: Partial<StartOptions> } = {}) {
  const fake = await fakeServer(answers);
  const office = await wholeOffice({ serverZone: 'UTC', ...start });
  const server = { host: '127.0.0.1', port: fake.port, encryption: 'none', user: 'sender', password: 'invented-Words-17', sender: { address: 'tables@example.com', name: 'Tables' } };
  const turnOn = () => office.must('ada', 'PUT', '/mail-server', server);
  if (withMail) await turnOn();
  const created = { type: 'recordCreated', tableId: office.tasks } as const;
  const allow = (id: Id<'user'>, permission: string) => office.must('ada', 'PUT', `${office.inBase}/permissions`, { principal: { type: 'user', id }, scope: { level: 'base', id: office.base }, permission });
  return {
    office, fake, created, turnOn, allow,
    settings: (change: object) => office.must('ada', 'PATCH', '/settings', change),
    round: () => office.running.parts.post.round(),
    /** A new task starts the automation, and everything that it sends is on its way. */
    async start(fields: Record<string, unknown>) {
      const id = await office.add(office.tasks, fields);
      await office.settled();
      await office.running.parts.post.round();
      return { recordId: id, run: await office.run((await office.runs())[0]!.id) };
    },
    /** One automation that starts with every new task. */
    makes: (...steps: Step[]) => office.automation(created, steps),
  };
}
export type Studio = Awaited<ReturnType<typeof studio>>;
