/** Size limits. Raising one needs a decision in docs/decisions, not just an edit here. */
export const MAX_CODE_LINES = 300;
export const MAX_MARKDOWN_LINES = 250;
/** Long lines would be a way around the line limit. Tables of data stay readable up to this. */
export const MAX_LINE_LENGTH = 400;
/** Under a package's `src`. What stands further right is easily overlooked, a guard or an audit entry for example. */
export const MAX_SOURCE_LINE_LENGTH = 240;
export const README_NEEDED_FROM_FILES = 3;
/** What the browser loads before the first screen is there (decision 011). */
export const MAX_FIRST_SCREEN_KB = 250;
/** The page of a form by link. People open it once, on any phone and any network. */
export const MAX_FORM_PAGE_KB = 110;

/** Generated files and tables of test cases only. Paths start at the repository root; a folder ends with "/". */
export const SIZE_EXEMPT: readonly string[] = ['pnpm-lock.yaml', 'docs/developers/reference/'];

export const ALLOWED_LICENCES: ReadonlySet<string> = new Set(['MIT', 'MIT-0', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', '0BSD', 'ISC']);

/** Development tools that never reach the installed app, with the reason. */
export const DEV_LICENCE_EXCEPTIONS: Readonly<Record<string, string>> = {};
