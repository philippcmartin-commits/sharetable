# web

Functions known from the browser, as far as scripts need them. The tests compare most of them with those of Node.

| File | Job |
|---|---|
| `fetch.ts` | `fetch`, `Request`, `Response`. The server sends, see decision 016 |
| `body.ts` | A body: what can be sent, and reading it once |
| `headers.ts` | `Headers` |
| `abort.ts` | `AbortController`, `AbortSignal` |
| `url.ts` | `URL`. Node's parser does the work, through the process around |
| `searchParams.ts` | `URLSearchParams` |
| `utf8.ts` | `TextEncoder`, `TextDecoder` |
| `base64.ts` | `atob`, `btoa` |
| `random.ts` | `crypto` |
| `clone.ts` | `structuredClone` |
