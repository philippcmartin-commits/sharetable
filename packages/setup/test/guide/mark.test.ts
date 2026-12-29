import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { framed } from '../../src/guide/frame.ts';

const drawing = (name: string): string => /<svg[^>]*>(.*)<\/svg>/s.exec(readFileSync(new URL(`../../../web/src/look/${name}.svg`, import.meta.url), 'utf8'))?.[1] ?? 'none';

it('shows the same sign as the app, and the one with thick lines in the tab', () => {
  const page = framed({ title: 'Test', body: [] }, '', 'en');
  expect(page).toContain(`<header><svg viewBox="0 0 32 32" aria-hidden="true">${drawing('mark')}</svg>`);
  const icon = decodeURIComponent(/href="data:image\/svg\+xml,([^"]+)"/.exec(page)?.[1] ?? '');
  expect(icon).toBe(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${drawing('mark-small')}</svg>`);
});
