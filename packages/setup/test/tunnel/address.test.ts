import { expect, it } from 'vitest';
import { hostFrom, isDeep } from '../../src/tunnel/address.ts';

it.each([
  ['app', 'example.com', 'app.example.com'], [' App ', 'https://www.Example.com/about?x=1', 'app.example.com'], ['app.example.com', 'example.com', 'app.example.com'],
  ['tables-2', 'my-shop.co.uk.', 'tables-2.my-shop.co.uk'], ['app', 'bücher.example', 'app.xn--bcher-kva.example'],
])('makes one address of "%s" and "%s"', (name, domain, host) => { expect(hostFrom(name, domain)).toEqual({ host }); });
it.each([
  ['app', '', 'domain'], ['app', 'localhost', 'domain'], ['app', '192.168.7.7', 'domain'], ['app', 'exa mple.com', 'domain'], ['app', '-x.com', 'domain'],
  ['', 'example.com', 'empty'], ['www', 'example.com', 'website'], ['a.b', 'example.com', 'name'], ['--config', 'example.com', 'name'], ['a"b', 'example.com', 'name'], ['x'.repeat(64), 'example.com', 'name'], ['a\nb', 'example.com', 'name'],
])('refuses "%s" and "%s"', (name, domain, wrong) => { expect(hostFrom(name, domain)).toEqual({ wrong }); });
it.each([['app.example.com', false], ['app.example.co.uk', false], ['app.shop.example.com', true], ['app.shop.example.co.uk', true], ['app.example.de', false], ['', false]])('whether "%s" has two words in front of the domain: %s', (host, is) => { expect(isDeep(host)).toBe(is); });
