import { createHash } from 'node:crypto';
import { expect, test } from 'vitest';
import { framePage } from '../src/index.ts';

const { html, headers } = framePage();
const policy = new Map((headers['content-security-policy'] ?? '').split('; ').map((one) => [one.split(' ')[0], one.split(' ').slice(1).join(' ')]));

test('only our own script is allowed, by its sum', () => {
  const scripts = [...html.matchAll(/<script>([^]*?)<\/script>/g)].map((found) => found[1] ?? '');
  expect(scripts).toHaveLength(1);
  expect(policy.get('script-src')).toBe(`'sha256-${createHash('sha256').update(scripts[0] ?? '').digest('base64')}' blob:`);
});
test('the page has no way out: neither by policy nor by the list of connections', () => {
  for (const name of ['default-src', 'connect-src', 'worker-src', 'frame-src', 'object-src', 'form-action', 'base-uri']) expect(policy.get(name), name).toBe("'none'");
  expect(policy.get('sandbox')).toBe('allow-scripts');
  expect(headers['content-security-policy']).not.toMatch(/https?:|\*|unsafe-eval|allow-same-origin/);
  expect(headers['connection-allowlist']).toBe('()');
});
