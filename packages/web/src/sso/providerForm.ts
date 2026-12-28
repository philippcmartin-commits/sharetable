import { t } from '@sharetable/shared';
import type { BodyInput, SsoProviderView } from '@sharetable/shared';

export interface ProviderForm {
  name: string; issuer: string; clientId: string; /** Empty: the stored one stays. */ secret: string; ownNetwork: boolean;
  byAddress: boolean; /** As it was written, separated by commas or spaces. */ domains: string; makesAccounts: boolean; confirmsAddresses: boolean; checksSecondFactor: boolean;
}
export const formOf = (known: SsoProviderView | null): ProviderForm => (known
  ? {
    name: known.name, issuer: known.issuer, clientId: known.clientId, secret: '', ownNetwork: known.ownNetwork, checksSecondFactor: known.checksSecondFactor,
    byAddress: known.byAddress, domains: known.domains.join(', '), makesAccounts: known.makesAccounts, confirmsAddresses: known.confirmsAddresses,
  }
  : { name: '', issuer: '', clientId: '', secret: '', ownNetwork: false, byAddress: false, domains: '', makesAccounts: false, confirmsAddresses: false, checksSecondFactor: false });

/** What decides over accounts doesn't stay behind unseen when finding people by their address is switched off. */
export function inputOf({ secret, domains, byAddress, makesAccounts, confirmsAddresses, ...form }: ProviderForm): BodyInput<'addSsoProvider'> {
  return {
    ...form, name: form.name.trim(), issuer: form.issuer.trim(), clientId: form.clientId.trim(),
    byAddress, domains: byAddress ? domainsIn(domains) : [], makesAccounts: byAddress && makesAccounts, confirmsAddresses: byAddress && confirmsAddresses,
    ...(secret ? { secret } : {}),
  };
}
/** With "@" in front too, as many write it. */
export const domainsIn = (text: string): string[] => [...new Set(text.toLowerCase().split(/[\s,;]+/).map((one) => one.replace(/^@/, '')).filter(Boolean))];

/** The stored secret only counts for the provider it was entered for. */
export const needsSecret = (form: ProviderForm, known: SsoProviderView | null): boolean =>
  !known || known.needsSecret || form.issuer.trim() !== known.issuer || form.clientId.trim() !== known.clientId || form.ownNetwork !== known.ownNetwork;
/** With another issuer the accounts of its people are others. */
export const losesPeople = (form: ProviderForm, known: SsoProviderView | null): boolean => known !== null && known.people > 0 && form.issuer.trim() !== known.issuer;

type Missing = Partial<Record<'name' | 'issuer' | 'clientId' | 'secret' | 'domains', string>>;
/** What can't be sent like this. The server checks everything once more. */
export function missingIn(form: ProviderForm, known: SsoProviderView | null): Missing {
  const domains = domainsIn(form.domains);
  return {
    ...(form.name.trim() ? {} : { name: t('Enter a name.') }),
    ...(/^https:\/\/[^\s?#@]+$/.test(form.issuer.trim()) ? {} : { issuer: t('Enter an address that begins with https://.') }),
    ...(form.clientId.trim() ? {} : { clientId: t('Enter the client ID.') }),
    ...(needsSecret(form, known) && !form.secret ? { secret: t('Enter the client secret.') } : {}),
    ...(form.byAddress && (domains.length === 0 || !domains.every((one) => /^([a-z0-9-]+\.)+[a-z0-9-]{2,}$/.test(one))) ? { domains: t('Enter domains like example.com, separated by commas.') } : {}),
  };
}
