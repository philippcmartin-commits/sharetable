import { newId } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { isShown } from '../../src/sso/ConfirmWith.tsx';
import { placeOf } from '../../src/sso/offer.ts';

describe('the way to a provider and back', () => {
  it('leads to where somebody wanted to go, if that is a place of the app', () => {
    const baseId = newId('base');
    expect(placeOf(`/${baseId}/trash`)).toMatchObject({ page: 'base', baseId, part: 'trash' });
    expect(placeOf('/overview')).toEqual({ page: 'overview', workspaceId: null });
    for (const other of [null, '', '/', '/sso', '/invite', '/reset', '//evil.example', 'https://evil.example/', 'javascript:alert(1)']) expect(placeOf(other), String(other)).toEqual({ page: 'home' });
  });
  it('counts as shown who one is only when that is new and not over', () => {
    const [now, old, next] = [Date.parse('2027-01-01T12:00:00Z'), '2027-01-01T11:00:00.000Z', '2027-01-01T12:10:00.000Z'];
    expect(isShown(next, old, now)).toBe(true);
    expect(isShown(next, null, now)).toBe(true);
    expect(isShown(next, next, now)).toBe(false);
    expect(isShown(null, old, now)).toBe(false);
    expect(isShown(old, null, now)).toBe(false);
  });
});
