import { z } from 'zod';

import { phrase } from '../language/speech.ts';
/**
 * Who reaches the server. This computer always does, at `http://localhost`; everybody else only over HTTPS.
 * `certificate`: other devices in the own network, with a certificate that this server makes. `proxy`: another program in front has the certificate.
 */
const port = z.int().min(1).max(65_535);
const proxyAddress = z.string().max(300).transform((value, ctx) => {
  const url = URL.canParse(value) ? new URL(value) : null;
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    ctx.addIssue({ code: 'custom', message: 'Expected an address like https://tables.example.com' });
    return z.NEVER;
  }
  return url.origin;
});
export const setNetworkSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('off') }),
  z.strictObject({ kind: z.literal('certificate'), port, /** Every device has to install the new one. */ newAuthority: z.boolean().default(false) }),
  z.strictObject({
    kind: z.literal('proxy'), port, /** What people type. */ address: proxyAddress,
    /** null: it runs on this computer. Otherwise only this address or network may connect, for example `172.18.0.0/16`. */
    from: z.string().regex(/^[0-9a-f.:]{2,45}(\/\d{1,3})?$/i, phrase('Expected an address like 10.0.0.5 or a network like 172.18.0.0/16')).nullable().default(null),
    /** Further programs before that one, such as Cloudflare: their addresses and networks. Without them all visitors who come through them count as one. */
    before: z.string().trim().max(4000).regex(/^[0-9a-f.:/,\s]*$/i, phrase('Expected addresses or networks, such as 173.245.48.0/20, with spaces between them')).nullable().default(null)
      .transform((value) => value?.split(/[\s,]+/).filter(Boolean).join(' ') || null),
  }),
]);
export type NetworkInput = z.infer<typeof setNetworkSchema>;
export type Network = { kind: 'off' } | { kind: 'certificate'; port: number } | {
  kind: 'proxy'; port: number; address: string; from: string | null; before: string | null;
  /** Opened for a tunnel to the internet (`packages/setup/src/tunnel`), which nobody can wish for here. `instead`: the port that was open in the own network before. */
  internet?: { instead: number | null };
};

export interface NetworkAnswer {
  network: Network;
  /** Where others open it now, the best one first. */ addresses: string[];
  /** Why the door isn't open although it should be. `changed`: this computer has a new name, for which the certificate can't be used. `notValid`: it is over, or was made while the clock was wrong. */
  problem: 'portUsed' | 'notOpened' | 'changed' | 'notValid' | null;
  /** For other devices, to install once. The fingerprint is compared on both. */ authority: { certificate: string; fingerprint: string; validUntil: string } | null;
  /** Brings another computer here (`joinLink.ts`), without an invite. null: nobody can come from another one now. */ joinLink: string | null;
}
