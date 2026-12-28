import { request } from 'node:https';
import type { RequestOptions } from 'node:https';

/** Enough for a certificate and for a short answer. */
const LONGEST_ANSWER = 16_384;
const ANSWER_MS = 8000;

type Answered = { is: 'answer'; status: number; text: string } | { is: 'notReached' } | { is: 'notTrusted' };

/** Codes of a connection that never came about. Everything else that goes wrong before an answer has to do with the certificate or with who answers there. */
const NOT_REACHED = new Set(['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ECONNRESET', 'EHOSTUNREACH', 'ENETUNREACH', 'EHOSTDOWN', 'ENETDOWN', 'ETIMEDOUT', 'EADDRNOTAVAIL', 'EACCES']);

/**
 * One GET, without anything about the person or the link in it. Never follows to another place. `authorities`: in PEM, whose certificates count.
 * null: any does. Then nothing that comes back is to be believed.
 */
export function askServer(origin: string, path: string, authorities: string | null, { answerMs = ANSWER_MS }: { answerMs?: number } = {}): Promise<Answered> {
  return new Promise((resolve) => {
    const options: RequestOptions = { method: 'GET', agent: false, headers: { accept: 'application/json, */*' }, ...(authorities === null ? { rejectUnauthorized: false } : { ca: authorities }) };
    const call = request(new URL(path, origin), options);
    const end = (answer: Answered): void => { clearTimeout(timer); resolve(answer); call.destroy(); };
    // For all of it: somebody could also answer one byte a minute.
    const timer = setTimeout(() => { end({ is: 'notReached' }); }, answerMs);
    call.on('response', (response) => {
      let text = '';
      response.setEncoding('utf8');
      response.on('data', (part: string) => { text += part; if (text.length > LONGEST_ANSWER) end({ is: 'answer', status: 0, text: '' }); });
      response.on('end', () => { end({ is: 'answer', status: response.statusCode ?? 0, text }); });
      response.on('error', () => { end({ is: 'notReached' }); });
    });
    call.on('error', (error) => { end({ is: NOT_REACHED.has((error as { code?: string }).code ?? '') ? 'notReached' : 'notTrusted' }); });
    call.end();
  });
}
