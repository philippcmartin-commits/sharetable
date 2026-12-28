import { OutgoingFailure } from '../../outgoing/failure.ts';
import { Again, WebProblem } from './problem.ts';

const NO_NETWORK = /^(E(CONN|HOST|NET|PIPE|TIMEDOUT|ADDR|AI_|PROTO)|ENOTFOUND|HPE_|ERR_(SSL|TLS|STREAM|HTTP|_ERROR|BROTLI|PADDING)|Z_|UND_)/;
const CERTIFICATE = /CERT|SELF_SIGNED|ISSUER|SIGNATURE|ALTNAME/;

/** Refusals for a moment: too many requests, too slow, or something wrong on their side. */
export const isRetried = (status: number): boolean => status >= 500 || status === 408 || status === 425 || status === 429;

/** What the header says, in seconds or as a time. null: nothing one could go by. */
export function waitAskedFor(header: string | undefined, now = Date.now()): number | null {
  const text = header?.trim() ?? '';
  if (/^\d{1,9}(\.\d+)?$/.test(text)) return Number(text) * 1000;
  const at = /^[A-Z][a-z]{2}, /.test(text) ? Date.parse(text) : Number.NaN;
  return Number.isNaN(at) ? null : Math.max(0, at - now);
}

/** What an error on the way means. `instead`: for one that nobody knows. Without it, it stays as it is: it can come from the own disk. */
export function troubleOf(error: unknown, host: string, instead?: Again): unknown {
  if (error instanceof WebProblem || error instanceof Again) return error;
  if (error instanceof OutgoingFailure) return error.kind === 'other' ? instead ?? new WebProblem('broken', host) : new WebProblem(error.kind, host);
  const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
  if (CERTIFICATE.test(code)) return new WebProblem('certificate', host);
  return instead ?? (NO_NETWORK.test(code) ? new Again(new WebProblem('unreachable', host)) : error);
}

/** The content as it comes in. Whatever goes wrong here has gone wrong on the way, and not where the content is used. */
export async function* received(content: AsyncIterable<Buffer>, host: string, most?: number): AsyncGenerator<Buffer> {
  try { yield* content; } catch (error) { throw troubleOf(error, host, new Again(new WebProblem('unreachable', host), most === undefined ? {} : { most })); }
}
