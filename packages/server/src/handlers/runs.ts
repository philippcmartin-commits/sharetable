import { AppError } from '@toastable/shared';
import type { Id, RunSettings } from '@toastable/shared';
import type { AutomationService } from '../automation/service.ts';
import { clickState } from '../data/automations/clicks.ts';
import { listRuns, readRun, runIn } from '../data/automations/history.ts';
import type { HandlerInput, Handlers } from '../http/server.ts';
import { buildingFor } from './automations.ts';
import type { BuildingContext } from './automations.ts';
import { gateFor, pathId } from './content.ts';

import { sendToMe } from '../automation/toMe.ts';

type Name = 'mailToMe' | 'listRuns' | 'readRun' | 'runAgain' | 'stopRun' | 'clickButton' | 'readClick';

/** The history of runs, and buttons in records. */
export function runHandlers(context: BuildingContext & { automations: AutomationService; /** Emails wait. */ mailsWait(): void; limits(): RunSettings }): Pick<Handlers, Name> {
  const { store, automations, mailsWait } = context;
  const button = (input: Pick<HandlerInput, 'params'>) => ({ baseId: pathId(input, 'baseId'), tableId: pathId(input, 'tableId'), recordId: pathId(input, 'recordId') });
  /** With its automation for the audit log. */
  const named = (input: Pick<HandlerInput, 'params' | 'note'>): Id<'run'> => {
    const id = pathId(input, 'runId');
    input.note({ automationId: runIn(store.db, pathId(input, 'baseId'), id)['automation_id'] }, id);
    return id;
  };
  return {
    listRuns: (input) => listRuns(store, pathId(input, 'baseId'), input.query),
    readRun: (input) => readRun(store, pathId(input, 'baseId'), pathId(input, 'runId')),
    runAgain(input) { const id = named(input); return { runId: automations.runAgain(buildingFor(context, input), id) }; },
    stopRun(input) { automations.stopRun(pathId(input, 'baseId'), named(input)); },
    mailToMe(input) {
      const [baseId, runId] = [pathId(input, 'baseId'), named(input)];
      const { userId } = gateFor(context, input);
      if (userId === null) throw new AppError('notAllowed', 'Only people can do this');
      sendToMe({ store, limits: context.limits() }, { baseId, runId, userId, path: input.body.path });
      mailsWait();
    },
    async clickButton(input) {
      // The rights only after it, because loading a table takes a moment in which they can change.
      await store.memory.ready(button(input).tableId);
      return { runId: await automations.click(gateFor(context, input), button(input), input.body.fieldId) };
    },
    readClick(input) {
      const { userId } = gateFor(context, input);
      return clickState(store.db, userId, button(input), pathId(input, 'runId'));
    },
  };
}
