/** What a script writes in `input.secret('…')`. Two names in one base differ in more than capitals. */
export const SECRET_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
/** Characters. A short value would take ordinary words along when it is hidden in the console (decision 016). */
/** The numbers stand in the texts of `api/scripts.ts` too. */
export const SECRET_LENGTH = { name: 100, shortest: 8, longest: 10_000 } as const;
/** In one base. */
export const MOST_SECRETS = 200;
export const MOST_ALLOWED_ADDRESSES = 50;
