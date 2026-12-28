// Written by `node tools/build/words.ts`.
import type { Words } from '@sharetable/shared';
import sharedApi from '../fr/shared/api.json' with { type: 'json' };
import sharedAutomation from '../fr/shared/automation.json' with { type: 'json' };
import sharedCsv from '../fr/shared/csv.json' with { type: 'json' };
import sharedExtensions from '../fr/shared/extensions.json' with { type: 'json' };
import sharedModel from '../fr/shared/model.json' with { type: 'json' };
import webApi from '../fr/web/api.json' with { type: 'json' };
import webFields from '../fr/web/fields.json' with { type: 'json' };
import webFiles from '../fr/web/files.json' with { type: 'json' };
import webForms from '../fr/web/forms.json' with { type: 'json' };
import webLook from '../fr/web/look.json' with { type: 'json' };
import webMain from '../fr/web/main.json' with { type: 'json' };
import webParts from '../fr/web/parts.json' with { type: 'json' };
import webShell from '../fr/web/shell.json' with { type: 'json' };
import webState from '../fr/web/state.json' with { type: 'json' };
import webSyncs from '../fr/web/syncs.json' with { type: 'json' };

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
