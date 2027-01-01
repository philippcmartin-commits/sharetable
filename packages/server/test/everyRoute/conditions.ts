import { expect } from 'vitest';
import type { RouteName } from '@toastable/shared';
import type { ActorName, Reply, Send, Site } from './cast.ts';

/*
 * What applies on top of the role. Written by hand like everything here: a route that loses its `confirm` or its `audit` fails a test.
 */
/** Someone who finds an unlocked computer must not get further than reading: rights, accounts, secrets, whole tables, whole bases. */
export const ASKS_FOR_PASSWORD: ReadonlySet<RouteName> = new Set<RouteName>([
  'createRole', 'updateRole', 'removeRole', 'grantInWorkspace', 'revokeInWorkspace', 'grantInBase', 'revokeInBase', 'setFieldRule', 'setRecordRule', 'removeRule',
  'grantSeparateInWorkspace', 'grantSeparateInBase', 'revokeSeparateInWorkspace', 'revokeSeparateInBase', 'startViewAs', 'grantInstallation', 'revokeInstallation',
  'changePassword', 'startTotp', 'finishTotp', 'removeTotp', 'inviteUser', 'sendInviteAgain', 'updateUser', 'removeUser', 'createResetLink', 'removeSecondFactor', 'updateGroup', 'removeGroup', 'updateSettings',
  'createExport', 'createToken', 'removeWorkspace', 'removeBase', 'setMailServer', 'removeMailServer', 'setAllowedAddresses',
  'createFormLink', 'setNetwork', 'installUpdate', 'updateAiSettings', 'updateBackups', 'listFolders', 'makeFolder', 'endRestorePause', 'removeSnapshot', 'packBase', 'setImportAddresses',
  'createSync', 'changeSync', 'takeOverSync', 'endSync',
  'previewSharing', 'shareInterface',
  'startSsoTie', 'removeTie', 'addSsoProvider', 'changeSsoProvider', 'removeSsoProvider', 'setSsoRules',
  'previewViewLink', 'createViewLink', 'previewTableLink', 'createTableLink',
]);
/** What works for someone who still has to set up the second factor that is required of everyone. Before signing in nobody knows who it is. */
export const WITHOUT_SECOND_FACTOR: ReadonlySet<RouteName> = new Set<RouteName>([
  'setupState', 'setup', 'signIn', 'inviteInfo', 'acceptInvite', 'resetPassword', 'askNewPassword', 'session', 'signOut', 'confirmPassword', 'startTotp', 'finishTotp',
  'lookForm', 'sendForm', 'formChoices', 'formPicture', 'uploadToForm',
  'openView', 'viewPage', 'viewRecords', 'viewRecord', 'viewItem', 'viewCode', 'viewFile', 'viewPicture', 'viewChange', 'viewCreate', 'viewDelete', 'viewChoices',
  'ssoOffer', 'startSsoSignIn', 'startSsoInvite', 'returnFromSso', 'finishSso', 'startSsoConfirm', 'listTies',
]);
/** What must be in the audit log. */
export const AUDITED: ReadonlySet<RouteName> = new Set<RouteName>([
  'createRole', 'updateRole', 'removeRole', 'grantInWorkspace', 'revokeInWorkspace', 'grantInBase', 'revokeInBase', 'setFieldRule', 'setRecordRule', 'removeRule',
  'grantSeparateInWorkspace', 'grantSeparateInBase', 'revokeSeparateInWorkspace', 'revokeSeparateInBase', 'startViewAs', 'explainAccess', 'explainInWorkspace', 'grantInstallation', 'revokeInstallation',
  'setup', 'signIn', 'signOut', 'acceptInvite', 'takeInvite', 'resetPassword', 'changePassword', 'finishTotp', 'removeTotp', 'endOwnSession', 'inviteUser', 'sendInviteAgain', 'removeInvite', 'updateUser', 'removeUser',
  'createResetLink', 'removeSecondFactor', 'endSession', 'createGroup', 'updateGroup', 'removeGroup', 'updateSettings', 'deleteRecords', 'createExport', 'readExport', 'createToken', 'updateToken', 'removeToken',
  'createWorkspace', 'removeWorkspace', 'restorePlace', 'createBase', 'removeBase', 'removeTable', 'removeField', 'restore', 'duplicateTable', 'duplicateField',
  'removeCommentOfOther', 'setMailServer', 'removeMailServer',
  'createAutomation', 'publishAutomation', 'switchAutomation', 'removeAutomation', 'testAutomation', 'runAgain', 'stopRun', 'mailToMe',
  'createSecret', 'replaceSecret', 'removeSecret', 'shareSecret', 'allowSecret', 'stopSecret', 'setAllowedAddresses',
  'createInterface', 'removeInterface', 'removePage', 'publishPage', 'unpublishPage', 'previewSharing', 'shareInterface',
  'createFormLink', 'updateFormLink', 'removeFormLink', 'setNetwork', 'installUpdate', 'updateAiSettings', 'setBaseInstructions',
  'updateBackups', 'makeFolder', 'takeBackup', 'endRestorePause', 'takeSnapshot', 'restoreSnapshot', 'duplicateBase', 'removeSnapshot', 'stopMove', 'startImport', 'packBase', 'readPackedBase', 'startBaserow', 'setImportAddresses', 'lookAtAirtable', 'importAirtable',
  'createSync', 'changeSync', 'pauseSync', 'resumeSync', 'takeOverSync', 'linkSyncNames', 'unlinkSyncNames', 'endSync',
  'createExtension', 'addExtensionFile', 'publishExtension', 'removeExtension', 'restoreExtension', 'createExtensionPlace', 'updateExtensionPlace', 'removeExtensionPlace',
  'finishSso', 'removeTie', 'addSsoProvider', 'changeSsoProvider', 'removeSsoProvider', 'setSsoRules',
  'previewViewLink', 'createViewLink', 'updateViewLink', 'removeViewLink', 'createTableLink',
]);
/** Its entry comes when the file is complete, in the transaction that makes it available. `test/exports` has the test for that. */
const LATER: ReadonlySet<RouteName> = new Set<RouteName>(['createExport']);

