import { expect, it, vi } from 'vitest';
import { newId } from '@sharetable/shared';
import { translate } from '../../src/data/extensions/kit.ts';

const kit = vi.hoisted(() => ({ running: 0, most: 0, order: [] as string[] }));
vi.mock('@sharetable/extension-kit/translate', () => ({
  translate: async ([file]: { path: string }[]) => {
    kit.running += 1;
    kit.most = Math.max(kit.most, kit.running);
    kit.order.push(file?.path ?? '');
    await new Promise((resolve) => { setTimeout(resolve, 5); });
    kit.running -= 1;
    if (file?.path === 'b.ts') throw new Error('broken');
    return { ok: false, problems: [] };
  },
}));

it('translates two at a time, in the order they came, also after one that failed', async () => {
  const names = ['a.ts', 'b.ts', 'c.ts', 'd.ts', 'e.ts'];
  const done = await Promise.allSettled(names.map((path) => translate([{ path, text: '' }], newId('user'), 'preview')));
  expect(done.map((one) => one.status)).toEqual(['fulfilled', 'rejected', 'fulfilled', 'fulfilled', 'fulfilled']);
  expect([kit.most, kit.running, kit.order]).toEqual([2, 0, names]);
  await translate([{ path: 'f.ts', text: '' }], newId('user'), 'publish');
  expect(kit.order.at(-1)).toBe('f.ts');
});
