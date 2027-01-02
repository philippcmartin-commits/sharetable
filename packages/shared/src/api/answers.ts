import type { Explanation } from '../access/actor.ts';
import type { ReadAttachment } from '../model/cells.ts';
import type { Id } from '../model/ids.ts';
import type { AccessAnswer, InstallationGrantEntry, PeopleAnswer, RoleSummary, WorkspaceAccessAnswer } from './access.ts';
import type { AiConnection, AiSettingsAnswer } from './ai.ts';
import type { AuditPage, CsrfToken, GroupView, InvitesAnswer, NewInvite, NewLink, SessionInfo, SessionView, TokenView, UserView } from './accounts.ts';
import type { AutomationSummary, AutomationView, ClickState, RunList, PageClicked, RunStarted, RunView } from './automations.ts';
import type { CommentPage, CommentVersions, ReadComment, SavedComment } from './comments.ts';
import type { ExportStarted, ExportState } from './exports.ts';
import type { ExtensionCode, ExtensionDraft, ExtensionList, ExtensionPlaceView, ExtensionPreview, ExtensionVersionFiles, ExtensionVersionSummary, UsableExtension, UsableVersions } from './extensions.ts';
import type { FieldDependencies } from './dependencies.ts';
import type { FormChoices, FormFile, FormLinkView, FormSent, FormView, NewFormLink, OpenForm } from './forms.ts';
import type { AirtableBases, AirtableLook } from './airtable.ts';
import type { ListAnswer } from './lists.ts';
import type { BackupsAnswer, FolderList } from './backups.ts';
import type { MailLogPage, MailServerAnswer, TestMailAnswer } from './mail.ts';
import type { ArrivalReport, MoveState, SnapshotSummary } from './moving.ts';
import type { BaserowLook } from './baserow.ts';
import type { CsvFile, ImportView, ParcelFileView } from './movingIn.ts';
import type { NetworkAnswer } from './network.ts';
import type { OverviewAnswer } from './overview.ts';
import type { SavedPicture } from './pictures.ts';
import type { SsoFinished, SsoLeaving, SsoOffer, SsoSettingsAnswer, TiesAnswer } from './sso.ts';
import type { StatusAnswer } from './status.ts';
import type { NewsAnswer, UpdatesAnswer } from './updates.ts';
import type { NewTableLink, TableLinkPreview, TableLinksAnswer } from './tableLinks.ts';
import type { NewViewLink, OpenedView, SharedChange, SharedChoices, SharedCode, SharedItem, SharedPage, SharedRecord, SharedRecords, ViewLinkPreview, ViewLinksAnswer } from './viewLinks.ts';
import type { CreatedSync, LinkedSyncNames, SyncLogPage, SyncOffer, SyncView } from './syncs.ts';
import type { BaseNotifications, InboxPage, NotificationSettings, RecordNotifications, UnreadCount } from './notifications.ts';
import type { PlanAnswer, PublishPlan, Shared, SharingAnswer } from './sharing.ts';
import type { InterfaceSummary, ItemAnswer, PageChoices, PageDraft, PageView } from './pages.ts';
import type { DeleteAnswer, DuplicateAnswer, HiddenFieldsAnswer, HistoryAnswer, QueryAnswer, RecordAnswer, WriteAnswer } from './records.ts';
import type { RouteName } from './routes.ts';
import type { AllowedAddresses, SecretSummary } from './scripts.ts';
import type { Settings } from './settings.ts';
import type { Destinations, BaseDescription, CreatedTable, FieldUpdate, FormulaCheck, RestoreAnswer, SavedField, TrashedPlace, TrashItem, Warnings, WorkspaceSummary } from './structure.ts';

