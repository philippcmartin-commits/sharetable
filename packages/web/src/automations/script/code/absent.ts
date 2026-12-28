import { t } from '@sharetable/shared';
interface Absent { names: readonly string[]; /** A whole sentence: what to use instead. */ instead: string }
/** What scripts from elsewhere use and what isn't here, by the kind it would belong to. '' are globals. The runner says the same when such a line runs. */
export const ABSENT: Readonly<Record<string, readonly Absent[]>> = {
  '': [
    { names: ['require', 'module', 'exports', 'importScripts'], instead: t('A script can\'t load modules. Paste the functions you need into the code.') },
    { names: ['process', 'Buffer', '__dirname', '__filename', 'global', 'setImmediate'], // no text
      instead: t('A script has no access to the computer it runs on. For secrets use input.secret(), for bytes TextEncoder and btoa().') },
    { names: ['window', 'document', 'location', 'navigator', 'localStorage', 'sessionStorage', 'alert', 'confirm', 'prompt'],
      instead: t('A script has no page. Use console.log() to show something, and output.set() for later steps.') },
    { names: ['FormData', 'Blob', 'File', 'ReadableStream', 'WebSocket', 'XMLHttpRequest'], // no text
      instead: t('Use fetch(). It takes a text, URLSearchParams or bytes, and answers with everything at once.') },
  ],
  Base: [{ names: ['createTableAsync'], instead: t('A script can\'t change tables and fields.') }],
  Table: [{ names: ['createFieldAsync', 'updateNameAsync', 'updateDescriptionAsync'], instead: t('A script can\'t change tables and fields.') }],
  Field: [{ names: ['updateNameAsync', 'updateDescriptionAsync', 'updateOptionsAsync'], instead: t('A script can\'t change tables and fields.') }],
  Input: [{ names: ['textAsync', 'buttonsAsync', 'tableAsync', 'viewAsync', 'fieldAsync', 'recordAsync', 'fileAsync'],
    instead: t('Nobody sits in front of a script. Give the step an input and read it with input.config().') }],
  Output: [{ names: ['text', 'markdown', 'table', 'inspect', 'clear'], instead: t('A script has no page. Use console.log(), or output.set() for later steps.') }],
  Console: [{ names: ['table', 'dir', 'trace', 'assert', 'count', 'group', 'groupEnd', 'time', 'timeEnd'], instead: t('Use console.log().') }],
  Response: [{ names: ['blob', 'formData', 'body'], instead: t('Use text(), json() or arrayBuffer().') }],
};
export const insteadOf = (kind: string, name: string): string | null => ABSENT[kind]?.find(({ names }) => names.includes(name))?.instead ?? null;
