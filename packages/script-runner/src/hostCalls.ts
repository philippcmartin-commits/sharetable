import { randomBytes } from 'node:crypto';
import type { Host, UrlAsk } from './inside/host.ts';
import { URL_PARTS } from './inside/host.ts';

/** Node's parser for the `URL` of the script. '' when it is no address. */
function url(text: string): string {
  try {
    const { href, base, set } = JSON.parse(text) as UrlAsk;
    const address = new URL(href, base);
    if (set && (URL_PARTS as readonly string[]).includes(set.name)) Reflect.set(address, set.name, set.value);
    return JSON.stringify(Object.fromEntries(URL_PARTS.map((name) => [name, address[name]])));
  } catch { return ''; }
}
const random = (bytes: number): string => randomBytes(Math.min(65_536, Math.max(0, Math.trunc(Number(bytes)) || 0))).toString('base64');

/** What the inside can ask of this process. The rest belongs to the course of a run and comes from `main.ts`. */
export function hostCalls({ send, ended, tick }: Pick<Host, 'send' | 'ended'> & { tick(): void }): Host {
  let timer: NodeJS.Timeout | undefined;
  return {
    send, ended, url, random,
    wake(ms) {
      clearTimeout(timer);
      timer = setTimeout(tick, Math.min(ms, 2_147_483_647));
    },
  };
}
