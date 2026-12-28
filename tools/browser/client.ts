/** Talks to a test server like a browser: keeps cookies, sends the CSRF token. For test data only. */
export class Client {
  readonly #url: string;
  readonly #cookies = new Map<string, string>();
  #csrf = '';
  constructor(url: string) { this.#url = url; }
  /** For a connection that isn't a request. */ get cookie(): string { return [...this.#cookies].map((pair) => pair.join('=')).join('; '); }
  /** Throws on every error, because test data that is half there helps nobody. A form goes as it is, for a file. */
  async send<T = { id: string }>(method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
    const isForm = body instanceof FormData;
    const answer = await fetch(`${this.#url}/api/v1${path}`, {
      method, body: body === undefined ? null : isForm ? body : JSON.stringify(body),
      headers: { origin: this.#url, 'x-csrf-token': this.#csrf, cookie: this.cookie, ...(body === undefined || isForm ? {} : { 'content-type': 'application/json' }) },
    });
    for (const line of answer.headers.getSetCookie()) {
      const [, name = '', value = ''] = /^([^=]+)=([^;]*)/.exec(line) ?? [];
      this.#cookies.set(name, value);
    }
    const content = await answer.json() as T & { csrfToken?: string };
    if (!answer.ok) throw new Error(`${method} ${path}: ${JSON.stringify(content)}`);
    if (content.csrfToken) this.#csrf = content.csrfToken;
    return content;
  }
}