/** What the memory answers with, which can differ from the database after an error. */
async function seen({ send, t }: Site): Promise<string[]> {
  const asked = [['GET', '/workspaces'], ['GET', `/bases/${t.base}`], ['GET', '/trash'], ['GET', `/bases/${t.base}/trash`], ['POST', `${t.inTable}/records/query`, {}]] as const;
  // Every reading has another time.
  return Promise.all(asked.map(async ([method, path, body]) => (await send('boss', method, path, body)).text.replace(/"readAt":[\d.]+/, '')));
}

/**
 * `ask` sends the example as the first admin, who may do everything. In none of the three cases may it change anything:
 * the password was entered long ago, a required second factor is missing, the entry in the audit log can't be written.
 */
export async function checkConditions(name: RouteName, site: Site, ask: (actor: ActorName) => Promise<Reply>, stored: () => unknown): Promise<void> {
  const { db, t } = site;
  const sessions = `sessions SET confirmed_at = %s WHERE user_id = '${t.people.boss}'`;
  const [before, looks] = [stored(), await seen(site)];
  const unchanged = async (when: string): Promise<void> => {
    expect(stored(), when).toEqual(before);
    expect(await seen(site), when).toEqual(looks);
  };

  if (ASKS_FOR_PASSWORD.has(name)) {
    const confirmed = String(db.prepare('SELECT confirmed_at FROM sessions WHERE user_id = ?').get(t.people.boss)?.['confirmed_at']);
    db.exec(`UPDATE ${sessions.replace('%s', "'2020-01-01T00:00:00.000Z'")}`);
    expect((await ask('boss')).code, 'long after the password was entered').toBe('passwordNeeded');
    db.exec(`UPDATE ${sessions.replace('%s', `'${confirmed}'`)}`);
    await unchanged('without the password');
  }
  if (!WITHOUT_SECOND_FACTOR.has(name)) {
    db.exec("INSERT INTO settings (key, value) VALUES ('requireSecondFactor', 'true')");
    expect((await ask('boss')).code, 'without the second factor').toBe('secondFactorNeeded');
    expect((await ask('writeToken')).code, 'a token of someone without the second factor').toBe('notSignedIn');
    db.exec("DELETE FROM settings WHERE key = 'requireSecondFactor'");
    await unchanged('without the second factor');
  }
  if (AUDITED.has(name) && !LATER.has(name)) {
    db.exec("CREATE TRIGGER full BEFORE INSERT ON audit_log BEGIN SELECT RAISE(ABORT, 'disk is full'); END");
    expect((await ask('boss')).status, 'without an entry in the audit log').toBe(500);
    db.exec('DROP TRIGGER full');
    await unchanged('without an entry in the audit log');
  }
}
/** The other direction: sends the request of the first admin without the password and the second factor, unless the lists say it needs them, and counts entries. */
export const sendWithout = (name: RouteName, { db, send, t }: Site): Send => async (...request) => {
  if (!ASKS_FOR_PASSWORD.has(name)) db.exec(`UPDATE sessions SET confirmed_at = NULL WHERE user_id = '${t.people.boss}'`);
  if (WITHOUT_SECOND_FACTOR.has(name)) db.exec("INSERT INTO settings (key, value) VALUES ('requireSecondFactor', 'true')");
  const entries = (): number => Number(db.prepare('SELECT count(*) AS n FROM audit_log').get()?.['n']);
  const before = entries();
  const reply = await send(...request);
  if (!LATER.has(name)) expect(entries() - before, 'entries in the audit log').toBe(AUDITED.has(name) ? 1 : 0);
  if (WITHOUT_SECOND_FACTOR.has(name)) db.exec("DELETE FROM settings WHERE key = 'requireSecondFactor'");
  return reply;
};
