import { expect, it } from 'vitest';
import { canBePlain } from '../../src/shell/canBePlain.ts';
import { placeFrom } from '../../src/state/place.ts';
import { plainAddress } from '../../src/state/plain.ts';

it('stands in the address beside everything else, and goes without a trace', () => {
  for (const path of ['/i/app1/itf1/pag1', '/i/app1/itf1/pag1?item=2&filter=a%3Db', '/v#secret/pag1', '/app1/tbl1/viw1']) {
    const plain = plainAddress(path, true);
    expect(plain.split('#')[0]).toContain('plain=1');
    expect([plainAddress(plain, true), plainAddress(plain, false), plainAddress(path, false)]).toEqual([plain, path, path]);
  }
  expect(plainAddress('/v#secret/pag1', true)).toBe('/v?plain=1#secret/pag1');
});
it('is only offered where there is something to look at', () => {
  const at = (path: string, search = ''): boolean => canBePlain(placeFrom(path, '', search));
  expect([at('/i/app1/itf1/pag1'), at('/app1/tbl1/viw1'), at('/app1/exl1')]).toEqual([true, true, true]);
  expect([at('/i/app1/itf1/pag1', '?build=1'), at('/app1/automations'), at('/account'), at('/')]).toEqual([false, false, false, false]);
});
