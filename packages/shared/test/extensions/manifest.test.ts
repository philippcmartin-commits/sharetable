import { expect, test } from 'vitest';
import { extensionFilesSchema, extensionManifestSchema, settingsFor } from '../../src/index.ts';

const withSettings = (settings: unknown[]): unknown => ({ name: 'x', needs: { settings } });
const SETTINGS = [
  { key: 'days', label: 'Days', type: 'number', default: 30, min: 1, max: 90 }, { key: 'title', label: 'Title', type: 'text' }, { key: 'accent', label: 'Colour', type: 'color' },
  { key: 'closed', label: 'Closed', type: 'checkbox', default: true }, { key: 'size', label: 'Size', type: 'choice', choices: [{ value: 'small', label: 'Small' }, { value: 'large', label: 'Large' }] },
];

test('a manifest with nothing but a name', () => {
  expect(extensionManifestSchema.parse({ name: 'x' })).toEqual({ name: 'x', description: '', needs: { tables: [], settings: [] } });
});
test.each<[string, unknown]>([
  ['a property nobody knows', { name: 'x', network: true }], ['a key that every object has', withSettings([{ key: 'constructor', label: 'x', type: 'text' }])], ['the same key twice', withSettings([SETTINGS[0], SETTINGS[0]])],
  ['a key with a slash', { name: 'x', needs: { tables: [{ key: 'a/0', label: 'x' }] } }], ['a type nobody knows', { name: 'x', needs: { tables: [{ key: 'a', label: 'x', fields: [{ key: 'b', label: 'x', types: ['secret'] }] }] } }],
  ['a right nobody knows', { name: 'x', needs: { tables: [{ key: 'a', label: 'x', may: ['read everything'] }] } }], ['a colour that is more than a colour', withSettings([{ key: 'a', label: 'x', type: 'color', default: 'url(https://far.test)' }])],
  ['a default that is no choice', withSettings([{ ...SETTINGS[4], default: 'huge' }])], ['a default out of its limits', withSettings([{ ...SETTINGS[0], default: 100 }])],
])('refuses %s', (_, manifest) => {
  expect(extensionManifestSchema.safeParse(manifest).success).toBe(false);
});
test('settings: what fits is kept, the rest gets its default, and nothing else gets in', () => {
  const manifest = extensionManifestSchema.parse(withSettings(SETTINGS));
  const defaults = { days: 30, title: '', accent: '#17614a', closed: true, size: 'small' };
  expect(settingsFor(manifest, {})).toEqual(defaults);
  expect(settingsFor(manifest, { days: 91, title: 5, accent: 'red;}', closed: 'no', size: 'huge', secret: 'S3' })).toEqual(defaults);
  expect(settingsFor(manifest, { days: 90, title: 'T', accent: '#FFFFFF', closed: false, size: 'large' })).toEqual({ days: 90, title: 'T', accent: '#FFFFFF', closed: false, size: 'large' });
});
test('files: 100, 2 MB in bytes, and no path twice', () => {
  const fits = (files: { path: string; text: string }[]): boolean => extensionFilesSchema.safeParse(files).success;
  const many = (count: number): { path: string; text: string }[] => Array.from({ length: count }, (_, index) => ({ path: `f${index}.ts`, text: '' }));
  expect([fits(many(100)), fits(many(101))]).toEqual([true, false]);
  expect([fits([{ path: 'a.ts', text: 'é'.repeat(1_000_000) }]), fits([{ path: 'a.ts', text: 'é'.repeat(1_000_000) }, { path: 'b.ts', text: 'x' }])]).toEqual([true, false]);
  expect(fits([{ path: 'a/B.ts', text: '' }, { path: 'a/b.ts', text: '' }])).toBe(false);
});
