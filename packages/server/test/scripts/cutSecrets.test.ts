import { describe, expect, it } from 'vitest';
import { SCRIPT_CUT } from '@sharetable/shared';
import { runnerCommand } from '../../../script-runner/src/index.ts';
import { hiding } from '../../src/automation/scripts/secrets.ts';
import { tables } from '../records/fixture.ts';
import { scriptWorld } from './world.ts';

const real = { command: runnerCommand };
// 40 characters like a usual key, and a long one like a token.
const KEY = 'made_up_Zq81mWv7LkP0sTg93bXcN5yRfHd2JeAu';
const LONG = `eyJhbGciOiJIUzI1NiJ9.${'Ab3dE6gH9jK2mN5pQ8sT1vW4yZ7'.repeat(8)}.sIgNaTuRe`;

describe('a secret that the runner cuts before the server hides it is not shown in parts', () => {
  it.each([
    ['console at the limit of a text', `console.log("x".repeat(19_970) + input.secret("KEY"));`],
    ['console of an object with a long text', `console.log({ answer: "x".repeat(9_970) + input.secret("KEY") });`],
    ['several values', `console.log("x".repeat(19_969), input.secret("KEY"));`],
    ['message of an error', `throw new Error("x".repeat(4_970) + input.secret("KEY"));`],
    ['stack of an error', `console.log(new Error("x".repeat(9_970) + input.secret("KEY")));`],
    ['name of a table', `base.getTable(input.secret("LONG"));`],
    ['name of a secret', `input.secret(input.secret("LONG"));`],
    ['name of an error', `const e = new Error("no"); e.name = input.secret("LONG"); throw e;`],
    ['name of a function', `const o = { [input.secret("LONG")]: () => 1 }; console.log(o);`],
    ['name of a field', `await base.getTable("${tables.projects}").createRecordAsync({ [input.secret("LONG")]: 1 });`],
    ['a value of a select', `await base.getTable("${tables.projects}").selectRecordsAsync({ fields: [input.secret("LONG")] });`],
  ])('%s', async (_, code) => {
    const w = scriptWorld(real);
    w.secrets['KEY'] = KEY; w.secrets['LONG'] = LONG;
    const run = await w.script(code, { secretNames: ['KEY', 'LONG'] });
    const saved = JSON.stringify([w.db.prepare('SELECT * FROM run_steps').all(), w.db.prepare('SELECT * FROM runs').all()]);
    const seen = [KEY, LONG].map((secret) => { let n = 0; while (n < secret.length && saved.includes(secret.slice(0, n + 1))) n += 1; return n; });
    expect(seen[0]).toBeLessThan(8);
    expect(seen[1]).toBeLessThan(8);
  });
});

describe('nothing says how much of a secret somebody has guessed', () => {
  const same = (length: number): string => KEY.slice(0, length - 1) + (KEY[length - 1] === 'x' ? 'y' : 'x');
  const lengths = Array.from({ length: KEY.length - 1 }, (_, nr) => nr + 1);
  it('a beginning stays as it is, whatever comes after it', () => {
    for (const length of lengths) for (const guess of [KEY.slice(0, length), Buffer.from(KEY.slice(0, length)).toString('hex'), encodeURIComponent(KEY.slice(0, length))]) {
      for (const after of ['', '…', ' and more']) expect(hiding({ KEY }).text(`Now at ${guess}${after}`)).toBe(`Now at ${guess}${after}`);
    }
  });
  it('before the sign of a cut as much is gone with a right beginning as with a wrong one, also if the sign is a lie', () => {
    const before = 'x'.repeat(200);
    for (const length of lengths) {
      const [right, wrong] = [KEY.slice(0, length), same(length)].map((guess) => hiding({ KEY }).text(`${before}${guess}${SCRIPT_CUT} end`));
      expect(right).toBe(wrong);
      expect(right).toMatch(/^x+… end$/);
    }
    expect(hiding({}).text(`all${SCRIPT_CUT}`), 'without a secret nothing is lost').toBe('all…');
  });
  it('a secret that is whole is hidden also where a part of it would be taken away', () => {
    for (let after = 0; after < 100; after += 1) expect(hiding({ KEY }).text(`${'-'.repeat(200)}${KEY}${'-'.repeat(after)}${SCRIPT_CUT}`)).toMatch(/^-+(\[(s(e(c(r(e(t( (K(E(Y(\]-*)?)?)?)?)?)?)?)?)?)?)?)?…$/);
  });
  it('and whether it was too much to look through depends on the length alone', () => {
    const until = (piece: string): number => {
      const hide = hiding({ KEY });
      const text = piece.repeat(Math.floor(4_000_000 / piece.length));
      for (let round = 1; ; round += 1) { hide.text(text); if (hide.gaveUp || round > 200) return round; }
    };
    expect(until(KEY.slice(0, 8))).toBe(until('nothing!'));
  });
});

