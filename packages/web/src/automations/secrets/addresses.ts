import type { AllowedAddresses } from '@sharetable/shared';

export type Address = AllowedAddresses['addresses'][number];
/** As it stands in an address: IPv6 in brackets. */
export const addressText = ({ host, port }: Address): string => `${host.includes(':') ? `[${host}]` : host}:${port}`;
export const isSameAddress = (one: Address, other: Address): boolean => one.host === other.host && one.port === other.port;
const HIGHEST = 65_535;
/** null: this is no port. */
export function portFrom(text: string): number | null {
  const number = /^\d{1,5}$/.test(text.trim()) ? Number(text) : 0;
  return number >= 1 && number <= HIGHEST ? number : null;
}
