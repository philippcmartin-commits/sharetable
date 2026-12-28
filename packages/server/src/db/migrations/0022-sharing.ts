/** Invites that lead into an interface, its picture, and looking at a page as somebody who isn't there yet. */
export const sharing = `
  -- Where the person lands. Gone for good: so is the invite.
  ALTER TABLE account_links ADD COLUMN interface_id TEXT REFERENCES interfaces(id) ON DELETE CASCADE;
  -- What they get there themselves. NULL with an interface: their group has it.
  ALTER TABLE account_links ADD COLUMN role TEXT;
  CREATE INDEX account_links_interface ON account_links (interface_id) WHERE interface_id IS NOT NULL;
  -- NULL: none was chosen.
  ALTER TABLE interfaces ADD COLUMN icon TEXT;
  ALTER TABLE interfaces ADD COLUMN color TEXT;
  -- JSON, see ViewingPlan. Never together with view_as_user_id.
  ALTER TABLE sessions ADD COLUMN view_as_plan TEXT;
`;
