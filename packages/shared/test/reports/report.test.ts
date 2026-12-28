import { describe, expect, it } from 'vitest';
import { browserIn, systemIn } from '../../src/reports/browser.ts';
import { faultOf } from '../../src/reports/fault.ts';
import { mailWith, reportsToIn } from '../../src/reports/mail.ts';
import { reportText } from '../../src/reports/report.ts';
import { SECRETS, secretsIn } from './secrets.ts';

const given = { version: '0.3.0', system: 'Windows 11', browser: 'Edge 143', where: 'help', now: new Date('2026-12-28T10:20:30Z'), fault: null, doing: '' };

describe('the text of a report', () => {
  it('has these parts and no others', () => {
    const fault = faultOf(Object.assign(new TypeError('x is not a function'), { stack: '' }));
    expect(reportText({ ...given, fault, doing: ' I moved a card. \n', logs: [{ name: 'the log', faults: [{ ...fault, at: '2026-12-28T10:19:00.123Z' }, { ...fault, at: SECRETS.person }] }, { name: 'nothing', faults: [] }] })).toBe([
      'ShareTable 0.3.0', 'System: Windows 11', 'Browser: Edge 143', 'Where: help', 'Time: 2026-12-28 10:20 UTC', '', 'What I say about it:', 'I moved a card.', '', 'What happened:', 'TypeError: … is not a function',
      '', 'Last errors in the log:', '2026-12-28 10:19 TypeError: … is not a function', 'at some time TypeError: … is not a function',
    ].join('\n'));
    expect(reportText(given).split('\n')).toHaveLength(5);
  });
  it.each(Object.values(SECRETS))('takes no version from %j', (version) => { expect(secretsIn(reportText({ ...given, version }))).toEqual([]); });
});

describe('browser and system', () => {
  it.each([
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0', '15.0.0', 'Edge 143', 'Windows 11'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/143.0.0.0 Safari/537.36', '10.0.0', 'Chrome 143', 'Windows 10'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:145.0) Gecko/20100101 Firefox/145.0', '', 'Firefox 145', 'Windows 10 or 11'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15', '', 'Safari 26.1', 'Mac'],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1', '', 'Safari 18.6', 'iOS 18.6'],
    ['Mozilla/5.0 (Linux; Android 15; Mira Okafor Phone) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36', '', 'Chrome 143', 'Android 15'],
    [Object.values(SECRETS).join(' '), SECRETS.person, 'unknown', 'unknown'],
  ])('%s', (agent, windows, browser, system) => { expect([browserIn(agent), systemIn(agent, windows)]).toEqual([browser, system]); });
});

describe('the mail', () => {
  it.each([
    [{ bugs: { email: 'reports@example.org' } }, 'reports@example.org'], [{ bugs: { email: 'a.b+c@mail.example.org' } }, 'a.b+c@mail.example.org'], [{}, null], [null, null], [{ bugs: 'https://example.org' }, null], [{ bugs: { url: 'x' } }, null],
    [{ bugs: { email: 'a@example.org,b@example.org' } }, null], [{ bugs: { email: 'a@example.org?bcc=b@example.org' } }, null], [{ bugs: { email: 'a@example.org\nb' } }, null], [{ bugs: { email: 7 } }, null],
  ])('goes to %j', (manifest, to) => { expect(reportsToIn(manifest)).toBe(to); });

  const mail = (text: string) => mailWith({ to: 'a+b@example.org', subject: 'Error & more', text, instead: 'Paste it' });
  it('has all of it, with every sign as it was', () => {
    const { href, isWhole } = mail('50 % & ?x=1#\nnew line ä \ud800');
    expect(href).toBe('mailto:a%2Bb@example.org?subject=Error%20%26%20more&body=50%20%25%20%26%20%3Fx%3D1%23%0D%0Anew%20line%20%C3%A4%20%EF%BF%BD');
    expect(isWhole).toBe(true);
  });
  it('never gets longer than a mail program takes, counted as it is sent', () => {
    const around = mail('').href.length;
    expect([mail('x'.repeat(2000 - around)), mail('x'.repeat(2001 - around))].map(({ href, isWhole }) => [href.length, isWhole])).toEqual([[2000, true], [mail('Paste it').href.length, false]]);
    expect(mail('ä'.repeat(400)).isWhole).toBe(false);
    expect(mail('ä'.repeat(400)).href).toContain('Paste%20it');
  });
});
