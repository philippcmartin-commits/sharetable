export const changingByLink = `
-- may_change: with this link people without an account also change what its pages let readers change, as long as the installation allows that. may_delete: also move records to the trash.
ALTER TABLE view_links ADD COLUMN may_change INTEGER NOT NULL DEFAULT 0 CHECK (may_change IN (0, 1));
ALTER TABLE view_links ADD COLUMN may_delete INTEGER NOT NULL DEFAULT 0 CHECK (may_delete IN (0, 1) AND may_delete <= may_change);
-- The link through which somebody without an account did what the notification is about.
ALTER TABLE notifications ADD COLUMN view_link_id TEXT;
`;
