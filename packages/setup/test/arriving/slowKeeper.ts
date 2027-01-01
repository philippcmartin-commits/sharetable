import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';

/** A keeper that needs long to put the tables back, as with many GB: `slowKeeper.ts <folder of the program> <milliseconds for each file>`. With `above` nobody watches it. */
const [, , folder = '', wait = '0', where = 'below'] = process.argv;
const real = fs.copyFileSync;
fs.copyFileSync = (from: fs.PathLike, to: fs.PathLike) => {
  if (String(to).endsWith('.back')) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Number(wait));
  real(from, to);
};
syncBuiltinESMExports();
const { run } = await import('../../src/run.ts');
const { Place } = await import('../../src/place.ts');
const { NEXT } = await import('../../src/arriving/keepNext.ts');
const end = new AbortController();
process.on('disconnect', () => { end.abort(); });
process.channel?.unref();
process.exitCode = await run(new Place(folder), { wellMs: 100, isBelow: where === 'below', signal: end.signal }) === 'next' ? NEXT : 0;
