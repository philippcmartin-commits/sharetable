// Written by `node tools/build/words.ts`.
import type { Words } from '@sharetable/shared';
import sharedApi from '../de/shared/api.json' with { type: 'json' };
import sharedAutomation from '../de/shared/automation.json' with { type: 'json' };
import sharedCsv from '../de/shared/csv.json' with { type: 'json' };
import sharedExtensions from '../de/shared/extensions.json' with { type: 'json' };
import sharedModel from '../de/shared/model.json' with { type: 'json' };
import webApi from '../de/web/api.json' with { type: 'json' };
import webFields from '../de/web/fields.json' with { type: 'json' };
import webFiles from '../de/web/files.json' with { type: 'json' };
import webForms from '../de/web/forms.json' with { type: 'json' };
import webLook from '../de/web/look.json' with { type: 'json' };
import webMain from '../de/web/main.json' with { type: 'json' };
import webParts from '../de/web/parts.json' with { type: 'json' };
import webShell from '../de/web/shell.json' with { type: 'json' };
import webState from '../de/web/state.json' with { type: 'json' };
import webSyncs from '../de/web/syncs.json' with { type: 'json' };

const words: Words = {
  ...sharedApi,
  ...sharedAutomation,
  ...sharedCsv,
  ...sharedExtensions,
  ...sharedModel,
  ...webApi,
  ...webFields,
  ...webFiles,
  ...webForms,
  ...webLook,
  ...webMain,
  ...webParts,
  ...webShell,
  ...webState,
  ...webSyncs,
};
export default words;
