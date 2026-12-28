import { execFileSync } from 'node:child_process';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { root } from '../files.ts';

/*
 * Never tried on a Mac or on Linux: written without such a computer at hand, for the workflow on GitHub. Only the script of the `.run` was started, on Windows with
 * the shell of Git and a made-up program.
 */

/** What somebody set for their own work with Node could load other code or switch off a check here. */
const OWN_NODE = 'unset NODE_OPTIONS NODE_PATH NODE_EXTRA_CA_CERTS NODE_TLS_REJECT_UNAUTHORIZED OPENSSL_CONF';

const RUN = `#!/bin/sh
# ShareTable-Setup.run: a script with the packed program behind it. Unpacks it, asks its questions in a window, and takes it away again.
set -u
umask 077
if [ "$(id -u)" = 0 ]; then
  echo "Start this without sudo: ShareTable belongs to your own account. For a server without a screen, take the folder with install.sh." >&2
  exit 1
fi
HERE=$(mktemp -d "\${TMPDIR:-/tmp}/sharetable-setup.XXXXXXXXXXXX") || exit 1
trap 'rm -rf "$HERE"' EXIT
trap 'exit 1' HUP INT TERM
if ! tail -n +__LINES__ "$0" | tar -xzf - -C "$HERE"; then
  echo "ShareTable couldn't be unpacked. It needs 1 GB of free space, and the whole file: download it again." >&2
  exit 1
fi
if ! "$HERE/node" --version >/dev/null 2>&1; then
  echo "ShareTable can't start from $HERE. Name a folder where programs may run: TMPDIR=\\"\\$HOME\\" sh $0" >&2
  exit 1
fi
${OWN_NODE}
"$HERE/node" "$HERE/manage.js" guide "$@"
exit $?
`;
/** The script, and right behind its last line the packed program. */
export function linuxSetup(packed: Buffer): Buffer {
  return Buffer.concat([Buffer.from(RUN.replace('__LINES__', String(RUN.split('\n').length))), packed]);
}
export function buildLinuxSetup(program: string, out: string): void {
  writeFileSync(out, linuxSetup(execFileSync('tar', ['-czf', '-', '--owner=0', '--group=0', '-C', program, '.'], { maxBuffer: 1024 ** 3, stdio: ['ignore', 'pipe', 'inherit'] })), { mode: 0o755 });
}

const macInfo = (version: string): string => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleIdentifier</key><string>local.sharetable.setup</string>
  <key>CFBundleName</key><string>ShareTable</string>
  <key>CFBundleExecutable</key><string>ShareTable</string>
  <key>CFBundleIconFile</key><string>ShareTable</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>${version}</string>
</dict></plist>
`;
const MAC_START = `#!/bin/sh
PROGRAM=$(CDPATH= cd -- "$(dirname -- "$0")/../Resources/program" && pwd -P) || exit 1
${OWN_NODE}
exec "$PROGRAM/node" "$PROGRAM/manage.js" guide "$@"
`;
/** The form of an `.icns` with one picture of 512 by 512. */
function macIcon(png: Buffer): Buffer {
  const head = Buffer.from('icns\0\0\0\0ic09\0\0\0\0', 'latin1');
  head.writeUInt32BE(png.length + 16, 4);
  head.writeUInt32BE(png.length + 8, 12);
  return Buffer.concat([head, png]);
}
/** Only on a Mac: `hdiutil` and `codesign` belong to it. */
export function buildMacImage(program: string, out: string, version: string): void {
  const folder = mkdtempSync(join(tmpdir(), 'sharetable-image-'));
  try {
    const app = join(folder, 'ShareTable.app');
    const contents = join(app, 'Contents');
    mkdirSync(join(contents, 'MacOS'), { recursive: true });
    cpSync(program, join(contents, 'Resources', 'program'), { recursive: true });
    writeFileSync(join(contents, 'Info.plist'), macInfo(version));
    writeFileSync(join(contents, 'Resources', 'ShareTable.icns'), macIcon(readFileSync(join(root, 'packages/web/public/icon-512.png'))));
    const start = join(contents, 'MacOS', 'ShareTable');
    writeFileSync(start, MAC_START);
    chmodSync(start, 0o755);
    // Signed by nobody ("-"). Without even that, a new Mac calls a downloaded app damaged instead of asking.
    execFileSync('/usr/bin/codesign', ['--force', '--sign', '-', app], { stdio: 'inherit' });
    execFileSync('/usr/bin/hdiutil', ['create', '-volname', 'ShareTable', '-srcfolder', folder, '-format', 'UDZO', '-ov', out], { stdio: 'inherit' });
  } finally { rmSync(folder, { recursive: true, force: true }); }
}
