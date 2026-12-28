/** An idempotency key: the same one for every try of one piece of work, so that the server does it once. `crypto.randomUUID` isn't there on a page without https. */
export const newKey = (): string => [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
