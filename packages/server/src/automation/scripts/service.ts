import type { Actor, Id, ScriptLimits } from '@sharetable/shared';
import { scriptBase } from '../../data/automations/scriptBase.ts';
import type { RunningStep } from '../../data/automations/secretUses.ts';
import type { FileFolder } from '../../data/files/folder.ts';
import type { Gate } from '../../data/gate.ts';
import type { RecordStore } from '../../data/records/store.ts';
import { Halt } from '../running/failures.ts';
import type { ScriptJob, ScriptResult, ScriptRunner } from '../running/scripts.ts';
import { fetcher } from './fetch/fetch.ts';
import type { FetchOptions } from './fetch/fetch.ts';
import { Places } from '../../outgoing/places.ts';
import { Runners } from './runners.ts';
import type { RunnersOptions } from './runners.ts';
import { runScript } from './script.ts';
import { hiding } from './secrets.ts';

export interface ScriptsOptions extends Omit<RunnersOptions, 'memoryMb'> {
  store: RecordStore; files: FileFolder; createGate(actor: Actor): Gate;
  /** Where the app is reached, without a slash at the end. */ address(): string;
  /** Asked for each script, because they are settings. */ limits(): ScriptLimits; /** So many scripts at once. */ parallel(): number;
  /** Throws an `AppError` for a name that doesn't exist, or that this step may not use. */ readSecrets(baseId: Id<'base'>, names: readonly string[], step: RunningStep): Record<string, string>;
  /** The exceptions for `fetch`. */ allowedHosts(baseId: Id<'base'>): readonly { host: string; port: number }[];
  /** For tests: name resolution and certificates. */ network?: Pick<FetchOptions, 'resolve' | 'ca'>;
}

/** Runs the scripts of all automations, each in a process of its own. */
export class Scripts implements ScriptRunner {
  readonly #options: ScriptsOptions;
  readonly #runners: Runners;
  readonly #places: Places;
  constructor(options: ScriptsOptions) {
    this.#options = options;
    this.#runners = new Runners({ ...options, memoryMb: () => options.limits().memoryMb });
    this.#places = new Places(() => options.parallel());
  }

  async run(job: ScriptJob): Promise<ScriptResult> {
    const { step, baseId, actor, version, signal } = job;
    const { store, createGate, files, readSecrets, allowedHosts, network, onError } = this.#options;
    const release = await this.#places.take(signal).catch(() => { throw new Halt(); });
    let gone: Promise<unknown> = Promise.resolve();
    try {
      const runner = await this.#runners.take(signal);
      gone = runner.closed;
      try {
        // Read as late as possible, so the script starts with what is true now. Somebody can have stopped the use of a secret while it waited.
        const secrets = readSecrets(baseId, step.secretNames, { automationId: actor.automationId, version, stepId: step.id });
        const hide = hiding(secrets);
        const inputs = job.inputs((value) => hide.value(value));
        const [gate, address, limits] = [createGate(actor), this.#options.address(), this.#options.limits()];
        const start = { code: step.code, inputs, secrets, base: scriptBase(store, gate, baseId, address), limits };
        const fetch = fetcher({ baseId, store, files, gate, address, allowed: allowedHosts(baseId), limits, ...network });
        job.begin();
        this.#runners.prepare();
        return await runScript({ runner, start, limits, hide, declared: step.outputs, signal, calling: { store, gate, address, turns: job.turns, limits, fetch, onError }, onConsole: job.onConsole });
      } finally { runner.kill(); }
    } finally { void gone.then(release); }
  }
  /** After the last run has ended: no runner stays behind. */
  stop(): Promise<void> { return this.#runners.stop(); }
}
