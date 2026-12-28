import { describe, expect, it } from 'vitest';
import { APP_PATH, newId, pageAddress } from '@sharetable/shared';
import { MOVE_SOURCES, basePlace, interfacePlace, pathOf, placeFrom } from '../../src/state/place.ts';
import type { Place } from '../../src/state/place.ts';

const [baseId, tableId, viewId, recordId] = [newId('base'), newId('table'), newId('view'), newId('record')];
const [automationId, runId, workspaceId] = [newId('automation'), newId('run'), newId('workspace')];
const [extensionId, extensionPlaceId] = [newId('extension'), newId('extensionPlace')];
const [interfaceId, pageId] = [newId('interface'), newId('page')];
const places: Place[] = [
  { page: 'home' }, { page: 'whatsNew' }, { page: 'account' }, { page: 'sso' }, { page: 'admin', section: 'users' }, { page: 'admin', section: 'audit' }, { page: 'setup', secret: '', purpose: null }, { page: 'setup', secret: '', purpose: 'me' }, { page: 'join', secret: '' },
  { page: 'firstSteps', purpose: null, step: null, secret: '' }, { page: 'firstSteps', purpose: 'others', step: null, secret: '' }, { page: 'firstSteps', purpose: 'always', step: 'backups', secret: '' }, { page: 'overview', workspaceId: null }, { page: 'overview', workspaceId },
  { page: 'workspaceAccess', workspaceId }, { page: 'extensions', workspaceId, extensionId: null }, { page: 'extensions', workspaceId, extensionId }, basePlace(baseId, { part: 'extension', extensionPlaceId }),
  { page: 'movingIn', workspaceId, from: null }, ...MOVE_SOURCES.map((from): Place => ({ page: 'movingIn', workspaceId, from })),
  basePlace(baseId), basePlace(baseId, { part: 'trash' }), basePlace(baseId, { part: 'access' }), basePlace(baseId, { part: 'api' }), basePlace(baseId, { part: 'syncs' }),
  basePlace(baseId, { part: 'syncs', tableId }), basePlace(baseId, { part: 'snapshots' }), basePlace(baseId, { part: 'arrival' }), basePlace(baseId, { part: 'automations' }), basePlace(baseId, { part: 'automations', automationId }), basePlace(baseId, { tableId }), basePlace(baseId, { tableId, viewId }),
  basePlace(baseId, { part: 'automations', runs: 'all' }), basePlace(baseId, { part: 'automations', runs: runId }), basePlace(baseId, { part: 'automations', automationId, runs: 'all' }), basePlace(baseId, { part: 'automations', automationId, runs: runId }),
  basePlace(baseId, { tableId, viewId, recordId }), basePlace(baseId, { tableId, recordId }),
  interfacePlace(baseId), interfacePlace(baseId, { interfaceId }), interfacePlace(baseId, { interfaceId, pageId }), interfacePlace(baseId, { interfaceId, pageId, recordId }),
  interfacePlace(baseId, { interfaceId, pageId, recordId, item: 0 }), interfacePlace(baseId, { interfaceId, pageId, item: 12, filter: '[["fld1","a & b = 100 %"]]' }), interfacePlace(baseId, { interfaceId, pageId, filter: 'x?y#z' }),
  interfacePlace(baseId, { interfaceId, isBuilding: true }), interfacePlace(baseId, { interfaceId, pageId, isBuilding: true }),
];
describe('places in the address bar', () => {
  it.each(places.map((place) => [pathOf(place), place] as const))('%s leads back to the same place, and the server knows it', (path, place) => {
    // As the browser takes an address apart.
    const { pathname, search, hash } = new URL(path, 'http://localhost');
    expect(placeFrom(pathname, hash, search)).toEqual(place);
    expect(APP_PATH.test(pathname)).toBe(true);
  });
  it('takes secrets of links from behind the "#"', () => {
    expect(placeFrom('/invite', '#abc')).toEqual({ page: 'invite', secret: 'abc' });
    expect(pathOf({ page: 'invite', secret: 'abc' })).toBe('/invite');
    expect(placeFrom('/first-steps', '#code', '?for=others')).toEqual({ page: 'firstSteps', purpose: 'others', step: null, secret: 'code' });
    for (const page of ['setup', 'firstSteps'] as const) expect(pathOf({ page, purpose: 'me', step: null, secret: 'code' })).not.toContain('code');
    expect(placeFrom('/setup', '', '?for=everybody')).toEqual({ page: 'setup', secret: '', purpose: null });
  });
  it('writes the address of a page as notifications and mails do', () => {
    // Nobody should land in the record that somebody happened to have open while building.
    expect(pathOf(interfacePlace(baseId, { interfaceId, pageId, recordId, item: 3, isBuilding: true }))).toBe(`/i/${baseId}/${interfaceId}/${pageId}?build=1`);
    const at = { baseId, interfaceId, pageId, recordId, item: 3 };
    expect(pathOf(interfacePlace(baseId, at))).toBe(pageAddress(at));
  });
  it('leaves out what can be no part of a dashboard', () => {
    expect(placeFrom(`/i/${baseId}/${interfaceId}/${pageId}`, '', '?item=-1')).toEqual(interfacePlace(baseId, { interfaceId, pageId }));
    expect(placeFrom(`/i/${tableId}`, '')).toEqual({ page: 'home' });
  });
  it('goes home from an address it does not know', () => { expect(placeFrom('/what/ever', '')).toEqual({ page: 'home' }); });
});
