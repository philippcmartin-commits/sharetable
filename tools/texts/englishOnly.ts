/** Folders and files whose texts stay English (decision 025), as they begin below `packages/`. */
export const ENGLISH_ONLY: readonly string[] = [
  // For programs and whoever writes them.
  'shared/src/api/routes', 'server/src/handlers/openApi/', 'server/src/mcp/',
  // The languages call themselves by their own name.
  'shared/src/language/',
  // An error report is read by those who make Toastable, whatever the person speaks who sends it.
  'shared/src/reports/',
  // For whoever runs the server: commands, the log, the database. The window of the setup has its texts in `setup/src/guide`.
  'setup/src/main', 'setup/src/install', 'setup/src/repair', 'setup/src/found', 'setup/src/programFiles', 'setup/src/folders', 'setup/src/refusal', 'setup/src/place', 'setup/src/run', 'setup/src/server/', 'setup/src/trial', 'setup/src/restore', 'setup/src/dataCopy', 'setup/src/tables', 'setup/src/systems/', 'setup/src/app/', 'setup/src/join/', 'setup/src/window/',
  'server/src/app/', 'server/src/db/',
  // The description of the API, for programs and whoever writes them; the words that no password may be made of.
  'server/src/handlers/openApi/', 'server/src/accounts/commonWords',
  // The help of the functions, for an AI: the editor of formulas has its own in `web/src/structure/settings`. Their errors stand in `messages.ts`.
  'server/src/formula/functions/',
  // What makes a file of a backup unfit: only yes or no is read of it.
  'shared/src/moving/backupFormat',
  // What is wrong with a parcel, for the log and for the command that checks one: people are told by the code `broken`.
  'server/src/data/moving/snapshots/sealed', 'server/src/data/moving/snapshots/parcel', 'server/src/data/moving/parcel/folder',
  // Copies are read and restored by a command, and the rounds that make them write to the log. The form of the changelog matters to whoever writes it.
  'server/src/backup/box', 'server/src/backup/keyFile', 'server/src/backup/list', 'server/src/backup/restoring/', 'server/src/backup/round', 'server/src/backup/shelf',
  'server/src/updates/changelog',
  // What a script is told: its exceptions, its console, and why it was stopped.
  'server/src/automation/scripts/', 'server/src/outgoing/',
  // Examples of scripts, the functions of the language beside our own reference, the names of its grammar, and the styles of the editor.
  'web/src/automations/script/help/examples', 'web/src/automations/script/code/kinds', 'web/src/automations/script/code/Reading', 'web/src/automations/script/code/nodes',
  'web/src/automations/script/editor/look', 'web/src/automations/script/editor/completion',
];
/** Not translated yet. Whoever translates one takes it out of here; when nothing is left, this goes. */
export const NOT_YET: readonly string[] = [
  // Goes into the history of runs, whose columns (runs.error, run_steps.error) hold a plain text that many people read.
  'server/src/automation/running/', 'server/src/automation/matching/session',
];
