import { spawn } from 'node:child_process';
import { root } from './files.ts';

if (Number.parseInt(process.versions.node, 10) < 26) {
  console.error(`This is Node ${process.versions.node}. Put Node 26 first in PATH, see CLAUDE.md.`);
  process.exit(1);
}
/** `flows` or `rest`: only that part, for two computers at once. Without a word: everything. */
const part = process.argv[2];
if (part !== undefined && part !== 'flows' && part !== 'rest') throw new Error(`There is no part "${part}", only "flows" and "rest"`);
/** The Node that runs this file. pnpm would start scripts with the one it was installed with. */
const node = `"${process.execPath}"`;

/** Independent of each other, so they run at the same time. */
const checks: Record<string, string> = {
  types: `${node} node_modules/typescript/bin/tsc -p tsconfig.json`,
  webTypes: `${node} node_modules/typescript/bin/tsc -p packages/web/tsconfig.json`,
  frameTypes: `${node} node_modules/typescript/bin/tsc -p packages/extension-kit/tsconfig.json`,
  web: `${node} tools/check-web.ts`,
  tests: `${node} node_modules/vitest/vitest.mjs run`,
  size: `${node} tools/check-size.ts`,
  borders: `${node} tools/check-borders.ts`,
  unused: `${node} tools/check-unused.ts`,
  texts: `${node} tools/check-texts.ts`,
  docs: `${node} tools/check-docs.ts`,
  licences: `${node} tools/check-licences.ts`,
  holes: `${node} tools/check-holes.ts`,
};

/** Takes the longest, so each of its lines is shown when it comes. */
const SHOWN_LIVE = 'flows';
const started = Date.now();
interface Result { name: string; ok: boolean; output: string; ms: number }
const run = ([name, command]: [string, string]): Promise<Result> => new Promise((resolve) => {
  const child = spawn(command, { cwd: root, shell: true });
  let output = '';
  const hear = (data: Buffer): void => { output += data; if (name === SHOWN_LIVE) process.stdout.write(data); };
  child.stdout.on('data', hear);
  child.stderr.on('data', hear);
  child.on('close', (code) => resolve({ name, ok: code === 0, output, ms: Date.now() - started }));
});
/** At once and not at the end: where the time runs out, what is known by then is there to read. */
function tell({ name, ok, output, ms }: Result): Result {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} (${(ms / 1000).toFixed(1)} s)`);
  if (name !== SHOWN_LIVE && (!ok || /^(size|borders|unused|docs|licences|holes|web):/.test(output))) console.log(output.trim().replace(/^/gm, '     '));
  return { name, ok, output, ms };
}
const results = part === 'flows' ? [] : await Promise.all(Object.entries(checks).map(async (one) => tell(await run(one))));
// Afterwards and alone, because a browser on a busy computer is late with everything.
if (part !== 'rest') results.push(tell(await run(['flows', `${node} tools/check-flows.ts`])));
if (results.some((result) => !result.ok)) process.exitCode = 1;
