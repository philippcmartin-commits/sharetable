import { describe, expect, it } from 'vitest';
import { ScriptConsole } from '../../src/automation/scripts/console.ts';
import { hiding } from '../../src/automation/scripts/secrets.ts';
import { say, text } from '../automations/running.ts';
import { script, scriptWorld, until } from './world.ts';

const SECRET = 'p@ss/wörd "7"+x';
const { text: hide } = hiding({ KEY: SECRET });

describe('secrets in what is saved', () => {
  it.each([
    ['plain', SECRET], ['in an address', encodeURIComponent(SECRET)], ['in an address with small letters', encodeURIComponent(SECRET).replace(/%../g, (code) => code.toLowerCase())],
    ['in a form', new URLSearchParams({ a: SECRET }).toString().slice(2)], ['in JSON', JSON.stringify(SECRET).slice(1, -1)], ['in JSON in JSON', JSON.stringify(JSON.stringify(SECRET)).slice(3, -3)],
    ['in Base64', Buffer.from(SECRET).toString('base64').replace(/=+$/, '')],
  ])('are hidden %s', (_, form) => {
    expect(hide(`a ${form} b ${form}`)).toMatch(/^a \[secret KEY\].{0,2} b \[secret KEY\].{0,2}$/);
  });
  it('are hidden inside of a longer text in Base64, wherever they begin', () => {
    for (const before of ['', 'u', 'us', 'user:', 'ada@example.com:']) {
      for (const kind of ['base64', 'base64url'] as const) {
        const shown = hide(Buffer.from(`${before}${SECRET}:and more`).toString(kind));
        expect(shown).toContain('[secret KEY]');
        // What is left over reveals no more than the byte at each end.
        for (const part of shown.split('[secret KEY]')) expect(Buffer.from(part, kind).toString('latin1')).not.toContain(SECRET.slice(1, 4));
      }
    }
  });
  it('are replaced with the longest first, and a name that was put in is not touched again', () => {
    const both = hiding({ SHORT: 'abcdefgh', LONG: 'abcdefgh-and-more', ODD: '[secret ' });
    expect(both.text('abcdefgh-and-more abcdefgh [secret ')).toBe('[secret LONG] [secret SHORT] [secret ODD]');
  });
  it('are hidden in all values and keys', () => {
    expect(hiding({ KEY: 'topsecret' }).value({ topsecret: ['a topsecret', { deep: 'topsecret' }, 1, null, true] })).toEqual({ '[secret KEY]': ['a [secret KEY]', { deep: '[secret KEY]' }, 1, null, true] });
  });
  it('never reach the database, and later steps get the hidden form, too', async () => {
    const w = scriptWorld();
    w.secrets['KEY'] = SECRET;
    const first = script('log("it is " + start.secrets.KEY + " " + start.inputs.about); log(JSON.stringify(start.secrets)); output("back", start.secrets.KEY); output(start.secrets.KEY, 1);', {
      secretNames: ['KEY'], inputs: { about: text(`x ${SECRET}`), plain: say('fine') }, outputs: [{ name: 'back', type: 'string' }],
    });
    const second = script('output("same", start.inputs.back === "[secret KEY]"); throw new Error("got " + start.secrets.KEY + " " + btoa("me:1" + encodeURIComponent(start.secrets.KEY)))', { secretNames: ['KEY'], inputs: { back: { k: 'ref', from: first.id, path: ['back'] } } });
    const run = await w.run([first, second]);
    expect(run.steps[0]).toMatchObject({ status: 'succeeded', input: { about: 'x [secret KEY]', plain: 'fine' }, console: 'it is [secret KEY] x [secret KEY]\n{"KEY":"[secret KEY]"}', output: { back: '[secret KEY]', '[secret KEY]': 1 } });
    expect(run.steps[1]).toMatchObject({ status: 'failed', input: { back: '[secret KEY]' }, error: expect.stringMatching(/^Error: got \[secret KEY\] /) });
    const saved = JSON.stringify([w.db.prepare('SELECT * FROM run_steps').all(), w.db.prepare('SELECT * FROM runs').all()]);
    expect(saved).not.toContain('p@ss');
    expect(saved).not.toContain('p%40ss');
  });
  it('are given only to a script that names them', async () => {
    const w = scriptWorld();
    w.secrets['KEY'] = SECRET;
    w.secrets['OTHER'] = 'other-secret';
    expect((await w.script('output("names", Object.keys(start.secrets))', { secretNames: ['OTHER'] })).output).toEqual({ names: ['OTHER'] });
  });
});

