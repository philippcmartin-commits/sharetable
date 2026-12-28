import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readChangelog, stepsIn } from '../../src/updates/changelog.ts';

const FILE = `# What is new

For whoever writes this: \`## 0.2.0 (2027-01-15)\`.
- not a change

## Not released yet

### Fixed

- One thing.

## 0.2.0 (2027-01-15)

### New

- Extensions, **own** parts. (step 11)
- Another one (with a bracket).
### Security

- A hole. (step 12)

## 0.1.0 (2026-12-26)
### New
- Tables.
`;

describe('the log of changes', () => {
  it('becomes versions with their changes, in the order of the file', () => {
    const versions = readChangelog(FILE);
    expect(versions).toEqual([
      { version: null, date: null, sections: [{ kind: 'fixed', lines: [{ text: 'One thing.', step: null }] }] },
      { version: '0.2.0', date: '2027-01-15', sections: [
        { kind: 'new', lines: [{ text: 'Extensions, **own** parts.', step: 11 }, { text: 'Another one (with a bracket).', step: null }] },
        { kind: 'security', lines: [{ text: 'A hole.', step: 12 }] },
      ] },
      { version: '0.1.0', date: '2026-12-26', sections: [{ kind: 'new', lines: [{ text: 'Tables.', step: null }] }] },
    ]);
    expect(readChangelog(FILE.replaceAll('\n', '\r\n'))).toEqual(versions);
    expect([...stepsIn(versions)]).toEqual([[11, '0.2.0'], [12, '0.2.0']]);
  });
  it('may have nothing below "Not released yet"', () => {
    expect(readChangelog('## Not released yet\n\n## 0.1.0 (2026-12-26)\n### New\n- A.\n')[0]).toEqual({ version: null, date: null, sections: [] });
  });
  it('is kept in this form by the file of the project', () => {
    expect(readChangelog(readFileSync(new URL('../../../../CHANGELOG.md', import.meta.url), 'utf8')).at(-1)).toMatchObject({ version: '0.1.0', date: '2026-12-26' });
  });

  const wrong = (change: (file: string) => string): string => { const changed = change(FILE); expect(changed).not.toBe(FILE); return changed; };
  it.each<[string, (file: string) => string, RegExp]>([
    ['a version without a date', (f) => f.replace(' (2027-01-15)\n\n### New', '\n\n### New'), /Line 12: “0.2.0” has to look like/],
    ['a day that doesn\'t exist', (f) => f.replace('## 0.2.0 (2027-01-15)\n\n###', '## 0.2.0 (2027-02-30)\n\n###'), /no day 2027-02-30/],
    ['a version with too few numbers', (f) => f.replace('## 0.1.0', '## 0.1'), /has to look like/],
    ['an unknown version heading', (f) => f.replace('## Not released yet', '## Unreleased'), /has to look like/],
    ['a newer version below an older one', (f) => f.replace('## 0.1.0', '## 0.3.0'), /0.3.0 can't stand below 0.2.0/],
    ['a version twice', (f) => f.replace('## 0.1.0', '## 0.2.0'), /0.2.0 can't stand below 0.2.0/],
    ['"Not released yet" further down', (f) => `${f}\n## Not released yet\n`, /stands on top/],
    ['an unknown heading', (f) => f.replace('### Fixed', '### Repaired'), /Line 8: “Repaired” is no heading/],
    ['headings in another order', (f) => f.replace('### New\n\n- Ext', '### Security\n\n- Ext'), /“Security” can't come after “Security”/],
    ['a heading twice', (f) => f.replace('### Security', '### New'), /“New” can't come after “New”/],
    ['a heading with nothing below', (f) => f.replace('- One thing.\n', ''), /Nothing stands below “Fixed”/],
    ['a version with nothing below', (f) => f.replace('### New\n- Tables.\n', ''), /Nothing is said about version 0.1.0/],
    ['a change without a heading', (f) => f.replace('### Fixed\n\n', ''), /needs a heading/],
    ['a line that is no change', (f) => f.replace('- One thing.', '- One thing.\n  and more'), /one line that begins with/],
    ['an empty change', (f) => f.replace('- One thing.', '- One thing.\n- '), /one line that begins with/],
    ['a step in the middle', (f) => f.replace('own** parts. (step 11)', 'own** (step 11) parts.'), /A step of the database/],
    ['two steps in one line', (f) => f.replace('(step 11)', '(steps 11 and 12)'), /A step of the database/],
    ['nothing at all', () => '# What is new\n', /names no version/],
  ])('refuses %s', (_, change, reason) => { expect(() => readChangelog(wrong(change))).toThrow(reason); });
});
