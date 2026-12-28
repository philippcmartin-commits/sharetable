import { fileURLToPath } from 'node:url';

/** Set by `tools/build/program.ts`, which puts everything into one folder. */
declare const BUILT_VERSION: string | undefined;
const isBuilt = typeof BUILT_VERSION === 'string';
const at = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

/** Translates in a thread of its own. */
export const TRANSLATE_THREAD = at(isBuilt ? './translate.js' : './translate/thread.ts');
/** What runs in the frame, with React. Made by `tools/build/frame.ts`. */
export const FRAME_SCRIPT = at(isBuilt ? './frame.js' : '../dist/frame.js');
/** A function, because it is only there for who translates. */
export const tailwindFile = (): string => (isBuilt ? at('./tailwind.css') : fileURLToPath(import.meta.resolve('tailwindcss/index.css')));
