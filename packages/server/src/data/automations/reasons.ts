import { ENGLISH, phrase, spoken } from '@sharetable/shared';

/** Why the server itself switched an automation off, or ended a run. */
const REASONS = {
  tooOften: phrase('One record has started it {times} times within a minute. Check whether it starts itself, then switch it on again.'),
  sentTooMuch: phrase('Within a minute, one record has started it {times} times, and it sent {sent} emails and notifications because of it. Check whether it starts itself, then switch it on again.'),
  chain: phrase('Stopped, because {depth} automations have started each other in a row: {names}'),
  halfDone: phrase('A script was running when the server stopped. Parts of it may be done, so it is not repeated by itself. Check the records, then run it again.'),
  restored: phrase('Off since this copy was restored'),
  interrupted: phrase('The copy that was restored is from the middle of this run. It is not repeated by itself.'),
};
/** As it is stored: in English, with its values in it. */
export const reason = (which: keyof typeof REASONS, values: Readonly<Record<string, string>> = {}): string => spoken({ text: REASONS[which], values }, ENGLISH);

const PATTERNS = Object.values(REASONS).map((text) => ({
  text, pattern: new RegExp(`^${text.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{(\w+)\}/g, (_, name: string) => `(?<${name}>.+${name === 'names' ? '' : '?'})`)}$`, 's'),
}));
/** The same for whoever reads it. Everything else that ended a run stays as it is stored. */
export function toldReason(stored: string): string {
  for (const { text, pattern } of PATTERNS) {
    const found = pattern.exec(stored);
    if (found) return spoken({ text, values: { ...found.groups } });
  }
  return stored;
}
