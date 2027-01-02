import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { root } from '../files.ts';

const WINDOWS = process.env['SystemRoot'] ?? 'C:\\Windows';
/** Every Windows 10 and 11 has it, so nobody has to install anything to build this. */
const COMPILER = join(WINDOWS, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
const POWERSHELL = join(WINDOWS, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const SOURCES = join(root, 'packages', 'setup', 'windows');

interface Wanted { out: string; title: string; version: string; sources: string[]; libraries: string[]; carries?: string }

/** What Windows shows under "Properties", "Details". Only numbers fit there, so `0.3.0-beta` loses its end in one of the two. */
function details({ title, version }: Wanted): string {
  const numbers = `${/^\d+\.\d+\.\d+/.exec(version)?.[0] ?? '0.0.0'}.0`;
  const lines = { Title: title, Product: 'Toastable', Description: title, Version: numbers, FileVersion: numbers, InformationalVersion: version };
  return `using System.Reflection;\n${Object.entries(lines).map(([name, value]) => `[assembly: Assembly${name}(${JSON.stringify(value)})]`).join('\n')}\n`;
}

function compile(wanted: Wanted): void {
  if (!existsSync(COMPILER)) throw new Error(`The compiler of Windows is not at ${COMPILER}`);
  const folder = mkdtempSync(join(tmpdir(), 'toastable-compile-'));
  try {
    const about = join(folder, 'About.cs');
    writeFileSync(about, details(wanted));
    execFileSync(COMPILER, [
      '/nologo', '/noconfig', '/target:winexe', '/platform:x64', '/optimize+', '/warnaserror+', '/codepage:65001', `/out:${wanted.out}`,
      `/win32manifest:${join(SOURCES, 'app.manifest')}`, `/win32icon:${join(SOURCES, 'Toastable.ico')}`,
      ...['System.dll', 'System.Core.dll', 'System.Windows.Forms.dll', ...wanted.libraries].map((name) => `/r:${name}`),
      ...(wanted.carries === undefined ? [] : [`/resource:${wanted.carries},program.zip`]),
      ...wanted.sources.map((name) => join(SOURCES, name)), about,
    ], { stdio: ['ignore', 'inherit', 'inherit'] });
  } finally { rmSync(folder, { recursive: true, force: true }); }
}

/** `Toastable.exe` for the start menu. It lies in the program, and installing puts it beside `Toastable.cmd`. */
export function buildLauncher(program: string, version: string): void {
  compile({ out: join(program, 'Toastable.exe'), title: 'Toastable', version, sources: ['Launcher.cs', 'WindowIcon.cs', 'OurNode.cs', 'Said.cs'], libraries: [] });
}

/** `Toastable-Setup.exe`: one file with the whole program in it. */
export function buildWindowsSetup(program: string, out: string, version: string): void {
  const folder = mkdtempSync(join(tmpdir(), 'toastable-pack-'));
  try {
    const carries = join(folder, 'program.zip');
    // The paths go beside the command and not into it, so no sign in them can become a part of it.
    execFileSync(POWERSHELL, ['-NoProfile', '-NonInteractive', '-Command', "$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::CreateFromDirectory($env:PACK_FROM, $env:PACK_TO, 'Optimal', $false)"], {
      env: { ...process.env, PACK_FROM: program, PACK_TO: carries }, stdio: ['ignore', 'inherit', 'inherit'],
    });
    compile({ out, title: 'Toastable Setup', version, sources: ['Setup.cs', 'OurNode.cs', 'Said.cs'], libraries: ['System.Drawing.dll', 'System.IO.Compression.dll', 'System.IO.Compression.FileSystem.dll'], carries });
  } finally { rmSync(folder, { recursive: true, force: true }); }
}
