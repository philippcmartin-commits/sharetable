/** The language of a person (decision 025). NULL: they never chose one, so the app follows their browser. */
export const languages = /* sql */ `
ALTER TABLE users ADD COLUMN language TEXT CHECK (length(language) BETWEEN 2 AND 12);
-- The one the app had when they last signed in. Only for mails to somebody who never chose.
ALTER TABLE users ADD COLUMN language_seen TEXT CHECK (length(language_seen) BETWEEN 2 AND 12);
`;
