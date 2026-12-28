import type { FromRunner, ScriptCallName, ScriptCalls, ScriptRecord, ToRunner } from '../../../shared/src/index.ts';
import { host, most } from './host.ts';

/** Characters of all requests that are under way. More wait here, where they count as memory of the script. */
const MOST_UNDER_WAY = 24_000_000;

interface Call {
  number: number; name: ScriptCallName; text: string; records: ScriptRecord[]; /** The script doesn't wait for it any more. */ left: boolean;
  resolve(answer: unknown): void; reject(error: Error): void;
}
const waiting: Call[] = [];
const underWay = new Map<number, Call>();
let characters = 0;
let last = 0;

class CallError extends Error {
  readonly code: string;
  constructor(code: string, message: string) { super(message); this.code = code; }
}
export const send = (message: FromRunner): boolean => host.send(JSON.stringify(message));

interface Asked<T> { answer: Promise<T>; /** Forget it: the script can end without the answer. */ leave(): void }
export function ask<N extends ScriptCallName>(name: N, asked: ScriptCalls[N]['ask']): Asked<ScriptCalls[N]['answer']> {
  last += 1;
  const number = last;
  const text = JSON.stringify({ type: 'call', call: number, name, ask: asked });
  const { promise, resolve, reject } = Promise.withResolvers<unknown>();
  const call: Call = { number, name, text, records: [], left: false, resolve, reject };
  waiting.push(call);
  sendWaiting();
  return {
    answer: promise as Promise<ScriptCalls[N]['answer']>,
    leave() {
      call.left = true;
      const at = waiting.indexOf(call);
      if (at >= 0) waiting.splice(at, 1);
    },
  };
}
/** The records come in parts before the answer, so they are what this one gives. */
export async function askRecords(asked: ScriptCalls['selectRecords']['ask']): Promise<ScriptRecord[]> {
  const { answer } = ask('selectRecords', asked);
  return await answer as unknown as ScriptRecord[];
}

function sendWaiting(): void {
  while (waiting[0] && underWay.size < most.waitingCalls && (underWay.size === 0 || characters + waiting[0].text.length <= MOST_UNDER_WAY)) {
    const call = waiting.shift() as Call;
    if (!host.send(call.text)) { call.reject(new RangeError('This is too much for one request. Send it in smaller parts.')); continue; }
    characters += call.text.length;
    underWay.set(call.number, call);
  }
}

export function receive(message: Exclude<ToRunner, { type: 'start' }>): void {
  const call = underWay.get(message.call);
  if (!call) return;
  if (message.type === 'part') { for (const record of message.records) call.records.push(record); return; }
  underWay.delete(message.call);
  characters -= call.text.length;
  if (!message.ok) call.reject(new CallError(message.error.code, message.error.message));
  else call.resolve(call.name === 'selectRecords' ? call.records : message.answer);
  sendWaiting();
}

/** No answer that the script still wants is missing. */
export function isIdle(): boolean {
  if (waiting.length > 0) return false;
  for (const call of underWay.values()) if (!call.left) return false;
  return true;
}
