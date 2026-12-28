import { z } from 'zod';
import { scheduleSchema } from '../../automation/triggers.ts';
import { idSchema } from '../../model/ids.ts';
import { createAutomationSchema, listRunsSchema, mailToMeSchema, moveAutomationSchema, testAutomationSchema, updateAutomationSchema } from '../automations.ts';
import { allowSecretSchema, createSecretSchema, replaceSecretSchema, secretSharingSchema, setAllowedAddressesSchema, stopSecretSchema } from '../scripts.ts';
import type { Route } from '../routeTypes.ts';

/** Whoever builds automations reaches every record of the base with them, so the history hides nothing from them either (decision 015). */
const builds = { kind: 'permission', permissions: ['automation.edit'], scope: 'baseId' } as const;
/** Never with an API token, also not with one that writes scripts: it would be one secret that opens the way to others. */
const writesScripts = { kind: 'permission', permissions: ['script.edit'], scope: 'baseId' } as const;
/** Never with an API token either: it could write to any address with whatever the base has in it (decision 029). */
const mails = 'an email in it needs mail.send, which no token has';
/** Whoever manages the access sees what is there and can end it, without being able to use it (decision 024). */
const looksAfterSecrets = { ...writesScripts, or: 'access.manage' } as const;
const secrets = '/api/v1/bases/:baseId/secrets';
const oneSecret = `${secrets}/:secretId` as const;
const ownSecret = 'only who made the secret, or access.manage';
const addresses = '/api/v1/bases/:baseId/allowed-addresses';
const all = '/api/v1/bases/:baseId/automations';
const one = `${all}/:automationId` as const;
const run = '/api/v1/bases/:baseId/runs/:runId';
const clicks = '/api/v1/bases/:baseId/tables/:tableId/records/:recordId/clicks';

