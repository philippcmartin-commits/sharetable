/** One part of a name, as the system of names on the internet allows it. */
const LABEL = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;
const LONGEST = 253;

/** `empty`: nothing in front of the domain, which would take its place. `website`: "www" belongs to the website that is there. */
export type WrongAddress = 'domain' | 'name' | 'empty' | 'website';

/** More than one word stands in front of the domain, as far as one can tell. Many countries have names of two parts, such as "co.uk". */
export function isDeep(host: string): boolean {
  const labels = host.split('.');
  const [second = '', last = ''] = labels.slice(-2);
  return labels.length > (last.length === 2 && second.length <= 4 ? 4 : 3);
}
/** "app" and "example.com", however somebody types them, as "app.example.com". The parts end up in commands and in a file, so nothing else gets through. */
export function hostFrom(name: string, domain: string): { host: string } | { wrong: WrongAddress } {
  const typed = domain.trim().toLowerCase();
  const url = URL.parse(typed.includes('://') ? typed : `https://${typed}`);
  const base = (url?.hostname ?? '').replace(/^www\./, '').replace(/\.$/, '');
  const labels = base.split('.');
  if (labels.length < 2 || !labels.every((one) => LABEL.test(one)) || /^\d+$/.test(labels.at(-1) ?? '')) return { wrong: 'domain' };
  const front = name.trim().toLowerCase().replace(/\.$/, '');
  if (front === '') return { wrong: 'empty' };
  if (front === 'www') return { wrong: 'website' };
  // Somebody may have typed the whole address in the first field.
  const short = front.endsWith(`.${base}`) ? front.slice(0, -base.length - 1) : front;
  // One part only: certificates that Cloudflare makes for nothing don't cover a second one.
  if (!LABEL.test(short) || `${short}.${base}`.length > LONGEST) return { wrong: 'name' };
  return { host: `${short}.${base}` };
}
