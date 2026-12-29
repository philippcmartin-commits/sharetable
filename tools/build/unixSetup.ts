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
# Toastable-Setup.run: a script with the packed program behind it. Unpacks it, asks its questions in a window, and takes it away again.
# For a server without a screen: sudo sh Toastable-Setup.run server tables.example.com
set -u
umask 077
[ "\${1:-}" = server ] || set -- guide "$@"
if [ "$1" = guide ] && [ "$(id -u)" = 0 ]; then
  echo "Start this without sudo: Toastable belongs to your own account. For a rented server: sudo sh $0 server tables.example.com" >&2
  exit 1
fi
case "$(uname -m)" in
  x86_64 | amd64) PROCESSOR=x64 ;;
  aarch64 | arm64) PROCESSOR=arm64 ;;
  *) PROCESSOR=$(uname -m) ;;
esac
if [ "$PROCESSOR" != __PROCESSOR__ ]; then
  echo "This file is for processors of the kind __PROCESSOR__, and this computer has $PROCESSOR. Toastable-Setup.run is for x64, Toastable-Setup-arm64.run for arm64." >&2
  exit 1
fi
HERE=$(mktemp -d "\${TMPDIR:-/tmp}/toastable-setup.XXXXXXXXXXXX") || exit 1
trap 'rm -rf "$HERE"' EXIT
trap 'exit 1' HUP INT TERM
if ! tail -n +__LINES__ "$0" | tar -xzf - -C "$HERE"; then
  echo "Toastable couldn't be unpacked. It needs 1 GB of free space, and the whole file: download it again." >&2
  exit 1
fi
if ! "$HERE/node" --version >/dev/null 2>&1; then
  echo "Toastable can't start from $HERE. Name a folder where programs may run: TMPDIR=\\"\\$HOME\\" sh $0" >&2
  exit 1
fi
${OWN_NODE}
"$HERE/node" "$HERE/manage.js" "$@"
exit $?
`;
/** The script, and right behind its last line the packed program. */
export function linuxSetup(packed: Buffer, processor: string = process.arch): Buffer {
  return Buffer.concat([Buffer.from(RUN.replace('__LINES__', String(RUN.split('\n').length)).replaceAll('__PROCESSOR__', processor)), packed]);
}
/** One for each kind of processor. Most computers have the first. */
export const linuxSetupName = (processor: string = process.arch): string => (processor === 'arm64' ? 'Toastable-Setup-arm64.run' : 'Toastable-Setup.run');
export function buildLinuxSetup(program: string, out: string): void {
  writeFileSync(out, linuxSetup(execFileSync('tar', ['-czf', '-', '--owner=0', '--group=0', '-C', program, '.'], { maxBuffer: 1024 ** 3, stdio: ['ignore', 'pipe', 'inherit'] })), { mode: 0o755 });
}

const macInfo = (version: string): string => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleIdentifier</key><string>local.toastable.setup</string>
  <key>CFBundleName</key><string>Toastable</string>
  <key>CFBundleExecutable</key><string>Toastable</string>
  <key>CFBundleIconFile</key><string>Toastable</string>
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
  const folder = mkdtempSync(join(tmpdir(), 'toastable-image-'));
  try {
    const app = join(folder, 'Toastable.app');
    const contents = join(app, 'Contents');
    mkdirSync(join(contents, 'MacOS'), { recursive: true });
    cpSync(program, join(contents, 'Resources', 'program'), { recursive: true });
    writeFileSync(join(contents, 'Info.plist'), macInfo(version));
    writeFileSync(join(contents, 'Resources', 'Toastable.icns'), macIcon(readFileSync(join(root, 'packages/web/public/icon-512.png'))));
    const start = join(contents, 'MacOS', 'Toastable');
    writeFileSync(start, MAC_START);
    chmodSync(start, 0o755);
    // Signed by nobody ("-"). Without even that, a new Mac calls a downloaded app damaged instead of asking.
    execFileSync('/usr/bin/codesign', ['--force', '--sign', '-', app], { stdio: 'inherit' });
    execFileSync('/usr/bin/hdiutil', ['create', '-volname', 'Toastable', '-srcfolder', folder, '-format', 'UDZO', '-ov', out], { stdio: 'inherit' });
  } finally { rmSync(folder, { recursive: true, force: true }); }
}
