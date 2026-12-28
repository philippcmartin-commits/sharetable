import { automations, cells, fields, filters, formulas, forms, pages, scripts, views } from './texts.ts';

const TOPICS: Readonly<Record<string, () => string>> = { filters, cells, fields, formulas, views, forms, pages, automations, scripts };
export const GUIDE_TOPICS: readonly string[] = Object.keys(TOPICS);
const written = new Map<string, string>();
/** Always the same as long as the server runs, so it is put together once. */
export function guideText(topic: string): string {
  const text = written.get(topic) ?? TOPICS[topic]?.() ?? '';
  written.set(topic, text);
  return text;
}
