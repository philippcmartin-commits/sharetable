import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { setTimeout as pause } from 'node:timers/promises';
import ivm from 'isolated-vm';
import type { ScriptError, ScriptStart } from '../../shared/src/index.ts';
import type { Host } from './inside/host.ts';
import type { Inside, setUp as SetUp } from './inside/main.ts';
import { OUR_FILE, SCRIPT_FILE, syntaxProblem } from './inside/position.ts';
import { CHECK_CODE, RUN_CODE, WORLD_CODE } from './worldCode.ts';

interface Sandbox {
  /** Runs the code. Resolves with an error of the grammar, or null when it runs. */ start(start: ScriptStart): Promise<ScriptError | null>;
  receive(line: string): Promise<void>; tick(): Promise<void>; isIdle(): Promise<boolean>;
  /** Ends whatever runs, and resolves when its thread has let go. A process that ends before that often crashes on the way out. */ stop(): Promise<void>;
}
const LONGEST_STOP_MS = 1000;
/** The thread frees its memory after it let go. */
const TIDY_UP_MS = 100;
/** For `import()`. Without the lines of this process, which tell where the program is installed. */
function noModules(): Error {
  const error = new Error('import() isn\'t available here: a script can\'t load modules.');
  error.stack = '';
  return error;
}
/** Every call into the isolate is asynchronous: it has a thread of its own, so a loop in the script never stops ours. */
type Door = { [N in keyof Inside]: ivm.Reference<Inside[N]> };

/** The whole isolate with our functions in it, ready for a script. `most` is `SCRIPT_MOST` as JSON. */
export function makeSandbox(memoryMb: number, most: string, host: Host, rejected: (error: unknown) => void): Sandbox {
  const isolate = new ivm.Isolate({ memoryLimit: memoryMb, onUnhandledRejection: rejected, importModuleDynamically: () => { throw noModules(); } });
  // Two worlds: ours, which the script can't touch, and that of the script. See `inside/world/world.ts`.
  const ours = isolate.createContextSync();
  const its = isolate.createContextSync();
  const world = its.evalSync(WORLD_CODE, { reference: true, filename: OUR_FILE });
  const check = its.evalSync(CHECK_CODE, { reference: true, filename: OUR_FILE }) as ivm.Reference<(code: string) => void>;
  const runBody = its.evalSync(RUN_CODE, { reference: true, filename: OUR_FILE }) as ivm.Reference<(...given: unknown[]) => void>;

  const main = loadModules(isolate, ours, new URL('./inside/main.ts', import.meta.url));
  const callbacks = Object.fromEntries(Object.entries(host).map(([name, run]) => [name, new ivm.Callback(run as () => unknown)]));
  const hostObject = ours.evalSync('({})', { reference: true }) as ivm.Reference<Record<string, unknown>>;
  for (const [name, run] of Object.entries(callbacks)) hostObject.setSync(name, run);
  const setUp = main.namespace.getSync('setUp', { reference: true }) as ivm.Reference<typeof SetUp>;
  const inside = setUp.applySync(undefined, [world.derefInto() as never, hostObject.derefInto() as never, most], { result: { reference: true } }) as unknown as ivm.Reference<Inside>;
  const door = Object.fromEntries((['begin', 'ended', 'receive', 'tick', 'isIdle'] as const).map((name) => [name, inside.getSync(name, { reference: true })])) as unknown as Door;

  const calls = new Set<Promise<unknown>>();
  const busy = async <T>(call: Promise<T>): Promise<T> => {
    calls.add(call);
    try { return await call; } finally { calls.delete(call); }
  };

  return {
    async start({ code, ...begin }) {
      let body: ivm.Reference<unknown>;
      try {
        // On a line of its own, so line 1 is line 1 and nothing at the end of the code can hide the bracket.
        const script = await busy(isolate.compileScript(`(async function () {\n${code}\n})`, { filename: SCRIPT_FILE, lineOffset: -1 }));
        await busy(check.apply(undefined, [code]));
        body = await busy(script.run(its, { reference: true }));
      } catch (error) {
        if (isolate.isDisposed || !(error instanceof SyntaxError)) throw error;
        return syntaxProblem(error.message);
      }
      await busy(door.begin.apply(undefined, [JSON.stringify(begin)]));
      await busy(runBody.apply(undefined, [body.derefInto(), door.ended.derefInto()]));
      return null;
    },
    async receive(line) { await busy(door.receive.apply(undefined, [line])); },
    async tick() { await busy(door.tick.apply(undefined, [])); },
    async isIdle() { return await busy(door.isIdle.apply(undefined, [])) as unknown as boolean; },
    async stop() {
      // The end of the call that brought the news of the end is on its way already.
      await pause(0);
      if (calls.size === 0 && !isolate.isDisposed) return;
      if (!isolate.isDisposed) isolate.dispose();
      await Promise.race([Promise.allSettled(calls), pause(LONGEST_STOP_MS)]);
      await pause(TIDY_UP_MS);
    },
  };
}

/** Our modules as they are, only without the types: no bundler, and line numbers stay right. */
function loadModules(isolate: ivm.Isolate, context: ivm.Context, entry: URL): ivm.Module {
  const byAddress = new Map<string, ivm.Module>();
  const addresses = new Map<ivm.Module, string>();
  const load = (address: string): ivm.Module => {
    const known = byAddress.get(address);
    if (known) return known;
    const code = stripTypeScriptTypes(readFileSync(new URL(address), 'utf8'));
    const module = isolate.compileModuleSync(code, { filename: `ours/${address.slice(address.lastIndexOf('/') + 1)}` });
    byAddress.set(address, module);
    addresses.set(module, address);
    return module;
  };
  const main = load(entry.href);
  main.instantiateSync(context, (asked, from) => load(new URL(asked, addresses.get(from)).href));
  main.evaluateSync();
  return main;
}
