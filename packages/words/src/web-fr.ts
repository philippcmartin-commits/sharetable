// Written by `node tools/build/words.ts`.
import type { Words } from '@toastable/shared';
import sharedApi from '../fr/shared/api.json' with { type: 'json' };
import sharedAutomation from '../fr/shared/automation.json' with { type: 'json' };
import sharedCsv from '../fr/shared/csv.json' with { type: 'json' };
import sharedExtensions from '../fr/shared/extensions.json' with { type: 'json' };
import sharedModel from '../fr/shared/model.json' with { type: 'json' };
import webAccess from '../fr/web/access.json' with { type: 'json' };
import webAccount from '../fr/web/account.json' with { type: 'json' };
import webAdmin from '../fr/web/admin.json' with { type: 'json' };
import webApi from '../fr/web/api.json' with { type: 'json' };
import webApiPage from '../fr/web/apiPage.json' with { type: 'json' };
import webAutomations from '../fr/web/automations.json' with { type: 'json' };
import webBoards from '../fr/web/boards.json' with { type: 'json' };
import webClicks from '../fr/web/clicks.json' with { type: 'json' };
import webComments from '../fr/web/comments.json' with { type: 'json' };
import webDependencies from '../fr/web/dependencies.json' with { type: 'json' };
import webDrafts from '../fr/web/drafts.json' with { type: 'json' };
import webExtensions from '../fr/web/extensions.json' with { type: 'json' };
import webFields from '../fr/web/fields.json' with { type: 'json' };
import webFiles from '../fr/web/files.json' with { type: 'json' };
import webFilter from '../fr/web/filter.json' with { type: 'json' };
import webFirstSteps from '../fr/web/firstSteps.json' with { type: 'json' };
import webForms from '../fr/web/forms.json' with { type: 'json' };
import webGrid from '../fr/web/grid.json' with { type: 'json' };
import webHelp from '../fr/web/help.json' with { type: 'json' };
import webImporting from '../fr/web/importing.json' with { type: 'json' };
import webInbox from '../fr/web/inbox.json' with { type: 'json' };
import webInterfaces from '../fr/web/interfaces.json' with { type: 'json' };
import webJoin from '../fr/web/join.json' with { type: 'json' };
import webJump from '../fr/web/jump.json' with { type: 'json' };
import webLook from '../fr/web/look.json' with { type: 'json' };
import webLooks from '../fr/web/looks.json' with { type: 'json' };
import webMain from '../fr/web/main.json' with { type: 'json' };
import webMoving from '../fr/web/moving.json' with { type: 'json' };
import webMovingIn from '../fr/web/movingIn.json' with { type: 'json' };
import webOverview from '../fr/web/overview.json' with { type: 'json' };
import webParts from '../fr/web/parts.json' with { type: 'json' };
import webRecord from '../fr/web/record.json' with { type: 'json' };
import webReports from '../fr/web/reports.json' with { type: 'json' };
import webShell from '../fr/web/shell.json' with { type: 'json' };
import webSso from '../fr/web/sso.json' with { type: 'json' };
import webState from '../fr/web/state.json' with { type: 'json' };
import webStructure from '../fr/web/structure.json' with { type: 'json' };
import webSyncs from '../fr/web/syncs.json' with { type: 'json' };
import webTable from '../fr/web/table.json' with { type: 'json' };
import webTrash from '../fr/web/trash.json' with { type: 'json' };
import webView from '../fr/web/view.json' with { type: 'json' };
import webWhatsNew from '../fr/web/whatsNew.json' with { type: 'json' };

const words: Words = {
  ...sharedApi,
  ...sharedAutomation,
  ...sharedCsv,
  ...sharedExtensions,
  ...sharedModel,
  ...webAccess,
  ...webAccount,
  ...webAdmin,
  ...webApi,
  ...webApiPage,
  ...webAutomations,
  ...webBoards,
  ...webClicks,
  ...webComments,
  ...webDependencies,
  ...webDrafts,
  ...webExtensions,
  ...webFields,
  ...webFiles,
  ...webFilter,
  ...webFirstSteps,
  ...webForms,
  ...webGrid,
  ...webHelp,
  ...webImporting,
  ...webInbox,
  ...webInterfaces,
  ...webJoin,
  ...webJump,
  ...webLook,
  ...webLooks,
  ...webMain,
  ...webMoving,
  ...webMovingIn,
  ...webOverview,
  ...webParts,
  ...webRecord,
  ...webReports,
  ...webShell,
  ...webSso,
  ...webState,
  ...webStructure,
  ...webSyncs,
  ...webTable,
  ...webTrash,
  ...webView,
  ...webWhatsNew,
};
export default words;