/** `{}`: it worked, and there is nothing to say. */
type Done = Record<string, never>;
/** A file to download instead of JSON. */
export interface FileDownload { readonly file: true }
/** An OpenAPI 3.1 document of one base, as `readOpenApi` answers it. The schemas inside are JSON, checked by the tests in the server. */
export interface OpenApiDocument {
  openapi: '3.1.0'; info: { title: string; version: string };
  paths: Record<string, Record<string, Record<string, unknown>>>;
  components: { schemas: Record<string, Record<string, unknown>>; securitySchemes: { bearer: { type: 'http'; scheme: 'bearer' } } };
  security: { bearer: string[] }[];
}
type Made<K extends 'workspace' | 'base' | 'view' | 'group' | 'grant' | 'rule' | 'role' | 'secret' | 'interface' | 'provider'> = { id: K extends 'role' ? string : Id<Exclude<K, 'role'>> };

/** What each route answers when it works. The handlers and the app are both checked against it. Errors are in `errors.ts`. */
interface Answers {
  setupState: { needed: boolean; /** Whether this copy knows where newer versions are. Only said as long as there is no admin. */ canLook?: true };
  setup: CsrfToken; signIn: CsrfToken; session: SessionInfo & CsrfToken; confirmPassword: CsrfToken; signOut: Done;
  inviteInfo: { email: string; /** The interface it leads into, by name. */ to: string | null; /** Then only this account can take it. */ hasAccount: boolean;
    /** Of the account that was set up for them. Only a password is missing. */ name: string | null };
  acceptInvite: CsrfToken; takeInvite: Done; resetPassword: Done; askNewPassword: Done; changePassword: CsrfToken;
  startTotp: { secret: string; link: string }; finishTotp: CsrfToken & { recoveryCodes: string[] }; removeTotp: Done;
  chooseLanguage: Done; listOwnSessions: { sessions: SessionView[] }; endOwnSession: Done;
  listUsers: { users: UserView[] }; inviteUser: NewInvite; listInvites: InvitesAnswer; sendInviteAgain: NewInvite; removeInvite: Done;
  updateUser: Done; removeUser: Done; createResetLink: NewLink; removeSecondFactor: Done; listSessions: { sessions: SessionView[] }; endSession: Done;
  listGroups: { groups: GroupView[] }; createGroup: Made<'group'>; updateGroup: Done; removeGroup: Done;
  readSettings: Settings; updateSettings: Settings; readAudit: AuditPage;
  listTokens: { tokens: TokenView[] }; /** `secret` is shown this once. */ createToken: { id: Id<'token'>; secret: string }; updateToken: Done; removeToken: Done;

  ssoOffer: SsoOffer; startSsoSignIn: SsoLeaving; startSsoInvite: SsoLeaving; /** No answer in JSON: a page of the app follows. */ returnFromSso: Done; finishSso: SsoFinished;
  startSsoConfirm: SsoLeaving; listTies: TiesAnswer; startSsoTie: SsoLeaving; removeTie: Done;
  readSso: SsoSettingsAnswer; addSsoProvider: Made<'provider'>; changeSsoProvider: Done; removeSsoProvider: Done; setSsoRules: Done;

  listRoles: { roles: RoleSummary[] }; createRole: Made<'role'>; updateRole: Done; removeRole: Done;
  listWorkspaceAccess: WorkspaceAccessAnswer; explainInWorkspace: Explanation; grantInWorkspace: Made<'grant'>; revokeInWorkspace: Done; grantSeparateInWorkspace: Made<'grant'>; revokeSeparateInWorkspace: Done;
  listBaseAccess: AccessAnswer; grantInBase: Made<'grant'>; revokeInBase: Done; grantSeparateInBase: Made<'grant'>; revokeSeparateInBase: Done;
  setFieldRule: Made<'rule'> & Warnings; setRecordRule: Made<'rule'> & Warnings; removeRule: Warnings;
  peopleInWorkspace: PeopleAnswer; peopleInBase: PeopleAnswer; startViewAs: Done; stopViewAs: Done; explainAccess: Explanation;
  listInstallationGrants: { permissions: InstallationGrantEntry[] }; grantInstallation: Made<'grant'>; revokeInstallation: Done;

