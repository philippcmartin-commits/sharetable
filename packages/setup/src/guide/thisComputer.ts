import { homedir, hostname, release, userInfo } from 'node:os';
import type { Fault } from '../../../shared/src/reports/fault.ts';

/** What a report has to know about the computer. A value and not a question to the system, so tests can be on every system. */
interface ThisComputer { platform: string; /** Of the system. A Mac says that of Darwin. */ number: string; processor: string; home: string; user: string; host: string }
const nothing = <T>(ask: () => T, instead: T): T => { try { return ask(); } catch { return instead; } };
/** An account without a name, or without a home, is no reason to have no report. */
export const thisComputer = (): ThisComputer => ({
  platform: process.platform, number: release(), processor: process.arch, home: nothing(homedir, ''), user: nothing(() => userInfo().username, ''), host: nothing(hostname, ''),
});

/** Name and number of the system, never the name of the computer. */
export function systemName({ platform, number, processor }: ThisComputer): string {
  const known = /^\d{1,5}(?:\.\d{1,6}){0,3}/.exec(number)?.[0] ?? 'unknown';
  switch (platform) {
    // Windows 11 still calls itself 10.0, and only the last number tells.
    case 'win32': return `Windows ${Number(known.split('.')[2]) >= 22_000 ? '11' : '10'} (${known}, ${processor})`; // no text
    case 'darwin': return `Mac (Darwin ${known}, ${processor})`; // no text
    case 'linux': return `Linux (${known}, ${processor})`; // no text
    default: return 'unknown';
  }
}

/**
 * Paths, addresses and unknown words are out of a message already (`packages/shared/src/reports/harmless.ts`). What is left are common words, and somebody's account or
 * computer can be called like one of them: "data", "server". So every word goes that is a name here.
 */
export function withoutNames<One extends Fault>(fault: One, { home, user, host }: Pick<ThisComputer, 'home' | 'user' | 'host'>): One {
  const all = [user, home.split(/[\\/]/).filter((part) => part !== '').at(-1) ?? '', host, host.split('.')[0] ?? ''];
  const names = new Set(all.flatMap((name) => [name, ...name.split(/\s+/)]).filter((name) => name !== '').map((name) => name.toLowerCase()));
  return { ...fault, message: fault.message.replace(/[^\s()"'.,:;!?…]+(?:\.[^\s()"'.,:;!?…]+)*/g, (word) => (names.has(word.toLowerCase()) ? '…' : word)) };
}
