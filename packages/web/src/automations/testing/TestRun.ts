import type { Id, RunView } from '@sharetable/shared';
import { isPassing } from '../../api/patiently.ts';
import { createStore } from '../../state/store.ts';
import type { Store } from '../../state/store.ts';
import type { StepId } from '../draft/tree.ts';
import { isOver } from './results.ts';

interface TestState { stage: 'none' | 'starting' | 'running' | 'over'; onlyStep: StepId | null; run: RunView | null; error: unknown }
/** The requests this needs, so tests can stand in for the server. */
interface TestServer { start(ask: { recordId: Id<'record'> | null; stepId: StepId | null; earlier: Id<'run'> | null }): Promise<Id<'run'>>; read(runId: Id<'run'>): Promise<RunView>;
  stop(runId: Id<'run'>): Promise<unknown> }
const FIRST_MS = 250;
const MOST_MS = 2000;
const NOTHING: TestState = { stage: 'none', onlyStep: null, run: null, error: null };

/** The last test of the automation that is open. Its results stay at the steps until the next one. */
export class TestRun {
  readonly state: Store<TestState> = createStore<TestState>(NOTHING);
  readonly #server: TestServer;
  #turn = 0;
  #timer: ReturnType<typeof setTimeout> | undefined;
  /** A test of one step takes what the steps before it gave in this run. */ #whole: Id<'run'> | null = null;
  constructor(server: TestServer) { this.#server = server; }
  get hasEarlier(): boolean { return this.#whole !== null; }

  async start(stepId: StepId | null, recordId: Id<'record'> | null): Promise<void> {
    const mine = ++this.#turn;
    clearTimeout(this.#timer);
    this.state.set({ stage: 'starting', onlyStep: stepId, run: null, error: null });
    try {
      const runId = await this.#server.start({ recordId, stepId, earlier: stepId === null ? null : this.#whole });
      if (mine !== this.#turn) return;
      if (stepId === null) this.#whole = runId;
      await this.#follow(runId, mine, FIRST_MS);
    } catch (error) { if (mine === this.#turn) this.state.set((now) => ({ ...now, stage: 'over', error })); }
  }
  async stop(): Promise<void> { const { run, stage } = this.state.get(); if (run && stage === 'running') await this.#server.stop(run.id); }
  close(): void { this.#turn += 1; clearTimeout(this.#timer); }

  async #follow(runId: Id<'run'>, mine: number, wait: number): Promise<void> {
    let run: RunView | null = null;
    // While the server is away the run goes on, so the question is only asked again.
    try { run = await this.#server.read(runId); } catch (error) { if (!isPassing(error)) throw error; }
    if (mine !== this.#turn) return;
    if (run) this.state.set((now) => ({ ...now, run, stage: isOver(run.status) ? 'over' : 'running' }));
    if (run && isOver(run.status)) return;
    this.#timer = setTimeout(() => { this.#follow(runId, mine, Math.min(MOST_MS, wait * 1.5)).catch((error: unknown) => { if (mine === this.#turn) this.state.set((now) => ({ ...now,
      stage: 'over', error })); }); }, wait);
  }
}
