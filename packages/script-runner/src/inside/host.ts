import type { SCRIPT_MOST, ScriptStart } from '../../../shared/src/index.ts';

/**
 * The only functions of the process around the isolate that our code can call. All are copied values in and out, and none ever throws:
 * the error would bring the paths of the installation along.
 */
export interface Host {
  /** One message for the server as JSON. false: longer than the server takes, so it was not sent. */ send(message: string): boolean;
  /** The body of the script is over. '' when it went well, else a `ScriptError` as JSON. */ ended(problem: string): void;
  /** Call `tick` in this many milliseconds. Replaces the last wish. */ wake(ms: number): void;
  /** Random bytes in Base64. */ random(bytes: number): string;
  /** Node's own parser for addresses. `UrlAsk` in, `UrlParts` or '' for no address out, as JSON. */ url(ask: string): string;
}
export interface UrlAsk { href: string; base?: string; set?: { name: string; value: string } }
export const URL_PARTS = ['href', 'origin', 'protocol', 'username', 'password', 'host', 'hostname', 'port', 'pathname', 'search', 'hash'] as const;
export type UrlParts = Record<(typeof URL_PARTS)[number], string>;

export type Most = typeof SCRIPT_MOST;
/** What the process hands over before the script starts. The code itself stays outside, it is compiled there. */
export type Begin = Omit<ScriptStart, 'code'>;

export let host: Host;
export let most: Most;
export function enterHost(given: Host, limits: Most): void { host = given; most = limits; }
