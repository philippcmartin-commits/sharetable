# script-runner

Runs the script of one automation step in `isolated-vm`, inside a child process with Node's permission model (decision 003). What a script can do is decision 016.

## For the server

`runnerCommand(memoryMb)` gives `{ program, args, env }`. Start it with `spawn(program, args, { env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })`. One JSON on each line in both directions, the messages are in `packages/shared/src/automation/scriptProtocol.ts`.

- `ready` comes when everything is loaded. Then exactly one `start`. A runner is never used twice.
- `done` is the last line, then the process ends by itself, always. The exit code is 0, or `SCRIPT_EXIT_MEMORY` when the memory was full (`done` comes before it if there is still time). If a process ends without `done`, V8 itself gave up: treat it like full memory when the code says so, else as a fault. stderr says more.
- When stdin closes the runner ends at once, also in the middle of a loop.
- The time limit is the server's: end the process. The runner only checks memory and the sizes in `SCRIPT_MOST`; the server has to check all of them again.
- The memory limit is fixed when an isolate is made. If `start` brings another than `runnerCommand` got, the runner makes a new isolate first, which takes about 0.2 s.

## When a script is over

When its code has ended and no call is under way that it still wants. Calls that nobody awaited are therefore carried out and their errors count, and what follows from their answers goes on too: `main();` without `await` works. Timers aren't waited for. After an error, or a promise that failed and that nobody awaits, nothing more is sent and `done` comes at once; what was sent before is with the server.
A fetch that was stopped by its signal isn't waited for either; the server may still finish it.

## Files

| In `src` | Job |
|---|---|
| `index.ts` | What the server and the app import |
| `command.ts` | Program, arguments and environment to start a runner |
| `main.ts` | The process: takes `start`, sends `done`, ends itself |
| `server.ts` | Lines in and out |
| `isolate.ts` | Makes the isolate, loads `inside` into it without a bundler, compiles the code of the step |
| `worldCode.ts` | The few lines that run in the world of the script |
| `hostCalls.ts` | What the inside can ask of this process: send, wake, random bytes, addresses |
| `memory.ts` | Watches the process as a whole |
| `reference.ts` | All functions as data, for completion and help in the editor. No imports, so the browser can load it |
| `inside` | Everything that runs in the isolate, see its README |

`test/support/server.ts` is a small stand-in for the server; all tests go through the real process. `test/isolation` has the first comparison of ways to isolate, whose cases run in `test/isolation.test.ts`.

## Numbers

From `node packages/script-runner/test/measure.ts` on the computer it was developed on, 2026-12-26: 0.3 s from start to `ready`; a waiting runner takes 86 MB, 46 MB of it its own; 50,000 records with 10 fields are read in 0.4 s, all their cells looked at in 0.6 s, with 185 MB.
