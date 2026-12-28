# 003 Script isolation

**Decision.** Each script runs in `isolated-vm` 7 inside its own child process with Node's permission model. The process may read only its own program files. It has no environment variables of ours and talks to the server only through the messages in `packages/shared/src/automation/scriptProtocol.ts`. They go over standard input and output, one JSON per line: with Node's own channel, a broken line from a runner would crash the server.

**Tested** on 2026-12-25 with Node 26.7, the same 12 scripts for each setup:

| | Child process with `node:vm` | `isolated-vm` alone | Both together |
|---|---|---|---|
| Normal and async code, time zones | works | works | works |
| Reaching Node's `process` | **possible** | blocked | blocked |
| Reading a file, starting a program, network | refused by Node | blocked | blocked |
| Sending a signal to the server process | **possible** | blocked | blocked |
| Endless loop | stopped after 2 s | stopped after 2 s | stopped after 2 s |
| Endless loop with `await` | only by ending the process | stopped after 2 s | stopped after 2 s |
| Filling the memory | process ends | script ends | script ends |

The first setup is out: a script could end any program of this Windows account. With both together, someone who breaks out of `isolated-vm` still lands in a process that can't read files, start programs or use the network. They could still send signals to other processes.

**Costs.** 0.35 s to start. One runner is kept ready, so the first script doesn't wait for it. A runner is never used twice.

**Limits.** This is no guarantee against a hostile author. Editing scripts is a permission for trusted people, and the help says so.

**Fetch** happens in the server. It resolves the name once, refuses this computer, the local network and link-local addresses unless the base allows the host and port, connects to exactly the address it checked, and repeats the check for every redirect.
