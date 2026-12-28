import { spawn } from 'node:child_process';
import { root } from './files.ts';

if (Number.parseInt(process.versions.node, 10) < 26) {
  console.error(`This is Node ${process.versions.node}. Put Node 26 first in PATH, see CLAUDE.md.`);
  process.exit(1);
}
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

const started = Date.now();
interface Result { name: string; ok: boolean; output: string; ms: number }
const run = ([name, command]: [string, string]): Promise<Result> => new Promise((resolve) => {
  const child = spawn(command, { cwd: root, shell: true });
  let output = '';
  child.stdout.on('data', (data) => { output += data; });
  child.stderr.on('data', (data) => { output += data; });
  child.on('close', (code) => resolve({ name, ok: code === 0, output, ms: Date.now() - started }));
});
const results = await Promise.all(Object.entries(checks).map(run));
// Afterwards and alone, because a browser on a busy computer is late with everything.
results.push(await run(['flows', `${node} tools/check-flows.ts`]));
for (const { name, ok, output, ms } of results) {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} (${(ms / 1000).toFixed(1)} s)`);
  if (!ok || /^(size|borders|unused|docs|licences|holes|web|flows):/.test(output)) console.log(output.trim().replace(/^/gm, '     '));
}
if (results.some((result) => !result.ok)) process.exitCode = 1;