describe('usual codings', () => {
  const odd = 'pa|ss^wo{rd}`q"<x>#y';
  it.each([
    ['query of URL', new URL(`https://x.example/?k=${odd.replace('#', '%23')}`).search.slice(3)],
    ['searchParams.set', (() => { const u = new URL('https://x.example/'); u.searchParams.set('k', odd); return u.search.slice(3); })()],
    ['path of URL', new URL(`https://x.example/${odd.replace('#', '%23')}`).pathname.slice(1)],
    ['user of URL', (() => { const u = new URL('https://x.example/'); u.username = odd; return u.username; })()],
    ['hex', Buffer.from(odd).toString('hex')],
    ['html', odd.replace('<', '&lt;').replace('>', '&gt;').replace('"', '&quot;')],
  ])('%s', (_, form) => {
    const shown = hiding({ KEY: odd }).text(`a ${form} b`);
    expect(shown).toContain('[secret KEY]');
  });
});

describe('time on the thread of the server', () => {
  it.each([[1], [2], [4], [8]])('a secret of %i characters', (length) => {
    const secret = 'abcdefgh'.slice(0, length);
    const hide = hiding(Object.fromEntries(Array.from({ length: 50 }, (_, nr) => [`K${nr}`, nr === 0 ? secret : `other-secret-${nr}-"ü`])));
    const text = secret.repeat(Math.floor(10_000_000 / length));
    const begin = performance.now();
    hide.text(text);
  });
});

describe('what only looks like a secret stays as it is, because later steps go on with it', () => {
  const HOOK = 'https://hooks.example.com/services/T00/B00/abcdefgh';
  it.each([[HOOK, 'https://hooks.example.com'], [HOOK, 'see https://'], ['customer_4711', 'customer'], ['password123', 'password'], [HOOK, 'https://hooks.example.com…']])('%s: %s', (secret, text) => {
    expect(hiding({ KEY: secret }).value({ [text]: [text] })).toEqual({ [text]: [text] });
  });
  it('through a real script, with the names of its outputs', async () => {
    const w = scriptWorld(real);
    w.secrets['HOOK'] = HOOK; w.secrets['PASS'] = 'customer_4711';
    const run = await w.script('output.set("customer", "Miller"); output.set("site", "https://hooks.example.com"); console.log("Calling https://hooks.example.com")', { secretNames: ['HOOK', 'PASS'] });
    expect([run.output, run.console]).toEqual([{ customer: 'Miller', site: 'https://hooks.example.com' }, 'Calling https://hooks.example.com']);
  });
  it('a secret that a script turned into a number is hidden, other numbers are not', () => {
    expect(hiding({ PIN: '4711081542', SHORT: '4711' }).value([4711081542, 4711, 4711081543])).toEqual(['[secret PIN]', 4711, 4711081543]);
  });
});
it('the log does not get the end of a secret when a runner writes a lot before it dies', async () => {
  const w = scriptWorld();
  w.secrets['KEY'] = KEY;
  for (const before of [0, 1980, 3980, 4100]) await w.script(`process.stderr.write("x".repeat(${before}) + start.secrets.KEY + "y".repeat(3000)); await sleep(300); process.exit(9)`, { secretNames: ['KEY'] });
  const log = w.errors.map(String).join('\n');
  expect(log).toContain('xxxx');
  expect(log).not.toContain(KEY.slice(0, 8));
  expect(log).not.toContain(KEY.slice(-8));
});
