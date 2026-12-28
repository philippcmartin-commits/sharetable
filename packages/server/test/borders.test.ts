import { describe, expect, it } from 'vitest';
import { bordersBroken } from '../../../tools/check-borders.ts';

describe('the border check itself', () => {
  it.each([
    ['packages/server/src/http/records.ts', "import { openDatabase } from '../db/open.ts';"],
    ['packages/server/src/http/records.ts', "import { DatabaseSync } from 'node:sqlite';"],
    ['packages/server/src/automation/x.ts', "const db = await import('../db/open.ts');"],
    ['packages/server/src/automation/x.ts', "import '../db/open.ts';"],
    ['packages/server/src/formula/parse.ts', "import { records } from '../data/records.ts';"],
    ['packages/shared/src/model/ids.ts', "import { randomBytes } from 'node:crypto';"],
    ['packages/web/src/app.ts', "import { x } from '../../server/src/data/x.ts';"],
    ['packages/server/src/data/utils.ts', ''],
    ['packages/server/src/http/a.ts', "import{DatabaseSync}from'node:sqlite'"],
    ['packages/server/src/http/a.ts', "const s = process.getBuiltinModule('node:sqlite');"],
    ['packages/server/src/http/a.ts', "const s = require('node:sqlite');"],
    ['packages/server/src/http/a.ts', 'const s = await import(`node:sqlite`);'],
    ['packages/server/src/http/a.ts', "const n = 'node:' + 'sqlite'; await import(n);"],
    ['packages/server/src/data/index.ts', "export { openDatabase } from '../db/open.ts';"],
    ['packages/server/src/jobs/a.ts', "import { x } from '../http/a.ts';"],
    ['packages/web/src/app.ts', "import { x } from '@sharetable/server';"],
    ['packages/web/src/app.ts', "import { startWith } from '@sharetable/script-runner';"],
    ['packages/web/src/app.ts', "import { x } from '../../script-runner/src/main.ts';"],
    ['packages/server/src/http/a.mjs', "import { DatabaseSync } from 'node:sqlite';"],
    ['packages/server/src/http/a.mts', "import { DatabaseSync } from 'node:sqlite';"],
    ['packages/server/src/http/a.ts', "import Database from 'better-sqlite3';"],
    ['packages/server/src/data/index.ts', "import { openDatabase } from '../db/open.ts'; export const open = openDatabase;"],
    ['packages/server/src/data/index.ts', "import { openDatabase } from '../db/open.ts'; export { openDatabase };"],
    ['packages/server/src/data/index.ts', "import * as d from '../db/open.ts'; export default d;"],
    ['packages/script-runner/src/a.ts', "import { x } from '../../server/src/access/a.ts';"],
  ])('refuses %s with %s', (path, source) => { expect(bordersBroken(path, source).length).toBeGreaterThan(0); });
  it('lets the app use the reference of scripts, which is plain data', () => {
    expect(bordersBroken('packages/web/src/a.ts', "import { SCRIPT_REFERENCE } from '@sharetable/script-runner/reference';")).toEqual([]);
  });
  it('is not irritated by comments and texts', () => {
    expect(bordersBroken('packages/web/src/a.ts', "export const text = 'These steps require (admin) rights';")).toEqual([]);
    expect(bordersBroken('packages/server/src/http/a.ts', "// import { x } from '../db/open.ts';\n/* require('node:sqlite') */ export {};")).toEqual([]);
  });
  it('allows the data layer to use the database', () => {
    expect(bordersBroken('packages/server/src/data/records.ts', "import { inTransaction } from '../db/open.ts';")).toEqual([]);
  });
});
