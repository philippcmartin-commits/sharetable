/**
 * Stands in for the real runner: a child process that speaks the protocol and isolates nothing. The code of the step is the body of an async function
 * with these names: `call`, `log`, `output`, `start`, `raw` (writes bytes as they are), `sleep`, `parts` (the records of each part of a call).
 * The first argument says how it misbehaves before a script comes.
 */
import { appendFileSync } from 'node:fs';
import type { FromRunner, ScriptStart, ToRunner } from '@sharetable/shared';

const mode = process.argv[2] ?? 'fine';
if (process.env['PIDS']) appendFileSync(process.env['PIDS'], `${process.pid}\n`);
const raw = (text: string | Uint8Array): Promise<void> => new Promise((resolve) => { process.stdout.write(text, () => { resolve(); }); });
const say = (message: FromRunner | object): Promise<void> => raw(`${JSON.stringify(message)}\n`);
const waiting = new Map<number, { resolve(value: unknown): void; reject(error: Error): void }>();
const parts = new Map<number, number[]>();
const records = new Map<number, unknown[]>();
let calls = 0;
function call(name: string, ask: unknown, number = calls += 1): Promise<unknown> {
  return new Promise((resolve, reject) => { waiting.set(number, { resolve, reject }); void say({ type: 'call', call: number, name, ask }); });
}
const names = {
  call, raw, say, parts, records, sleep: (ms: number) => new Promise((resolve) => { setTimeout(resolve, ms); }),
  select: async (ask: unknown) => { await call('selectRecords', ask); return records.get(calls) ?? []; },
  log: (text: string, level = 'log') => say({ type: 'log', level, text }), output: (key: string, value: unknown) => say({ type: 'output', key, value }),
};
async function run(start: ScriptStart): Promise<void> {
  let error: { name: string; message: string; line: number | null; column: number | null } | null = null;
  try {
    const AsyncFunction = (async () => undefined).constructor as new (...text: string[]) => (...values: unknown[]) => Promise<void>;
    await new AsyncFunction('start', ...Object.keys(names), start.code)(start, ...Object.values(names));
  } catch (caught) {
    const { name, message, code } = caught as Error & { code?: string };
    error = { name: code ?? name, message, line: 3, column: 7 };
  }
  await say({ type: 'done', error });
  process.exit(0);
}
function take(message: ToRunner): void {
  if (message.type === 'start') { void run(message.start); return; }
  if (message.type === 'part') {
    parts.set(message.call, [...(parts.get(message.call) ?? []), message.records.length]);
    records.set(message.call, [...(records.get(message.call) ?? []), ...message.records]);
    return;
  }
  const open = waiting.get(message.call);
  waiting.delete(message.call);
  if (message.ok) open?.resolve(message.answer); else open?.reject(Object.assign(new Error(message.error.message), { code: message.error.code }));
}
let held = '';
process.stdin.setEncoding('utf8').on('data', (text: string) => {
  const lines = (held + text).split('\n');
  held = lines.pop() ?? '';
  for (const line of lines) take(JSON.parse(line) as ToRunner);
}).on('end', () => { process.exit(0); });

if (mode === 'silent') setInterval(() => undefined, 1000);
else if (mode === 'dies') process.exit(3);
else if (mode === 'talksFirst') void say({ type: 'log', level: 'log', text: 'x' });
else void say({ type: 'ready' });
