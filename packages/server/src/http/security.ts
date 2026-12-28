/** Header for every answer. No inline scripts, nothing from other servers, no framing. Only the empty box for extensions is shown in a frame, and it comes from here. */
export function securityHeaders(https: boolean): Record<string, string> {
  return {
    'content-security-policy': [
      "default-src 'none'", "script-src 'self'", "style-src 'self'",
      "img-src 'self' blob: data:", "font-src 'self'", "connect-src 'self'",
      "worker-src 'self'", "manifest-src 'self'", "form-action 'self'",
      "frame-src 'self'", "frame-ancestors 'none'", "base-uri 'none'",
    ].join('; '),
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'cross-origin-opener-policy': 'same-origin',
    'cross-origin-resource-policy': 'same-origin',
    'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    'x-frame-options': 'DENY',
    ...(https ? { 'strict-transport-security': 'max-age=31536000' } : {}),
  };
}

/**
 * `__Host-` makes browsers refuse the cookie without HTTPS. On this computer alone the app runs without it.
 * `device` stays after signing out and only says that this browser has signed in before (slow-down for wrong passwords).
 * `sso` is the browser that went to a provider. With `__Host-` no other server of the same domain can put one there.
 */
export const cookieName = (https: boolean, kind: 'session' | 'device' | 'sso' = 'session'): string => (https ? `__Host-${kind}` : kind);

/**
 * The names under which this server may be called, such as "localhost:4300". Another website can point its own name
 * at this computer; its requests then arrive with that name and are refused.
 */
export const hostAllowed = (host: string | undefined, allowed: readonly string[]): boolean => host !== undefined && allowed.includes(host.toLowerCase());

/** Requests that change something, and WebSockets, must come from our own pages. Browsers always send Origin with them. */
export function originAllowed(origin: string | undefined, host: string | undefined, https: boolean): boolean {
  return origin !== undefined && host !== undefined && origin.toLowerCase() === `${https ? 'https' : 'http'}://${host.toLowerCase()}`;
}
