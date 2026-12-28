import type { ReadComment } from '@sharetable/shared';

export interface Thread { first: ReadComment; /** Oldest first. */ replies: ReadComment[] }
/** From the pages of the server, newest first, to threads as one reads them: oldest first. `isTorn`: a reply is there without its first comment, which is on an older page. */
export function threadsOf(comments: readonly ReadComment[]): { threads: Thread[]; isTorn: boolean } {
  const threads = new Map<string, Thread>();
  const oldestFirst = comments.toReversed();
  for (const first of oldestFirst) if (first.replyTo === null) threads.set(first.id, { first, replies: [] });
  let isTorn = false;
  for (const reply of oldestFirst) {
    if (reply.replyTo === null) continue;
    const thread = threads.get(reply.replyTo);
    if (thread) thread.replies.push(reply); else isTorn = true;
  }
  return { threads: [...threads.values()], isTorn };
}
/** Pages can overlap when somebody wrote in between. */
export const joined = (pages: readonly (readonly ReadComment[])[]): ReadComment[] => [...new Map(pages.flat().map((one) => [one.id, one])).values()];
