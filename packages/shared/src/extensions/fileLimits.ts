/** `bytes`: all files together, as UTF-8. */
export const EXTENSION_LIMITS = { files: 100, bytes: 2_000_000, pathLength: 200 } as const;
export const MANIFEST_FILE = 'extension.json';
/** Plain names with folders. Nothing that begins with a point, so there is no way up and nothing hidden. */
export const EXTENSION_PATH = /^(?:[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}\/){0,8}[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}\.(?:tsx|ts|jsx|js|css|json|svg)$/;
export interface ExtensionFile { path: string; text: string }
export type ExtensionFiles = ExtensionFile[];
