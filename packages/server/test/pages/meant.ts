import type { Reply } from '../app/client.ts';

/**
 * What a person does who opens tables to people outside on purpose: they read which ones it is, and say so. For tests that are about something else;
 * `test/sharing/opening` is about this question.
 */
export async function meant(ask: (more: { open?: string[] }) => Promise<Reply>): Promise<Reply> {
  const reply = await ask({});
  const [what, ...open] = (reply.body?.error?.path ?? []) as string[];
  return reply.status === 409 && what === 'open' && open.length > 0 ? ask({ open }) : reply;
}
