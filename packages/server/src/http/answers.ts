import type { Readable } from 'node:stream';

/** A handler returns plain data, or one of these when more than data is needed. */
export class FileAnswer {
  readonly stream: Readable;
  readonly filename: string;
  readonly mediaType: string;
  readonly size: number | undefined;
  constructor(file: { stream: Readable; filename: string; mediaType: string; size?: number }) {
    this.stream = file.stream; this.filename = file.filename; this.mediaType = file.mediaType; this.size = file.size;
  }
}
/** Sets the session cookie (or removes it with null) and sends `body`. `device` is the cookie of a known browser. */
export class SessionAnswer<Body = unknown> {
  readonly secret: string | null;
  readonly maxAgeSeconds: number;
  readonly body: Body;
  readonly device: { secret: string; maxAgeSeconds: number } | null;
  constructor(secret: string | null, maxAgeSeconds: number, body: Body, device: SessionAnswer['device'] = null) {
    this.secret = secret; this.maxAgeSeconds = maxAgeSeconds; this.body = body; this.device = device;
  }
}

/** Leads the browser to a page of the app. Only for an address that a browser opens itself. */
export class PageAnswer {
  readonly path: `/${string}`;
  constructor(path: `/${string}`) { this.path = path; }
}
/** Somebody goes to a provider: `secret` into the cookie by which their browser is known when they come back. */
export class LeavingAnswer<Body = unknown> {
  readonly secret: string;
  readonly maxAgeSeconds: number;
  readonly body: Body;
  constructor(secret: string, maxAgeSeconds: number, body: Body) { this.secret = secret; this.maxAgeSeconds = maxAgeSeconds; this.body = body; }
}

/** Images that an <img> of the app may show. All other types, above all HTML and SVG, are not even named to the browser. */
const IMAGES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif']);
/** Always a download. An <img> ignores that header, so thumbnails work, but no file opens as a page of our address (decision 007). */
export function fileHeaders(file: Pick<FileAnswer, 'filename' | 'mediaType' | 'size'>): Record<string, string> {
  const plain = file.filename.replace(/[^\x20-\x7e]|["\\%;]/g, '_');
  const exact = encodeURIComponent(file.filename.toWellFormed()).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  return {
    'content-type': IMAGES.has(file.mediaType) ? file.mediaType : 'application/octet-stream',
    'content-disposition': `attachment; filename="${plain}"; filename*=UTF-8''${exact}`,
    // Even if a browser took it for a page, it could run nothing and reach nothing.
    'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    ...(file.size === undefined ? {} : { 'content-length': String(file.size) }),
  };
}
