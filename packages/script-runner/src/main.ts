import { setTimeout as pause } from 'node:timers/promises';
import type { ScriptError, ToRunner } from '../../shared/src/index.ts';
import type { RunnerSettings } from './command.ts';
import { hostCalls } from './hostCalls.ts';
import { problemOf } from './inside/position.ts';
import { makeSandbox } from './isolate.ts';
import { watchMemory } from './memory.ts';
import { connect } from './server.ts';

/** The process around one script. Started by the server with `runnerCommand()`, ends itself after the script. */
const settings = JSON.parse(process.argv[2] ?? '') as RunnerSettings;
// Windows adds some of these even when the server gives none.
for (const name of Object.keys(process.env)) if (name.toUpperCase() !== 'SYSTEMROOT' && name !== 'TZ') Reflect.deleteProperty(process.env, name);

const server = connect(fromServer, () => { void leave(0); });
async function leave(code: number): Promise<void> {
  finished = true;
  await sandbox.stop();
  process.exit(code);
}

const LONGEST_FLUSH_MS = 5000;
let { memoryMb } = settings;
let started = false;
let bodyEnded = false;
let finished = false;

function finish(error: ScriptError | null, code = 0): void {
  if (finished) return;
  finished = true;
  server.send({ type: 'done', error });
  // Not for ever: a server that no longer reads would keep this process alive.
  void Promise.race([server.flushed(), pause(LONGEST_FLUSH_MS)]).then(() => leave(code));
}
const outOfMemory = (): void => {
  finish({ name: 'RangeError', message: `The script needed more than ${memoryMb} MB of memory and was ended`, line: null, column: null }, settings.exitWhenFull);
};
/** Something in the isolate gave up as a whole. Errors of the script itself never come this way. */
function broken(error: unknown): void {
  if (finished) return;
  const text = error instanceof Error ? error.message : '';
  if (/memory|disposed|allocation/i.test(text)) { outOfMemory(); return; }
  process.stderr.write(`${error instanceof Error ? error.stack ?? text : 'unknown fault'}\n`);
  finish({ name: 'Error', message: 'The script could not go on because of a fault in the runner', line: null, column: null }, 1);
}
/** A promise failed and nobody waits for it. */
function rejected(thrown: unknown): void {
  if (!(thrown instanceof Error)) { finish(problemOf('Error', String(thrown), '')); return; }
  const noError = thrown.message.startsWith('An object was thrown from supplied code');
  const name = /^([\w$]+)(?=:|\n|$)/.exec((thrown.stack ?? '').slice(0, 200))?.[1] ?? thrown.name;
  finish(noError ? problemOf('Error', 'The script threw an object that is no error', '') : problemOf(name, thrown.message, thrown.stack ?? ''));
}
/** The body is over. What it didn't wait for but sent, or still sends because of an answer, is carried out before the end. Timers aren't waited for. */
function endWhenIdle(): void {
  if (bodyEnded && !finished) sandbox.isIdle().then((idle) => { if (idle) finish(null); }, broken);
}

const host = hostCalls({
  // After the end nothing goes out any more, so `done` is the last line.
  send: (message) => finished || server.sendLine(message),
  ended: (problem) => {
    if (problem !== '') { finish(JSON.parse(problem) as ScriptError); return; }
    bodyEnded = true;
    endWhenIdle();
  },
  tick: () => { sandbox.tick().catch(broken); },
});
const make = (): ReturnType<typeof makeSandbox> => makeSandbox(memoryMb, JSON.stringify(settings.most), host, rejected);
let sandbox = make();

function fromServer(line: string): void {
  if (finished) return;
  if (started) { sandbox.receive(line).then(endWhenIdle, broken); return; }
  started = true;
  const { start } = JSON.parse(line) as Extract<ToRunner, { type: 'start' }>;
  if (start.limits.memoryMb !== memoryMb) {
    // The setting changed while this runner waited. The limit of an isolate can't, so this script waits for a new one.
    memoryMb = start.limits.memoryMb;
    sandbox = make();
  }
  watchMemory(memoryMb, outOfMemory);
  sandbox.start(start).then((error) => { if (error) finish(error); }, broken);
}
server.send({ type: 'ready' });
