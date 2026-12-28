import { closeSync, fstatSync, openSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { faultIn, faultText } from '../../../shared/src/reports/fault.ts';
import type { LoggedFault, Report } from '../../../shared/src/reports/report.ts';
import type { Place } from '../place.ts';

/** The newest lines are at the end, and a log may have megabytes. */
const LOOKED_AT = 200_000;
const MOST = 5;

/** '' if there is no log, or none that may be read. A report without it is better than none. */
function endOf(path: string): string {
  let file;
  try { file = openSync(path, 'r'); } catch { return ''; }
  try {
    const { size } = fstatSync(file);
    const bytes = Buffer.alloc(Math.min(size, LOOKED_AT));
    const text = bytes.toString('utf8', 0, readSync(file, bytes, 0, bytes.length, size - bytes.length));
    return size > LOOKED_AT ? text.slice(text.indexOf('\n') + 1) : text;
  } catch { return ''; } finally { closeSync(file); }
}
/** One that came again and again stands there once, with the time of the last. */
function newest(faults: readonly LoggedFault[]): LoggedFault[] {
  const seen = new Map<string, LoggedFault>();
  for (const fault of faults) { const text = faultText(fault); seen.delete(text); seen.set(text, fault); }
  return [...seen.values()].slice(-MOST);
}
/** As `../run.ts` writes it: a time, and what the server said, often in several lines. */
function ofProgram(text: string): LoggedFault[] {
  return text.split(/^(?=\d{4}-\d\d-\d\dT[\d:.]+Z )/m).flatMap((entry) => {
    const [, at = '', said = ''] = /^(\S+Z) (.*)$/s.exec(entry) ?? [];
    return /Error\b|\b[Ff]ailed\b|^The server ended\b/.test(said) ? [{ at, ...faultIn(said) }] : [];
  });
}
/** As the server writes it (`packages/server/src/app/logFile.ts`). Of the whole line only the time and the error are looked at: beside them are IDs. */
function ofServer(text: string): LoggedFault[] {
  return text.split('\n').flatMap((line) => {
    try {
      const { at, error } = JSON.parse(line) as { at?: unknown; error?: unknown };
      return typeof error === 'string' ? [{ at: String(at), ...faultIn(error) }] : [];
    } catch { return []; }
  });
}

/** The last errors of the ShareTable on this computer, with only what is known to be harmless. */
export const lastErrors = (place: Place): NonNullable<Report['logs']> => (!place.isInstalled ? [] : [
  // no text
  { name: 'the log of the program', faults: newest(ofProgram(endOf(place.log))) },
  // no text
  { name: 'the log of the server', faults: newest(ofServer(endOf(join(place.settings.data, 'logs', 'server.log')))) },
]);
