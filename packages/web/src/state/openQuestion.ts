import { ApiError } from '../api/ApiError.ts';
import { createStore } from './store.ts';

/** What the server says would be open to people from outside, and what to tell whoever waits for the answer. */
export const openQuestion = createStore<{ text: string; answer: (isMeant: boolean) => void } | null>(null);

type Tables = string[];
/** The tables that a refused request would open to people who have only an interface. */
export const wouldOpen = (error: unknown): Tables => (error instanceof ApiError && error.code === 'conflict' && error.path[0] === 'open' ? error.path.slice(1).map(String) : []);
/** Runs a change that may open tables to people from outside. If it would, it asks with the words of the server, and says exactly these tables the second time. "No" ends with the refusal. */
export async function askBeforeOpening<T>(run: (open: Tables) => Promise<T>): Promise<T> {
  let open: Tables = [];
  for (;;) {
    try { return await run(open); } catch (error) {
      const more = wouldOpen(error);
      if (more.length === 0 || !await ask((error as ApiError).message)) throw error;
      open = more;
    }
  }
}
async function ask(text: string): Promise<boolean> {
  openQuestion.get()?.answer(false);
  try { return await new Promise<boolean>((resolve) => { openQuestion.set({ text, answer: resolve }); }); } finally { openQuestion.set(null); }
}
