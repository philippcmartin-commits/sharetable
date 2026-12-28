import { EMPTY_DRAFT } from '@sharetable/shared';
import type { AutomationRouteName } from '@sharetable/shared';
import { MARK } from './cast.ts';
import type { Things } from './cast.ts';
import { everyRoute, inBase, inTable, installation } from './matrix.ts';
import type { Case } from './matrix.ts';

const one = (t: Things) => `/bases/${t.base}/automations/${t.automation}`;
/** A token that only reads has nothing but reading records, also on a route that such tokens may ask. */
const noReadToken = { readToken: 'notAllowed' } as const;
/** Building automations is a separate permission that only Owners have by themselves. */
const builders = (tokens?: 'read' | 'write') => inBase('owner', tokens ? { tokens, but: noReadToken } : {});
/** Each clicks in a record of their own, so that nobody has to wait for the click of another one. Whoever may not click asks for the click of somebody else. */
const clickOfMyOwn: Case['request'] = async (t, actor, send) => {
  const made = await send('boss', 'POST', `${t.inTable}/records`, { records: [{ fields: { [t.nameField]: `${MARK} Clicked` } }] });
  const clicks = `${t.inTable}/records/${made.body.records[0].id}/clicks`;
  const own = await send(actor, 'POST', clicks, { fieldId: t.button });
  const who = own.status === 200 ? actor : 'boss';
  const { runId } = own.status === 200 ? own.body : (await send(who, 'POST', clicks, { fieldId: t.button })).body;
  // What the run changes must not look like a change by the request.
  while (['waiting', 'running'].includes((await send(who, 'GET', `${clicks}/${runId}`)).body.status));
  return [`${clicks}/${runId}`];
};
const cases: Record<AutomationRouteName, Case> = {
  listAutomations: { expected: builders('read'), request: (t) => [`/bases/${t.base}/automations`] },
  createAutomation: { expected: builders('write'), request: (t) => [`/bases/${t.base}/automations`, { name: `${MARK} New`, draft: EMPTY_DRAFT }] },
  readAutomation: { expected: builders('read'), request: (t) => [one(t)] },
  updateAutomation: { expected: builders('write'), request: (t) => [one(t), { name: `${MARK} Renamed` }] },
  moveAutomation: { expected: builders(), request: (t) => [`${one(t)}/order`, { before: null, section: `${MARK} Section` }] },
  publishAutomation: { expected: builders('write'), request: (t) => [`${one(t)}/publish`, { andSwitchOn: true }] },
  switchAutomation: { expected: builders('write'), request: (t) => [`${one(t)}/state`, { on: false }] },
  removeAutomation: { expected: builders(), request: (t) => [one(t)] },
  testAutomation: { expected: builders('write'), request: (t) => [`${one(t)}/test`, { recordId: t.record }] },
  previewSchedule: { expected: builders(), request: (t) => [`/bases/${t.base}/automations/schedule`, { schedule: { every: 'hours', step: 2, start: '2026-12-01T08:00:00.000Z' } }] },
  listRuns: { expected: builders('read'), request: (t) => [`/bases/${t.base}/runs`] },
  readRun: { expected: builders('read'), request: (t) => [`/bases/${t.base}/runs/${t.run}`] },
  runAgain: { expected: builders(), request: (t) => [`/bases/${t.base}/runs/${t.run}/again`] },
  // It is over already.
  stopRun: { through: 'conflict', expected: builders(), request: (t) => [`/bases/${t.base}/runs/${t.run}/stop`] },
  // The run of the matrix is no test of an email. Never with a token.
  mailToMe: { through: 'conflict', expected: builders(), request: (t) => [`/bases/${t.base}/runs/${t.run}/mail`, { path: 'stp00000000000000' }] },
  // Only people, never tokens.
  listSecrets: { expected: builders(), request: (t) => [`/bases/${t.base}/secrets`] },
  createSecret: { expected: builders(), request: (t) => [`/bases/${t.base}/secrets`, { name: `${MARK}_new`, value: `${MARK} value 2` }] },
  replaceSecret: { expected: builders(), request: (t) => [`/bases/${t.base}/secrets/${t.secret}`, { value: `${MARK} value 3` }] },
  removeSecret: { expected: builders(), request: (t) => [`/bases/${t.base}/secrets/${t.secret}`] },
  shareSecret: { expected: builders(), request: (t) => [`/bases/${t.base}/secrets/${t.secret}/sharing`, { with: 'maker' }] },
  allowSecret: { expected: builders(), request: (t) => [`/bases/${t.base}/secrets/${t.secret}/allow`, { automations: [{ id: t.automation, revision: 1 }] }] },
  stopSecret: { expected: builders(), request: (t) => [`/bases/${t.base}/secrets/${t.secret}/stop`, { automationId: t.automation }] },
  // Whoever manages the settings decides about the local network, also for a base they have no role in.
  listAllowedAddresses: { expected: inBase('owner', { but: { settingsOnly: 'yes' } }), request: (t) => [`/bases/${t.base}/allowed-addresses`] },
  setAllowedAddresses: { expected: installation('settings'), request: (t) => [`/bases/${t.base}/allowed-addresses`, { addresses: [{ host: '192.168.0.10', port: 8080 }] }] },
  clickButton: { expected: inTable('editor', { tokens: 'write' }), request: (t) => [`${t.inTable}/records/${t.record}/clicks`, { fieldId: t.button }] },
  readClick: { expected: inTable('editor', { tokens: 'read', but: noReadToken }), request: clickOfMyOwn },
};
everyRoute(cases);