export const automationRoutes = {
  listAutomations: { method: 'GET', path: all, summary: 'Automations of a base', guard: builds, tokens: 'read' },
  createAutomation: {
    method: 'POST', path: all, takes: 'large', summary: 'Create one, switched off', tokens: 'write', audit: 'createAutomation', body: createAutomationSchema,
    guard: { ...builds, also: `a script in it needs script.edit and every secret it names; a token has that only if it was made for it; ${mails}` },
  },
  readAutomation: { method: 'GET', path: one, summary: 'Draft, what is missing in it, and the published version', guard: builds, tokens: 'read' },
  updateAutomation: {
    method: 'PATCH', path: one, takes: 'large', summary: 'Change the draft or the name; what runs stays the same', tokens: 'write', body: updateAutomationSchema,
    guard: { ...builds, also: 'a new or changed script needs script.edit and every secret it names; a token has that only if it was made for it; a new or changed email needs mail.send, which no token has' },
  },
  moveAutomation: { method: 'POST', path: `${one}/order`, summary: 'Put it in front of another one or into another section', guard: builds, body: moveAutomationSchema },
  publishAutomation: {
    method: 'POST', path: `${one}/publish`, summary: 'Make the draft the version that runs', guard: { ...builds, also: `a new or changed script needs every secret it names; ${mails}` }, tokens: 'write', audit: 'publishAutomation',
    body: z.strictObject({ ifRevision: z.int().optional(), /** Also switches it on. */ andSwitchOn: z.boolean().default(false) }),
  },
  switchAutomation: { method: 'POST', path: `${one}/state`, summary: 'Switch on or off; on also ends a pause', guard: builds, tokens: 'write', audit: 'switchAutomation', body: z.strictObject({ on: z.boolean() }) },
  removeAutomation: { method: 'DELETE', path: one, summary: 'Move to trash; it is switched off', guard: builds, audit: 'removeAutomation' },
  testAutomation: {
    method: 'POST', path: `${one}/test`, summary: 'Run the draft, or one step of it, with real data', tokens: 'write', audit: 'testAutomation', body: testAutomationSchema,
    guard: { ...builds, also: 'the scripts in it need every secret they name' },
  },
  previewSchedule: { method: 'POST', path: `${all}/schedule`, summary: 'The next five times of a schedule', guard: builds, body: z.strictObject({ schedule: scheduleSchema }) },

  listRuns: { method: 'GET', path: '/api/v1/bases/:baseId/runs', summary: 'Runs, newest first, in pages', guard: builds, tokens: 'read', query: listRunsSchema },
  readRun: { method: 'GET', path: run, summary: 'One run with everything its steps read and gave', guard: builds, tokens: 'read' },
  runAgain: { method: 'POST', path: `${run}/again`, summary: 'Run again with the same trigger data and the version that is live now', guard: builds, audit: 'runAgain' },
  stopRun: { method: 'POST', path: `${run}/stop`, summary: 'Stop a run that waits or is running; what it did stays', guard: builds, audit: 'stopRun' },

  mailToMe: {
    method: 'POST', path: `${run}/mail`, summary: 'Send the email of a tested step to the own address, and to nobody else', audit: 'mailToMe', body: mailToMeSchema,
    guard: { kind: 'permission', permissions: ['automation.edit', 'mail.send'], scope: 'baseId', also: 'only a test' },
  },

  listSecrets: {
    method: 'GET', path: secrets, summary: 'Secrets of a base: names and who uses them, never a value', guard: { ...looksAfterSecrets, also: 'one that is not shared with the person is only there for access.manage' },
  },
  createSecret: { method: 'POST', path: secrets, summary: 'Keep a new secret for scripts', guard: writesScripts, audit: 'createSecret', body: createSecretSchema },
  replaceSecret: { method: 'PUT', path: oneSecret, summary: 'Give a secret a new value', guard: { ...looksAfterSecrets, also: ownSecret }, audit: 'replaceSecret', body: replaceSecretSchema },
  removeSecret: { method: 'DELETE', path: oneSecret, summary: 'Delete a secret for good', guard: { ...looksAfterSecrets, also: ownSecret }, audit: 'removeSecret' },
  shareSecret: {
    method: 'PUT', path: `${oneSecret}/sharing`, summary: 'Say who may use a secret in scripts', guard: { ...looksAfterSecrets, also: `${ownSecret}, who can only share it with fewer people` }, audit: 'shareSecret',
    body: secretSharingSchema,
  },
  allowSecret: {
    method: 'POST', path: `${oneSecret}/allow`, summary: 'Let the scripts of these automations use a secret that they name', audit: 'allowSecret', body: allowSecretSchema,
    guard: { kind: 'permission', permissions: ['script.edit', 'automation.edit'], scope: 'baseId', also: 'the secret must be shared with the person' },
  },
  stopSecret: {
    method: 'POST', path: `${oneSecret}/stop`, summary: 'End the use of a secret in one automation, or wherever it was allowed by somebody who may not use it any more', guard: { ...looksAfterSecrets, also: ownSecret },
    audit: 'stopSecret', body: stopSecretSchema,
  },
  listAllowedAddresses: { method: 'GET', path: addresses, summary: 'Special addresses that scripts of this base may reach', guard: { ...writesScripts, or: 'settings.manage' } },
  setAllowedAddresses: {
    method: 'PUT', path: addresses, summary: 'Set all of them', guard: { kind: 'permission', permissions: ['settings.manage'], scope: 'installation' }, confirm: true, audit: 'setAllowedAddresses',
    body: setAllowedAddressesSchema,
  },

  clickButton: {
    method: 'POST', path: clicks, summary: 'Click a button of a record',
    guard: { kind: 'permission', permissions: ['record.update'], scope: 'tableId', also: 'the record and the button field must be visible' }, doors: true, tokens: 'write', body: z.strictObject({ fieldId: idSchema('field') }),
  },
  readClick: {
    method: 'GET', path: `${clicks}/:runId`, summary: 'Whether an own click is done', doors: true, tokens: 'read',
    guard: { kind: 'permission', permissions: ['record.update'], scope: 'tableId', also: 'only runs that the same person started with a click' },
  },
} satisfies Record<string, Route>;
