import { DEFAULT_SCRIPT_LIMITS, locale, SCRIPT_MOST, t } from '@sharetable/shared';

interface Chapter { title: string; lines: readonly string[] }
const { seconds, memoryMb, fetches, fetchSeconds, recordsPerBatch } = DEFAULT_SCRIPT_LIMITS;
const megabytes = (bytes: number): string => `${(bytes / 1_000_000).toLocaleString(locale())} MB`;

export const CHAPTERS: readonly Chapter[] = [
  { title: t('What a script may do'), lines: [
    t('A script can read and change every record of this base, whoever started the automation. It can also send what it reads to any address on the internet.'),
    t('So only people you trust with the whole base should write scripts, and nobody should paste one they don\'t understand.'),
    t('A test does the real thing too: records are changed and messages are sent.'),
  ] },
  { title: t('How it works'), lines: [
    t('The code is JavaScript and runs once from top to bottom. await can stand anywhere outside of a function.'),
    t('Everything whose name ends in Async takes a moment: put await in front of it, or the script goes on without the answer.'),
    t('Values from earlier steps come in as inputs, and output.set() hands values on. Name both in the settings of the step.'),
    t('Passwords and keys belong into secrets and never into the code. Everybody who can read the automation can read the code.'),
    t('Records are copies from the moment they were read. After writing, read them again to see the change.'),
    t('Names of tables and fields can change. An ID stays, so the switch below the code can write IDs, with the name beside them.'),
  ] },
  { title: t('Time is UTC'), lines: [
    t('new Date() and every date with a time are in UTC, not in the time zone of the base. A field with only a day gives a text such as "2027-03-31".'),
    t('For a time as people read it use toLocaleString(\'en\', { timeZone: \'Europe/Berlin\' }).'),
  ] },
  { title: t('Limits'), lines: [
    t('Usually {minutes} minutes, {memory} MB of memory, {fetches} requests with {seconds} seconds each. Whoever runs the server can change these.', {
      minutes: seconds / 60, memory: memoryMb, fetches, seconds: fetchSeconds }),
    t('Up to {number} records in one createRecordsAsync, updateRecordsAsync or deleteRecordsAsync. A longer list goes in parts.', { number: recordsPerBatch }),
    t('A request can send {sent} and get {received}. The console keeps {number} characters.', {
      sent: megabytes(SCRIPT_MOST.requestBytes), received: megabytes(SCRIPT_MOST.responseBytes), number: SCRIPT_MOST.console }),
    t('When a script stops halfway, what it has written before stays.'),
  ] },
  { title: t('Scripts from elsewhere'), lines: [
    t('Code that uses base, table and record functions with these names often runs as it is. What is missing gets a mark, with what to use instead.'),
    t('There is no page and nobody to ask: no buttons, no choices, no output as text or table. Use inputs, console.log() and output.set().'),
    t('No modules: no require, no import, and nothing of Node such as process or Buffer.'),
    t('Scripts can\'t create or change tables and fields.'),
    t('fetch gives the whole answer at once, without streams, files or FormData.'),
    t('IDs in the code belong to the other base. Change them to the names or IDs of this one.'),
  ] },
];
