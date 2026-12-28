import { send } from './calls.ts';
import { most } from './host.ts';
import { showAll } from './show.ts';
import { missing } from './missing.ts';

let written = 0;
let full = false;
function write(level: 'log' | 'info' | 'warn' | 'error', values: readonly unknown[]): void {
  if (full) return;
  const text = showAll(values);
  if (written + text.length > most.console) {
    full = true;
    send({ type: 'log', level: 'warn', text: `The console is full (${most.console} characters). What the script writes from here on is left out.` });
    return;
  }
  written += text.length;
  send({ type: 'log', level, text });
}

export const console = {
  log(...values: unknown[]): void { write('log', values); },
  info(...values: unknown[]): void { write('info', values); },
  warn(...values: unknown[]): void { write('warn', values); },
  error(...values: unknown[]): void { write('error', values); },
  debug(...values: unknown[]): void { write('log', values); },
  ...missing('console'),
};
