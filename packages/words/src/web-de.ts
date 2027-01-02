// Written by `node tools/build/words.ts`.
import type { Words } from '@toastable/shared';
import sharedApi from '../de/shared/api.json' with { type: 'json' };
import sharedAutomation from '../de/shared/automation.json' with { type: 'json' };
import sharedCsv from '../de/shared/csv.json' with { type: 'json' };
import sharedExtensions from '../de/shared/extensions.json' with { type: 'json' };
import sharedModel from '../de/shared/model.json' with { type: 'json' };
import webAccess from '../de/web/access.json' with { type: 'json' };
import webAccount from '../de/web/account.json' with { type: 'json' };
import webAdmin from '../de/web/admin.json' with { type: 'json' };
import webApi from '../de/web/api.json' with { type: 'json' };
import webApiPage from '../de/web/apiPage.json' with { type: 'json' };
import webAutomations from '../de/web/automations.json' with { type: 'json' };
import webBoards from '../de/web/boards.json' with { type: 'json' };
import webClicks from '../de/web/clicks.json' with { type: 'json' };
import webComments from '../de/web/comments.json' with { type: 'json' };
import webDependencies from '../de/web/dependencies.json' with { type: 'json' };
import webDrafts from '../de/web/drafts.json' with { type: 'json' };
import webExtensions from '../de/web/extensions.json' with { type: 'json' };
import webFields from '../de/web/fields.json' with { type: 'json' };
import webFiles from '../de/web/files.json' with { type: 'json' };
import webFilter from '../de/web/filter.json' with { type: 'json' };
import webFirstSteps from '../de/web/firstSteps.json' with { type: 'json' };
import webForms from '../de/web/forms.json' with { type: 'json' };
import webGrid from '../de/web/grid.json' with { type: 'json' };
import webHelp from '../de/web/help.json' with { type: 'json' };
import webImporting from '../de/web/importing.json' with { type: 'json' };
import webInbox from '../de/web/inbox.json' with { type: 'json' };
import webInterfaces from '../de/web/interfaces.json' with { type: 'json' };
import webJoin from '../de/web/join.json' with { type: 'json' };
import webJump from '../de/web/jump.json' with { type: 'json' };
import webLook from '../de/web/look.json' with { type: 'json' };
import webLooks from '../de/web/looks.json' with { type: 'json' };
import webMain from '../de/web/main.json' with { type: 'json' };
import webMoving from '../de/web/moving.json' with { type: 'json' };
import webMovingIn from '../de/web/movingIn.json' with { type: 'json' };
import webOverview from '../de/web/overview.json' with { type: 'json' };
import webParts from '../de/web/parts.json' with { type: 'json' };
import webRecord from '../de/web/record.json' with { type: 'json' };
import webReports from '../de/web/reports.json' with { type: 'json' };
import webShell from '../de/web/shell.json' with { type: 'json' };
import webSso from '../de/web/sso.json' with { type: 'json' };
import webState from '../de/web/state.json' with { type: 'json' };
import webStructure from '../de/web/structure.json' with { type: 'json' };
import webSyncs from '../de/web/syncs.json' with { type: 'json' };
import webTable from '../de/web/table.json' with { type: 'json' };
import webTrash from '../de/web/trash.json' with { type: 'json' };
import webView from '../de/web/view.json' with { type: 'json' };
import webWhatsNew from '../de/web/whatsNew.json' with { type: 'json' };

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