  listWorkspaces: { workspaces: WorkspaceSummary[] }; createWorkspace: Made<'workspace'>; updateWorkspace: Done; removeWorkspace: Done; listDestinations: Destinations;
  listTrashedPlaces: { places: TrashedPlace[] }; restorePlace: Done;
  createBase: Made<'base'>; readBase: BaseDescription; readOpenApi: OpenApiDocument; updateBase: Done; removeBase: Done; uploadPicture: SavedPicture; readPicture: FileDownload;
  createTable: CreatedTable; updateTable: Warnings; duplicateTable: MoveState & Warnings; removeTable: Done;
  createField: SavedField; updateField: FieldUpdate; duplicateField: SavedField; removeField: Done; checkFormula: FormulaCheck;
  createView: Made<'view'>; updateView: Done; removeView: Done;
  movePlace: Done; readUses: Warnings; readDependencies: FieldDependencies; listTrash: { items: TrashItem[] }; restore: RestoreAnswer;

  queryRecords: QueryAnswer; listRecords: ListAnswer; readRecord: RecordAnswer; createRecords: WriteAnswer; updateRecords: WriteAnswer; upsertRecords: WriteAnswer;
  duplicateRecords: DuplicateAnswer; linkNewRecords: WriteAnswer; deleteRecords: DeleteAnswer; readHiddenFields: HiddenFieldsAnswer; recordHistory: HistoryAnswer; restoreValue: WriteAnswer;
  uploadAttachment: ReadAttachment; readAttachment: FileDownload;
  listComments: CommentPage; createComment: SavedComment; removeComment: Done; toggleReaction: ReadComment;
  removeCommentOfOther: Done; editComment: SavedComment; commentVersions: CommentVersions; resolveComment: ReadComment;
  createExport: ExportStarted; readExportState: ExportState; readExport: FileDownload;

  listInbox: InboxPage; countInbox: UnreadCount; markRead: UnreadCount;
  readNotificationSettings: NotificationSettings; updateNotificationSettings: NotificationSettings;
  readBaseNotifications: BaseNotifications; setBaseNotifications: BaseNotifications; readRecordNotifications: RecordNotifications; setRecordNotifications: RecordNotifications;
  listAutomations: { automations: AutomationSummary[] };
  createAutomation: AutomationView; readAutomation: AutomationView; updateAutomation: AutomationView; moveAutomation: Done;
  publishAutomation: AutomationView; switchAutomation: AutomationView; removeAutomation: Done; testAutomation: RunStarted; previewSchedule: { times: string[] };
  listRuns: RunList; readRun: RunView; runAgain: RunStarted; stopRun: Done; mailToMe: Done; clickButton: RunStarted; readClick: ClickState;
  listSecrets: { secrets: SecretSummary[] }; createSecret: Made<'secret'>; replaceSecret: Done; removeSecret: Done;
  shareSecret: Done; allowSecret: Done; stopSecret: Done; listAllowedAddresses: AllowedAddresses; setAllowedAddresses: AllowedAddresses;

