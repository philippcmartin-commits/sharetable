import { faultText } from './fault.ts';
import type { Fault } from './fault.ts';

/** An error that a program wrote into its log. */
export interface LoggedFault extends Fault { /** As the program wrote the time. */ at: string }
export interface Report {
  version: string; system: string; browser: string;
  /** The name of a screen or a step as it stands in the code, never an address or a title. */ where: string;
  now: Date; fault: Fault | null; /** The newest last. */ logs?: readonly { name: string; faults: readonly LoggedFault[] }[];
  /** What the person wrote themselves. It stays as it is. */ doing: string;
}
const VERSION = /^\d{1,5}\.\d{1,5}\.\d{1,5}(?:-[A-Za-z0-9.-]{1,30})?$/;
const minute = (at: string): string => (/^\d{4}-\d\d-\d\dT\d\d:\d\d/.exec(at)?.[0].replace('T', ' ') ?? 'at some time');

/** The whole report, in English, because that is what those who read it have in common. What stands here is all that anybody gets. */
export function reportText({ version, system, browser, where, now, fault, logs = [], doing }: Report): string {
  const wrote = doing.trim();
  return [
    `ShareTable ${VERSION.test(version) ? version : 'from the source'}`, `System: ${system}`, `Browser: ${browser}`, `Where: ${where}`, `Time: ${minute(now.toISOString())} UTC`,
    ...(wrote === '' ? [] : ['', 'What I say about it:', wrote]),
    ...(fault === null ? [] : ['', 'What happened:', faultText(fault)]),
    ...logs.flatMap(({ name, faults }) => (faults.length === 0 ? [] : ['', `Last errors in ${name}:`, ...faults.map((one) => `${minute(one.at)} ${faultText(one)}`)])),
  ].join('\n');
}
