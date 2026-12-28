import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { InstalledVersion } from '@sharetable/shared';
import { SECRETS, secretsIn } from '../../../shared/test/reports/secrets.ts';
import { ApiError } from '../../src/api/ApiError.ts';
import { ReportButton } from '../../src/reports/ReportButton.tsx';
import { whereIs } from '../../src/reports/where.ts';
import { written } from '../../src/reports/written.ts';
import { placeFrom } from '../../src/state/place.ts';

const at = (path: string, hash = ''): string => whereIs(placeFrom(path, hash));
const id = (kind: string): string => `${kind}ABCDEFGHIJKLMN`;

describe('where it happened', () => {
  it.each([
    ['/', 'home'], [`/${id('app')}/${id('tbl')}/${id('viw')}`, 'base, tables'], [`/${id('app')}/${id('tbl')}/${id('viw')}/${id('rec')}`, 'base, tables, a record is open'],
    [`/${id('app')}/automations/${id('wfl')}/runs/${id('run')}`, 'base, automations, history of runs'], [`/i/${id('app')}/${id('itf')}/${id('pag')}/${id('rec')}`, 'interface, a record is open'],
    ['/admin/users', 'admin, users'], ['/admin/mira-okafor', 'admin'], ['/help/mira-okafor', 'help'], [`/move-in/${id('wsp')}/csv`, 'movingIn, csv'],
  ])('%s is %s', (path, name) => { expect(at(path)).toBe(name); });
  it('is never an ID, or what stands behind the "#"', () => {
    for (const path of ['/invite', '/reset', '/join', '/setup', '/first-steps', `/${id('app')}`, `/access/${id('wsp')}`, `/extensions/${id('wsp')}/${id('ext')}`]) {
      const name = at(path, `#${SECRETS.linkSecret}`);
      expect([secretsIn(name), name.includes('ABCDEF')], path).toEqual([[], false]);
    }
  });
});

describe('the report of the app', () => {
  const given = { where: 'help', version: '0.3.0', now: new Date('2026-12-28T10:20:30Z') };
  it('has nothing private in it, whatever went wrong', () => {
    for (const secret of Object.values(SECRETS)) {
      for (const error of [new Error(`Minified React error #31; visit https://react.dev/errors/31?args[]=object%20with%20keys%20%7B${secret}%7D`), new TypeError(secret), new ApiError('conflict', `“${secret}” exists already`), { secret }, secret]) {
        expect(secretsIn(written({ ...given, error })), secret).toEqual([]);
      }
    }
    expect(written({ ...given, error: new ApiError('conflict', 'There is no table') })).toMatch(/What happened:\nApiError conflict(\n {2}at |$)/);
  });
  it('without a fault has only what the person says', () => {
    expect(written({ ...given, error: null, doing: 'The list is empty.' })).toMatch(/^ShareTable 0\.3\.0\nSystem: .*\nBrowser: .*\nWhere: help\nTime: 2026-12-28 10:20 UTC\n\nWhat I say about it:\nThe list is empty\.$/);
  });
});

it('the button is there only if the person is told where reports go', () => {
  const installed = { version: '0.3.0', reportsTo: 'reports@example.org' } as InstalledVersion;
  const shown = (one: InstalledVersion | null): string => renderToStaticMarkup(createElement(ReportButton, { error: new Error('x'), installed: one, where: 'help' }));
  expect(shown(installed)).toContain('Send an error report');
  expect([shown(null), shown({ ...installed, reportsTo: null })]).toEqual(['', '']);
});
