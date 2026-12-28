import { constants } from 'node:os';
import { DEFAULT_SCRIPT_LIMITS, newId } from '@sharetable/shared';
import type { Id, RunStep, ScriptLimits, Step } from '@sharetable/shared';
import { afterEach } from 'vitest';
import { createAccessService } from '../../src/access/service.ts';
import type { ScriptRunner } from '../../src/automation/running/scripts.ts';
import { Scripts } from '../../src/automation/scripts/service.ts';
import type { ScriptsOptions } from '../../src/automation/scripts/service.ts';
import { createAccessStore } from '../../src/data/access/store.ts';
import type { FileFolder } from '../../src/data/files/folder.ts';
import type { RecordStore } from '../../src/data/records/store.ts';
import { runWorld, step } from '../automations/running.ts';
import type { RunWorld } from '../automations/running.ts';
import { standInCommand as standIn } from './command.ts';

export { standIn };


type ScriptStep = Extract<Step, { type: 'runScript' }>;
export const script = (code: string, more: Partial<ScriptStep> = {}): Step & { id: Id<'step'> } =>
  step({ type: 'runScript', code, inputs: {}, secretNames: [], outputs: [], ...more }) as Step & { id: Id<'step'> };
export const pause = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });
export async function until(isSo: () => boolean, ms = 10_000): Promise<void> {
  const end = performance.now() + ms;
  while (!isSo()) { if (performance.now() > end) throw new Error('It never came to that'); await pause(5); }
}

export interface ScriptWorld extends RunWorld {
  scripts: Scripts; limits: ScriptLimits; secrets: Record<string, string>; allowed: { host: string; port: number }[]; /** Processes started so far. */ started(): number;
  settings: { parallel: number; /** A setting can't be read. */ isBroken: boolean };
  /** One run of a script, to the end. */ script(code: string, more?: Partial<ScriptStep>): Promise<RunStep & { runStatus: string }>;
  /** Several steps. */ run(steps: Step[]): Promise<ReturnType<RunWorld['result']>>;
}
type Options = Partial<Pick<ScriptsOptions, 'command' | 'files' | 'network' | 'startMs' | 'idleMs' | 'priority' | 'address'>> & { limits?: Partial<ScriptLimits> } & Omit<NonNullable<Parameters<typeof runWorld>[0]>, 'limits' | 'scripts'>;

const open: Scripts[] = [];
afterEach(async () => { await Promise.all(open.splice(0).map((scripts) => scripts.stop())); });

/** The scripts of a store that exists already, for example of a server that starts again. */
export function scriptsFor(store: () => RecordStore, errors: unknown[], more: Partial<ScriptsOptions> = {}): Scripts {
  const scripts = new Scripts({
    get store() { return store(); }, files: undefined as unknown as FileFolder, address: () => 'http://localhost:4300', limits: () => DEFAULT_SCRIPT_LIMITS, parallel: () => 4, command: () => standIn(), onError: (error) => errors.push(error),
    // The whole test suite keeps all processors busy, and a process with low priority would get nothing done.
    priority: constants.priority.PRIORITY_NORMAL,
    createGate: (actor) => createAccessService({ store: createAccessStore(store().db), recordMatches: () => false }).createGate(actor, { via: 'base' }, 'automation'),
    readSecrets: () => ({}), allowedHosts: () => [], ...more,
  });
  open.push(scripts);
  return scripts;
}
/** The invented base with scripts that run in the stand-in. */
export function scriptWorld({ command = () => standIn(), limits, ...more }: Options = {}): ScriptWorld {
  const now: ScriptLimits = { ...DEFAULT_SCRIPT_LIMITS, ...limits };
  const errors: unknown[] = [];
  const own = { limits: now, secrets: {} as Record<string, string>, allowed: [] as { host: string; port: number }[], settings: { parallel: 4, isBroken: false } };
  let processes = 0;
  const later: { scripts?: Scripts } = {};
  const link: ScriptRunner = { run: (job) => (later.scripts as Scripts).run(job) };
  const w = runWorld({ ...more, scripts: link, limits: { parallelAutomations: 16 } });
  const scripts = later.scripts = scriptsFor(() => w.store, errors, {
    ...more, command: (memoryMb) => { processes += 1; return command(memoryMb); }, limits: () => ({ ...own.limits }), parallel: () => own.settings.parallel, allowedHosts: () => { if (own.settings.isBroken) throw new Error('No settings'); return own.allowed; },
    readSecrets: (_, names) => Object.fromEntries(names.map((name) => [name, own.secrets[name] ?? ''])),
  });
  const run = async (steps: Step[]) => {
    const id = w.add(w.steps(steps));
    w.runner.wake();
    await until(() => !['queued', 'running'].includes(w.result(id).status), 25_000);
    return w.result(id);
  };
  return Object.assign(w, own, {
    errors, scripts, started: () => processes, run,
    async script(code: string, step: Partial<ScriptStep> = {}) {
      const { steps: [first], status } = await run([script(code, step)]);
      if (!first) throw new Error('No step');
      return { ...first, runStatus: status };
    },
  });
}
export const someRecord = (): Id<'record'> => newId('record');
