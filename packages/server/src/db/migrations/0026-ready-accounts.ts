/** An invite may lead to an account that was set up for the person. `user_id` stays the one of a link for a new password: a rule of the table says so. */
export const readyAccounts = /* sql */ `
  ALTER TABLE account_links ADD COLUMN account_id TEXT REFERENCES users(id);
  CREATE INDEX account_links_account ON account_links (account_id) WHERE account_id IS NOT NULL;
`;
