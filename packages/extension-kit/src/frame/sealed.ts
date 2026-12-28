/*
 * WebRTC and WebTransport reach the network past the policy of the page. The header `connection-allowlist` stops them too, but not every browser knows it.
 * This runs before anything else, so no code of an extension ever sees one of these names. Another window with fresh ones can't be reached: each frame in this
 * frame has an origin of its own, and the policy lets it run nothing but this script.
 */
const LEADS_OUT = /rtc|webtransport/i;
const names = (): string[] => Object.getOwnPropertyNames(window).filter((name) => LEADS_OUT.test(name));
for (const name of names()) Reflect.deleteProperty(window, name);
if (names().length > 0) throw new Error('This browser keeps a way to the network open, so no extension is started');
export {};
