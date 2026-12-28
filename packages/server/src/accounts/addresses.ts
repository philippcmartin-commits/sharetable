/** `own`: one spelling for one address. `network`: the /64 of an IPv6 address, which a provider gives to one home or one rented server. */
interface AddressKey { own: string; network: string | null }

/** Everything that counts by address uses this, or the same address would have several counters. */
export function addressKey(address: string): AddressKey {
  const plain = (address.split('%')[0] ?? '').toLowerCase();
  if (!plain.includes(':')) return { own: plain, network: null };
  // The last part may be written like an IPv4 address.
  const text = plain.replace(/(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/, (_, ...parts: string[]) => {
    const [a = 0, b = 0, c = 0, d = 0] = parts.map(Number);
    return `${(a * 256 + b).toString(16)}:${(c * 256 + d).toString(16)}`;
  });
  const [head = '', tail] = text.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const all = tail === undefined ? left : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  const parts = all.map((part) => Number.parseInt(part, 16));
  // ::ffff:192.168.1.20 is an IPv4 address on a server that listens for both.
  if (parts.length === 8 && parts.slice(0, 5).every((part) => part === 0) && parts[5] === 0xffff) {
    return { own: parts.slice(6).flatMap((part) => [part >> 8, part & 255]).join('.'), network: null };
  }
  const hex = parts.map((part) => part.toString(16));
  return { own: hex.join(':'), network: `${hex.slice(0, 4).join(':')}::/64` };
}
