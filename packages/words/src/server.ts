// Written by `node tools/build/words.ts`.
import type { Words } from '@sharetable/shared';
import de_serverAccess from '../de/server/access.json' with { type: 'json' };
import de_serverAccounts from '../de/server/accounts.json' with { type: 'json' };
import de_serverAutomation from '../de/server/automation.json' with { type: 'json' };
import de_serverBackup from '../de/server/backup.json' with { type: 'json' };
import de_serverData from '../de/server/data.json' with { type: 'json' };
import de_serverFormula from '../de/server/formula.json' with { type: 'json' };
import de_serverHandlers from '../de/server/handlers.json' with { type: 'json' };
import de_serverHttp from '../de/server/http.json' with { type: 'json' };
import de_serverLanguage from '../de/server/language.json' with { type: 'json' };
import de_serverMail from '../de/server/mail.json' with { type: 'json' };
import de_serverMoving from '../de/server/moving.json' with { type: 'json' };
import de_serverNetwork from '../de/server/network.json' with { type: 'json' };
import de_serverSso from '../de/server/sso.json' with { type: 'json' };
import de_serverSyncs from '../de/server/syncs.json' with { type: 'json' };
import de_serverUpdates from '../de/server/updates.json' with { type: 'json' };
import de_sharedApi from '../de/shared/api.json' with { type: 'json' };
import de_sharedAutomation from '../de/shared/automation.json' with { type: 'json' };
import de_sharedCsv from '../de/shared/csv.json' with { type: 'json' };
import de_sharedExtensions from '../de/shared/extensions.json' with { type: 'json' };
import de_sharedModel from '../de/shared/model.json' with { type: 'json' };
import fr_serverAccess from '../fr/server/access.json' with { type: 'json' };
import fr_serverAccounts from '../fr/server/accounts.json' with { type: 'json' };
import fr_serverAutomation from '../fr/server/automation.json' with { type: 'json' };
import fr_serverBackup from '../fr/server/backup.json' with { type: 'json' };
import fr_serverData from '../fr/server/data.json' with { type: 'json' };
import fr_serverFormula from '../fr/server/formula.json' with { type: 'json' };
import fr_serverHandlers from '../fr/server/handlers.json' with { type: 'json' };
import fr_serverHttp from '../fr/server/http.json' with { type: 'json' };
import fr_serverLanguage from '../fr/server/language.json' with { type: 'json' };
import fr_serverMail from '../fr/server/mail.json' with { type: 'json' };
import fr_serverMoving from '../fr/server/moving.json' with { type: 'json' };
import fr_serverNetwork from '../fr/server/network.json' with { type: 'json' };
import fr_serverSso from '../fr/server/sso.json' with { type: 'json' };
import fr_serverSyncs from '../fr/server/syncs.json' with { type: 'json' };
import fr_serverUpdates from '../fr/server/updates.json' with { type: 'json' };
import fr_sharedApi from '../fr/shared/api.json' with { type: 'json' };
import fr_sharedAutomation from '../fr/shared/automation.json' with { type: 'json' };
import fr_sharedCsv from '../fr/shared/csv.json' with { type: 'json' };
import fr_sharedExtensions from '../fr/shared/extensions.json' with { type: 'json' };
import fr_sharedModel from '../fr/shared/model.json' with { type: 'json' };

const de: Words = {
  ...de_serverAccess,
  ...de_serverAccounts,
  ...de_serverAutomation,
  ...de_serverBackup,
  ...de_serverData,
  ...de_serverFormula,
  ...de_serverHandlers,
  ...de_serverHttp,
  ...de_serverLanguage,
  ...de_serverMail,
  ...de_serverMoving,
  ...de_serverNetwork,
  ...de_serverSso,
  ...de_serverSyncs,
  ...de_serverUpdates,
  ...de_sharedApi,
  ...de_sharedAutomation,
  ...de_sharedCsv,
  ...de_sharedExtensions,
  ...de_sharedModel,
};
const fr: Words = {
  ...fr_serverAccess,
  ...fr_serverAccounts,
  ...fr_serverAutomation,
  ...fr_serverBackup,
  ...fr_serverData,
  ...fr_serverFormula,
  ...fr_serverHandlers,
  ...fr_serverHttp,
  ...fr_serverLanguage,
  ...fr_serverMail,
  ...fr_serverMoving,
  ...fr_serverNetwork,
  ...fr_serverSso,
  ...fr_serverSyncs,
  ...fr_serverUpdates,
  ...fr_sharedApi,
  ...fr_sharedAutomation,
  ...fr_sharedCsv,
  ...fr_sharedExtensions,
  ...fr_sharedModel,
};
export const WORDS = { de, fr };