describe('the console', () => {
  it('is saved while the script runs, only when there is something new', async () => {
    const w = scriptWorld();
    const saves: string[] = [];
    const id = w.add(w.steps([script('log("one"); await sleep(900); log("two", "warn"); log("three", "error"); await sleep(1500);')]));
    w.runner.wake();
    const seen = () => { const now = w.result(id).steps[0]?.console; if (now && saves.at(-1) !== now) saves.push(now); return w.result(id).status === 'succeeded'; };
    await until(seen);
    expect(saves).toEqual(['one', 'one\n[warning] two\n[error] three']);
  });
  const consoleWith = (secret: string, most: number) => {
    const saves: string[] = [];
    return { saves, console: new ScriptConsole({ hide: hiding({ KEY: secret }), most, save: (all) => saves.push(all) }) };
  };
  it('is cut with a note, and never through the middle of a secret', () => {
    const secret = 'abcdefghijklmnop';
    for (let before = 0; before < 40; before += 1) {
      for (const more of ['', 'x'.repeat(500)]) {
        const { console } = consoleWith(secret, 30);
        console.add('log', `${'-'.repeat(before)}${secret}${secret}${more}`);
        console.flush();
        expect(console.text).not.toMatch(/abc|nop/);
        expect(console.text.split('\n')[0]?.length).toBeLessThanOrEqual(30);
        if (before + more.length > 10) expect(console.text).toContain('[The rest is left out');
      }
    }
  });
  it('is never cut inside of a secret when its longer text became short', () => {
    const secret = Array.from({ length: 20 }, (_, nr) => `k${nr}-x`).join('');
    for (let before = 0; before < 200; before += 1) {
      const { console } = consoleWith(secret, 30);
      console.add('log', `${' '.repeat(before)}${secret.repeat(50)}`);
      expect(console.text).not.toMatch(/k\d/);
      expect(console.text.indexOf('\n')).toBe(30);
    }
    const { console } = consoleWith(secret, 30);
    console.add('log', secret.repeat(100));
    expect(console.text).toBe('[secret KEY][secret KEY][secre\n[The rest is left out: the console keeps 30 characters.]');
  });
  it('takes nothing more when it is full', () => {
    const { console, saves } = consoleWith('unused-secret', 10);
    console.add('log', '12345');
    console.add('log', '6789');
    expect(console.text).toBe('12345\n6789');
    console.add('log', '');
    console.add('log', 'more');
    console.flush();
    console.flush();
    expect(saves).toEqual(['12345\n6789\n[The rest is left out: the console keeps 10 characters.]']);
  });
});

describe('outputs', () => {
  it('are limited together, and a replaced one counts once', async () => {
    const w = scriptWorld();
    expect((await w.script('for (let nr = 0; nr < 5; nr += 1) output("a", "x".repeat(600_000)); output("b", "x".repeat(300_000));')).status).toBe('succeeded');
    expect(await w.script('output("a", "x".repeat(600_000)); output("b", "x".repeat(600_000)); await sleep(9000)')).toMatchObject({ status: 'failed', error: 'The outputs of this script are longer than 1,000,000 characters together. Save large results in records instead.' });
  });
  it('that are nested without an end fail the step, not the server', async () => {
    const run = await scriptWorld().script('await raw(\'{"type":"output","key":"deep","value":\' + "[".repeat(200_000) + "]".repeat(200_000) + "}\\n"); await sleep(9000)');
    expect(run.error).toBe('The output “deep” has lists or objects nested too deeply.');
  });
});
