import { fileURLToPath } from 'node:url';
import type { RunnerCommand } from '../../src/automation/scripts/process.ts';

/** Starts the stand-in. `mode`: how it misbehaves before a script comes. `flags`: of Node. */
export const standInCommand = (mode = 'fine', ...flags: string[]): RunnerCommand =>
  ({ program: process.execPath, args: [...flags, fileURLToPath(new URL('standIn.ts', import.meta.url)), mode], env: { SystemRoot: process.env['SystemRoot'] ?? '', TZ: 'UTC' } });
