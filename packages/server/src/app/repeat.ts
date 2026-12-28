interface Repeating { /** No new round starts. Resolves when the running one is over. */ stop(): Promise<void> }

/** Rounds never overlap: the time to the next one starts when a round is over. A failed round doesn't end it. */
export function repeat(wait: () => number, round: () => Promise<void>, onError: (error: unknown) => void, first: number = wait()): Repeating {
  let stopped = false;
  let running: Promise<void> = Promise.resolve();
  let timer = setTimeout(start, first);
  function start(): void {
    running = Promise.resolve().then(round).catch(onError).then(() => { if (!stopped) timer = setTimeout(start, wait()); });
  }
  return { async stop() { stopped = true; clearTimeout(timer); await running; } };
}
