import { bytesOf, isObject } from '../world/kinds.ts';
import { world } from '../world/world.ts';
import { paramText } from './searchParams.ts';
import { decodeUtf8, encodeUtf8, withoutMark } from './utf8.ts';

export type Bytes = Uint8Array<ArrayBuffer>;
/** What a script gives as body, as bytes and the type it has without a header. */
export function bodyBytes(body: unknown): { bytes: Bytes | null; type: string | null } {
  if (body === undefined || body === null) return { bytes: null, type: null };
  const params = paramText(body);
  if (params !== null) return { bytes: encodeUtf8(params), type: 'application/x-www-form-urlencoded;charset=UTF-8' };
  const bytes = bytesOf(body);
  if (bytes) return { bytes: bytes.slice(), type: null };
  if (isObject(body) || typeof body === 'function') throw new TypeError('The body needs to be a text, URLSearchParams or bytes. For an object use JSON.stringify(…).');
  return { bytes: encodeUtf8(String(body)), type: 'text/plain;charset=UTF-8' };
}

/** The bytes for a copy, or to send them. */
export let peekBody: (body: Body) => Bytes | null;
let useBody: (body: Body) => Bytes;

/** What Request and Response share: a body that can be read once. */
export class Body {
  readonly #bytes: Bytes | null;
  #used = false;
  constructor(bytes: Bytes | null) { this.#bytes = bytes; }
  static {
    peekBody = (body) => {
      if (body.#used) throw new TypeError('This body was read already. Use clone() before reading it to have it twice.');
      return body.#bytes;
    };
    useBody = (body) => {
      const bytes = peekBody(body) ?? new Uint8Array();
      body.#used = body.#bytes !== null;
      return bytes;
    };
  }

  get bodyUsed(): boolean { return this.#used; }
  get body(): never { throw new Error('Reading a body in parts isn\'t available here: use text(), json() or arrayBuffer().'); }
  async text(): Promise<string> { return withoutMark(decodeUtf8(useBody(this)) ?? ''); }
  async json(): Promise<unknown> { return world.parse(withoutMark(decodeUtf8(useBody(this)) ?? '')); }
  async arrayBuffer(): Promise<unknown> { return new world.Uint8Array(useBody(this)).buffer; }
}
