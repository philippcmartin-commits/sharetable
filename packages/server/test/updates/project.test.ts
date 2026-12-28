import { describe, expect, it } from 'vitest';
import { projectIn } from '../../src/updates/project.ts';
import { newerThan, releasesIn } from '../../src/updates/releases.ts';

const HOME = { owner: 'invented-owner', name: 'Share.Table_1' };

describe('where the project lies', () => {
  it.each([
    'invented-owner/Share.Table_1', 'github:invented-owner/Share.Table_1', 'https://github.com/invented-owner/Share.Table_1', 'git+https://github.com/invented-owner/Share.Table_1.git',
    { type: 'git', url: 'git+https://github.com/invented-owner/Share.Table_1.git' }, { url: 'https://github.com/invented-owner/Share.Table_1/' },
  ])('is read from %j', (repository) => { expect(projectIn({ repository })).toEqual(HOME); });
  it.each([
    undefined, null, '', 7, {}, { url: 3 }, 'name', 'gitlab:a/b', 'https://gitlab.com/a/b', 'http://github.com/a/b', 'https://github.com.example.com/a/b', 'https://github.com@example.com/a/b', 'https://github.com:8443/a/b',
    'a/..', 'a/.', '../b', 'a/b/c', 'a/b?x=1', 'a/b#c', 'a/b c', 'a%2Fb/c', '-a/b', 'a/b\nc',
  ])('is nowhere for %j', (repository) => { expect(projectIn({ repository })).toBeNull(); });
  it('is nowhere without a manifest', () => { expect([projectIn(null), projectIn([]), projectIn('a/b')]).toEqual([null, null, null]); });
});

describe('the list of releases', () => {
  const one = (tag_name: unknown, more: object = {}) => ({ tag_name, draft: false, prerelease: false, published_at: '2027-02-01T10:00:00Z', body: 'Text', html_url: 'https://elsewhere.example/bad', ...more });
  it('counts only finished versions, the newest first, each once', () => {
    const list = [one('v0.3.0'), one('v0.10.0'), one('v0.3.0', { body: 'again' }), one('v1.0.0', { draft: true }), one('v1.0.0', { prerelease: true }), one('1.0.0'), one('v1.0.0-beta'), one('v1.0'), one('v1.0.0/../x'), one(7), null, 'v9.0.0', {}];
    expect(releasesIn(list)).toEqual([{ version: '0.10.0', date: '2027-02-01', text: 'Text' }, { version: '0.3.0', date: '2027-02-01', text: 'Text' }]);
    expect([releasesIn({ message: 'Not Found' }), releasesIn(null), releasesIn('[]')]).toEqual([null, null, null]);
  });
  it('is cut and cleaned, and what has another form than expected is left out', () => {
    const [found] = releasesIn([one('v0.3.0', { published_at: 'soon', body: `a\u202Eb\u0000c\r\n\u2066d\u200B\te${'x'.repeat(30_000)}` })]) ?? [];
    expect([found?.date, found?.text.slice(0, 9), found?.text.length]).toEqual([null, 'abc\nd\texx', 20_000]);
    expect(releasesIn([one('v0.3.0', { body: null })])).toEqual([{ version: '0.3.0', date: '2027-02-01', text: '' }]);
  });
  it('names what is newer, marks repairs and security, and makes the address itself', () => {
    const releases = releasesIn([one('v0.4.0', { body: '### New\n- A security door' }), one('v0.3.2', { body: '### Fixed\n- a\n\n### Security\n\n- b' }), one('v0.3.1'), one('v0.2.9', { body: '### Security\n- old' })]) ?? [];
    const newer = newerThan('0.3.1', releases, HOME);
    expect(newer.map(({ version, isSecurity, isRepair, address }) => [version, isSecurity, isRepair, address])).toEqual([
      ['0.4.0', false, false, 'https://github.com/invented-owner/Share.Table_1/releases/tag/v0.4.0'],
      ['0.3.2', true, true, 'https://github.com/invented-owner/Share.Table_1/releases/tag/v0.3.2'],
    ]);
    // An own version made from 0.3.1 counts as that.
    expect(newerThan('0.3.1-ours.4', releases, HOME).map(({ version }) => version)).toEqual(['0.4.0', '0.3.2']);
    expect(newerThan('0.4.0', releases, HOME)).toEqual([]);
  });
});
