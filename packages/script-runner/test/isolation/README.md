# Comparison of ways to isolate, made before the first line

The 12 scripts behind the table in `docs/decisions/003-script-isolation.md`. `cases.cjs` also runs with the finished runner, in `packages/script-runner/test/isolation.test.ts`; the two loops are in `packages/script-runner/test/limits.test.ts`.

To repeat the comparison, run in this folder: `node run.cjs child-vm,ivm-plain,child-ivm <full path of isolated-vm>`. Every line with `LEAK` is a way out. Scripts are ended after 5 seconds at the latest.
