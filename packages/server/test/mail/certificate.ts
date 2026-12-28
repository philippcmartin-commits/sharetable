import { generateKeyPairSync, sign } from 'node:crypto';

/** DER: tag, length, content. Just enough of it for a certificate, because Node can read them but not make them. */
const der = (tag: number, ...parts: Buffer[]): Buffer => {
  const content = Buffer.concat(parts);
  const size = content.length < 128 ? [content.length] : content.length < 256 ? [0x81, content.length] : [0x82, content.length >> 8, content.length & 255];
  return Buffer.concat([Buffer.from([tag, ...size]), content]);
};
const hex = (text: string): Buffer => Buffer.from(text, 'hex');
const sequence = (...parts: Buffer[]): Buffer => der(0x30, ...parts);
const ECDSA_SHA256 = sequence(der(0x06, hex('2a8648ce3d040302')));
const time = (date: Date): Buffer => der(0x18, Buffer.from(`${date.toISOString().slice(0, 19).replace(/[-:T]/g, '')}Z`));

/** A certificate that has signed itself, for one name or address of an invented server. Made anew for each run, so no key lies in the repository. */
export function certificateFor(name: string, { days = 1 }: { /** Below zero: it is over. */ days?: number } = {}): { cert: string; key: string } {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const isAddress = /^[\d.]+$/.test(name);
  const alternative = isAddress ? der(0x87, Buffer.from(name.split('.').map(Number))) : der(0x82, Buffer.from(name));
  const called = sequence(der(0x31, sequence(der(0x06, hex('550403')), der(0x0c, Buffer.from('Invented server')))));
  const now = Date.now();
  const [from, to] = [new Date(now - 10 * 86_400_000), new Date(now + days * 86_400_000)];
  const content = sequence(
    der(0xa0, der(0x02, hex('02'))), der(0x02, hex('01')), ECDSA_SHA256, called, sequence(time(from), time(to)), called, publicKey.export({ type: 'spki', format: 'der' }),
    der(0xa3, sequence(sequence(der(0x06, hex('551d11')), der(0x04, sequence(alternative))))),
  );
  const whole = sequence(content, ECDSA_SHA256, der(0x03, Buffer.from([0]), sign('sha256', content, privateKey)));
  const lines = whole.toString('base64').match(/.{1,64}/g) ?? [];
  return { cert: `-----BEGIN CERTIFICATE-----\n${lines.join('\n')}\n-----END CERTIFICATE-----\n`, key: String(privateKey.export({ type: 'pkcs8', format: 'pem' })) };
}
