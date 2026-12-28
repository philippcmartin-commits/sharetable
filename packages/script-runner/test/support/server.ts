import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import type { FromRunner, ScriptCallName, ScriptError, ScriptRecord, ScriptStart, ToRunner } from '../../../shared/src/index.ts';
import { runnerCommand } from '../../src/index.ts';
import { startWith } from './data.ts';

type Call = Extract<FromRunner, { type: 'call' }>;
/** What the stand-in answers: records come as a part first, a thrown `Refusal` is an answer that says no. */
export type Answers = { [N in ScriptCallName]?: (ask: Extract<Call, { name: N }>['ask'], call: number) => unknown };
export class Refusal extends Error { readonly code: string; constructor(code: string, message: string) { super(message); this.code = code; } }

const running = new Set<ChildProcess>();
/** For `afterEach`: a failed test leaves nothing running. */
export function endRunners(): void { for (const child of running) child.kill(); running.clear(); }

export interface Run {
  logs: string[]; levels: string[]; outputs: Record<string, unknown>; calls: Call[]; error: ScriptError | null; /** null: ended without `done`. */ done: boolean;
  code: number | null; stderr: string; lines: number; ms: number;
}
export interface Runner { child: ChildProcess; ready: Promise<void>; send(message: ToRunner): void; onMessage(hear: (message: FromRunner) => void): void; ended: Promise<{ code: number | null; stderr: string }> }

/** The finished runner as the server starts it, one JSON on each line. A line that is no JSON fails the test. */
export function startRunner(memoryMb = 64): Runner {
  const { program, args, env } = runnerCommand(memoryMb);
  const child = spawn(program, args, { env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  running.add(child);
  const hearing: ((message: FromRunner) => void)[] = [];
  const ready = Promise.withResolvers<void>();
  const ended = Promise.withResolvers<{ code: number | null; stderr: string }>();
  let stderr = '';
  let rest: Buffer[] = [];
  child.stderr.on('data', (data) => { stderr += data; });
  child.stdin.on('error', () => { /* It ended before it read everything. */ });
  child.stdout.on('data', (data: Buffer) => {
    let left = data;
    for (let end = left.indexOf(10); end >= 0; end = left.indexOf(10)) {
      const message = JSON.parse(Buffer.concat([...rest, left.subarray(0, end)]).toString()) as FromRunner;
      [rest, left] = [[], left.subarray(end + 1)];
      if (message.type === 'ready') ready.resolve();
      for (const hear of hearing) hear(message);
    }
    if (left.length > 0) rest.push(left);
  });
  child.on('close', (code) => { running.delete(child); ready.reject(new Error(`ended before it was ready: ${stderr}`)); ended.resolve({ code, stderr }); });
  return { child, ready: ready.promise, ended: ended.promise, send: (message) => { child.stdin.write(`${JSON.stringify(message)}\n`); }, onMessage: (hear) => { hearing.push(hear); } };
}

/** Runs one script to its end. `later` holds the answers back until the promise it gives is over. */
export async function runScript(code: string, answers: Answers = {}, more: Partial<ScriptStart> = {}, seconds = 25): Promise<Run> {
  const runner = startRunner(more.limits?.memoryMb);
  const run: Run = { logs: [], levels: [], outputs: {}, calls: [], error: null, done: false, code: null, stderr: '', lines: 0, ms: 0 };
  runner.onMessage((message) => {
    run.lines += 1;
    if (message.type === 'log') { run.logs.push(message.text); run.levels.push(message.level); }
    if (message.type === 'output') run.outputs[message.key] = message.value;
    if (message.type === 'done') { run.done = true; run.error = message.error; }
    if (message.type === 'call') { run.calls.push(message); void answer(runner, message, answers); }
  });
  await runner.ready;
  const started = performance.now();
  const timer = setTimeout(() => { run.stderr += 'STOPPED BY THE TEST'; runner.child.kill(); }, seconds * 1000);
  runner.send({ type: 'start', start: startWith(code, more) });
  const { code: exit, stderr } = await runner.ended;
  clearTimeout(timer);
  return { ...run, code: exit, stderr: run.stderr + stderr, ms: performance.now() - started };
}
async function answer(runner: Runner, { call, name, ask }: Call, answers: Answers): Promise<void> {
  try {
    const given = await (answers[name] as ((ask: unknown, call: number) => unknown) | undefined)?.(ask, call);
    if (name === 'selectRecords') runner.send({ type: 'part', call, records: (given ?? []) as ScriptRecord[] });
    runner.send({ type: 'answer', call, ok: true, answer: name === 'selectRecords' ? null : given ?? null });
  } catch (error) {
    const { code, message } = error as Refusal;
    runner.send({ type: 'answer', call, ok: false, error: { code, message } });
  }
}
/** The value that the script returns, as JSON brings it here. */
export async function valueOf(body: string, answers: Answers = {}, more: Partial<ScriptStart> = {}): Promise<unknown> {
  const run = await runScript(`output.set('value', await (async () => { ${body} })())`, answers, more);
  if (run.error || !run.done) throw new Error(`${run.error?.name}: ${run.error?.message} ${run.stderr}`);
  return run.outputs['value'];
}
