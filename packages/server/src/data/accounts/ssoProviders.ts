import type { Id, SsoProviderInput } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';

export interface StoredProvider extends Omit<SsoProviderInput, 'secret'> { id: Id<'provider'>; secretEncrypted: string; revision: number }

const toProvider = (row: Record<string, unknown>): StoredProvider => ({
  id: row['id'] as Id<'provider'>, name: String(row['name']), issuer: String(row['issuer']), clientId: String(row['client_id']), secretEncrypted: String(row['secret_encrypted']),
  ownNetwork: row['own_network'] === 1, byAddress: row['by_address'] === 1, domains: JSON.parse(String(row['domains'])) as string[], makesAccounts: row['makes_accounts'] === 1,
  confirmsAddresses: row['confirms_addresses'] === 1, checksSecondFactor: row['checks_second_factor'] === 1, revision: Number(row['revision']),
});

/** The providers that an admin has connected. */
export function ssoProvidersTable(db: Database) {
  return {
    list: (): StoredProvider[] => prepared(db, 'SELECT * FROM sso_providers ORDER BY created_at, id').all().map(toProvider),
    byId(id: string): StoredProvider | null { const row = prepared(db, 'SELECT * FROM sso_providers WHERE id = ?').get(id); return row ? toProvider(row) : null; },
    save(provider: StoredProvider, at: string): void {
      const { id, name, issuer, clientId, secretEncrypted, ownNetwork, byAddress, domains, makesAccounts, confirmsAddresses, checksSecondFactor, revision } = provider;
      prepared(db, `INSERT INTO sso_providers (id, name, issuer, client_id, secret_encrypted, own_network, by_address, domains, makes_accounts, confirms_addresses, checks_second_factor, revision, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET name = excluded.name, issuer = excluded.issuer, client_id = excluded.client_id, secret_encrypted = excluded.secret_encrypted,
        own_network = excluded.own_network, by_address = excluded.by_address, domains = excluded.domains, makes_accounts = excluded.makes_accounts, confirms_addresses = excluded.confirms_addresses,
        checks_second_factor = excluded.checks_second_factor, revision = excluded.revision`)
        .run(id, name, issuer, clientId, secretEncrypted, ...[ownNetwork, byAddress].map(Number), JSON.stringify(domains), ...[makesAccounts, confirmsAddresses, checksSecondFactor].map(Number), revision, at);
    },
    /** Takes its ties and everybody who is on the way with it. */
    remove(id: Id<'provider'>): void { prepared(db, 'DELETE FROM sso_providers WHERE id = ?').run(id); },
  };
}
