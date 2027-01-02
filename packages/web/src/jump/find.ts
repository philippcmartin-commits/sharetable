import type { Goal } from './goals.ts';

const plain = (text: string): string => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('ß', 'ss');
/** As many as somebody looks through. */
const MOST = 50;
const KINDS: readonly Goal['kind'][] = ['base', 'interface', 'table', 'view', 'page'];

/** How well a name fits, 0 is best. null: not at all. Each word has to be somewhere, in the name or in where it is. */
function fit({ name, where }: Goal, text: string, words: readonly string[]): number | null {
  const [own, around] = [plain(name), plain(where)];
  if (!words.every((word) => own.includes(word) || around.includes(word))) return null;
  if (own === text) return 0;
  if (own.startsWith(text)) return 1;
  const begins = own.split(/[^\p{L}\p{N}]+/u);
  if (words.every((word) => begins.some((one) => one.startsWith(word)))) return 2;
  return words.every((word) => own.includes(word)) ? 3 : 4;
}
/** `last`: what was opened last comes first among those that fit equally well. */
export function findGoals(goals: readonly Goal[], typed: string, last: readonly string[]): Goal[] {
  const text = plain(typed).trim();
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const turn = (key: string): number => { const at = last.indexOf(key); return at < 0 ? last.length : at; };
  return goals.flatMap((goal) => { const score = fit(goal, text, words); return score === null ? [] : [{ goal, score }]; })
    .sort((a, b) => a.score - b.score || turn(a.goal.key) - turn(b.goal.key) || KINDS.indexOf(a.goal.kind) - KINDS.indexOf(b.goal.kind))
    .slice(0, MOST).map(({ goal }) => goal);
}
