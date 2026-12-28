import { SCRIPT_MOST } from '@sharetable/shared';
import type { ScriptError, ScriptLimits } from '@sharetable/shared';

const count = (many: number, one: string): string => `${many.toLocaleString('en-US')} ${one}${many === 1 ? '' : 's'}`;
const STAYS = 'What the script did before stays.';

/** Why a script ended although it was not done. Each says what somebody can do about it. */
export const WORDS = {
  time: ({ seconds }: ScriptLimits) => `The script was stopped because it took longer than ${count(seconds, 'second')}. ${STAYS} Let it do less at once, or ask an admin for more time in the settings.`,
  memory: ({ memoryMb }: ScriptLimits) => `The script was stopped because it needed more than ${count(memoryMb, 'megabyte')} of memory. ${STAYS} Read fewer fields or records at once, or ask an admin for more memory in the settings.`,
  crashed: `The program that runs the script has ended unexpectedly. ${STAYS} Check the records, then run it again. If it happens again, the log of the server has the details.`,
  rubbish: `The program that runs the script sent something the server doesn't understand and was stopped. ${STAYS} Check the records, then run it again. If it happens again, the log of the server has the details.`,
  tooLong: `The script was stopped because it sent more than ${SCRIPT_MOST.messageBytes / 1_000_000} MB at once. ${STAYS} Write fewer or shorter values at once.`,
  tooManyCalls: `The script was stopped because it asked for more than ${SCRIPT_MOST.waitingCalls} things at the same time. ${STAYS} Put “await” before each call, or do fewer side by side.`,
  tooMuchWaiting: `The script was stopped because it sent too much at the same time. ${STAYS} Put “await” before each call, so that one ends before the next begins.`,
  tooTalkative: `The script was stopped because it wrote far too much to the console or set outputs far too often. ${STAYS} Write less inside of loops.`,
  notStarted: 'The program that runs scripts did not start. The computer may be very busy. Nothing of the script was done, so run it again in a while. If it happens again, the log of the server has the details.',
} as const;

const LONGEST = 2000;
const cut = (text: string): string => (text.length > LONGEST ? `${text.slice(0, LONGEST)}…` : text);
/** An error of the script itself, with the place in its code. `hide` comes before the cut, which could leave half of a secret. */
export function scriptError({ name, message, line, column }: ScriptError, hide: (text: string) => string): string {
  const what = cut(hide(name === '' ? message : `${name}: ${message}`));
  return line === null ? what : `${what} (line ${line}${column === null ? '' : `, column ${column}`})`;
}