  readSharing: SharingAnswer; planSharing: PlanAnswer; previewSharing: Done; shareInterface: Shared;
  listInterfaces: { interfaces: InterfaceSummary[] }; createInterface: Made<'interface'>; updateInterface: Done; removeInterface: Done;
  readPage: PageView; readPageDraft: PageDraft; createPage: PageDraft; updatePage: PageDraft; duplicatePage: PageDraft; removePage: Done; planPublishing: PublishPlan; publishPage: PageDraft; unpublishPage: PageDraft;
  readItem: ItemAnswer; searchPageChoices: PageChoices; clickPageButton: PageClicked; readPageClick: ClickState;
  readPageCode: ExtensionCode;
  listExtensions: ExtensionList; createExtension: ExtensionDraft; addExtensionFile: ExtensionDraft; readExtension: ExtensionDraft; updateExtension: ExtensionDraft; draftFromVersion: ExtensionDraft; previewExtension: ExtensionPreview;
  publishExtension: ExtensionDraft; listExtensionVersions: { versions: ExtensionVersionSummary[] }; readExtensionVersion: ExtensionVersionFiles; saveExtensionFile: FileDownload; removeExtension: Done; restoreExtension: Done;
  listUsableExtensions: { extensions: UsableExtension[] }; readUsableExtension: UsableVersions;
  createExtensionPlace: ExtensionPlaceView; readExtensionPlace: ExtensionPlaceView; readPlaceCode: ExtensionCode; updateExtensionPlace: ExtensionPlaceView; removeExtensionPlace: Done;
  readForm: FormView; submitForm: FormSent; uploadForForm: FormFile; searchFormChoices: FormChoices;
  listBaseFormLinks: { links: FormLinkView[] }; listFormLinks: { links: FormLinkView[] }; createFormLink: NewFormLink; updateFormLink: Done; removeFormLink: Done;
  lookForm: OpenForm; sendForm: FormSent; formChoices: FormChoices; uploadToForm: FormFile; formPicture: FileDownload;
  listViewLinks: ViewLinksAnswer; previewViewLink: ViewLinkPreview; createViewLink: NewViewLink; updateViewLink: Done; removeViewLink: Done;
  listTableLinks: TableLinksAnswer; previewTableLink: TableLinkPreview; createTableLink: NewTableLink;
  openView: OpenedView; viewPage: SharedPage; viewRecords: SharedRecords; viewRecord: SharedRecord; viewItem: SharedItem; viewCode: SharedCode;
  viewChange: SharedChange; viewCreate: SharedChange; viewDelete: Done; viewChoices: SharedChoices; viewPicture: FileDownload; viewFile: FileDownload;

  readOverview: OverviewAnswer;
  readNews: NewsAnswer; readUpdates: UpdatesAnswer; lookForUpdates: UpdatesAnswer; installUpdate: UpdatesAnswer;
  readStatus: StatusAnswer; readNetwork: NetworkAnswer; setNetwork: NetworkAnswer;
  readAiSettings: AiSettingsAnswer; updateAiSettings: AiSettingsAnswer; listAiConnections: { connections: AiConnection[] }; readBaseInstructions: { text: string; revision: string }; setBaseInstructions: Done;
  listSnapshots: { snapshots: SnapshotSummary[] }; takeSnapshot: MoveState; restoreSnapshot: MoveState; duplicateBase: MoveState; removeSnapshot: Done; readArrivalReport: ArrivalReport;
  listMoves: { moves: MoveState[] }; readMove: MoveState; stopMove: MoveState;
  beginImport: ImportView; readImport: ImportView; addImportFile: CsvFile | ParcelFileView; changeImportFile: CsvFile | ParcelFileView; removeImportFile: Done; startImport: MoveState; cancelImport: Done;
  packBase: MoveState; readPackedBase: FileDownload;
  listSyncs: { syncs: SyncView[] }; readSyncOffer: SyncOffer; createSync: CreatedSync; changeSync: SyncView; pauseSync: SyncView; resumeSync: SyncView; takeOverSync: SyncView; compareSync: SyncView;
  linkSyncNames: LinkedSyncNames; unlinkSyncNames: Done; endSync: Done; readSyncLog: SyncLogPage;
  listAirtableBases: AirtableBases; lookAtAirtable: AirtableLook; importAirtable: MoveState;
  lookAtBaserow: BaserowLook; startBaserow: MoveState; listImportAddresses: AllowedAddresses; setImportAddresses: AllowedAddresses;

  readMailServer: MailServerAnswer; setMailServer: MailServerAnswer; removeMailServer: Done; sendTestMail: TestMailAnswer; listMailLog: MailLogPage;
  readBackups: BackupsAnswer; updateBackups: BackupsAnswer; listFolders: FolderList; makeFolder: FolderList; takeBackup: BackupsAnswer; endRestorePause: BackupsAnswer;
}
/** Doesn't compile if a route has no answer above. */
export type AnswerOf<N extends RouteName> = Answers[N];
