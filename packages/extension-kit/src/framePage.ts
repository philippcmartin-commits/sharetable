import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { FRAME_SCRIPT } from './ownFiles.ts';

interface FramePage { html: string; headers: Record<string, string> }

/** Everything the browser would let a page ask for. The frame gets nothing of it, whatever its element says. */
const DENIED = ['accelerometer', 'bluetooth', 'camera', 'clipboard-read', 'clipboard-write', 'display-capture', 'encrypted-media', 'fullscreen', 'gamepad', 'geolocation', 'gyroscope', 'hid', 'idle-detection',
  'identity-credentials-get', 'local-fonts', 'magnetometer', 'microphone', 'midi', 'payment', 'picture-in-picture', 'publickey-credentials-get', 'screen-wake-lock', 'serial', 'storage-access', 'usb', 'web-share', 'xr-spatial-tracking'];

/**
 * The page in which an extension runs (decision 021). `script` is what `tools/build/frame.ts` made; the policy allows exactly this text, and code that it
 * makes itself out of what the app hands in.
 */
function pageAround(script: string): FramePage {
  const allowed = createHash('sha256').update(script).digest('base64');
  return {
    html: `<!doctype html><html lang="en"><head><title>Extension</title></head><body><div id="root"></div><script>${script}</script></body></html>`,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'content-security-policy': [
        // Also here, for whoever opens the address without our element around it.
        'sandbox allow-scripts', "default-src 'none'", `script-src 'sha256-${allowed}' blob:`, "style-src 'unsafe-inline'", 'img-src data: blob:', 'font-src data:', 'media-src data: blob:',
        "connect-src 'none'", "worker-src 'none'", "frame-src 'none'", "object-src 'none'", "form-action 'none'", "base-uri 'none'", "frame-ancestors 'self'",
      ].join('; '),
      // The policy above doesn't cover WebRTC, and refuses to lead the frame to another address only after Chrome has looked up its name. This closes both, in Chrome since 152.
      'connection-allowlist': '()',
      'x-frame-options': 'SAMEORIGIN',
      'x-dns-prefetch-control': 'off',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      'cross-origin-opener-policy': 'same-origin',
      'cross-origin-resource-policy': 'same-origin',
      'permissions-policy': DENIED.map((name) => `${name}=()`).join(', '),
      'cache-control': 'no-cache',
    },
  };
}

let made: FramePage | null = null;
/** The same for every extension, and nothing of any of them is in it. */
export function framePage(): FramePage {
  if (made) return made;
  if (!existsSync(FRAME_SCRIPT)) throw new Error('The frame for extensions has not been built. Run: node tools/build/frame.ts');
  made = pageAround(readFileSync(FRAME_SCRIPT, 'utf8'));
  return made;
}
