import type { AccessService, AutomationView, Id } from '@sharetable/shared';
import type { AutomationService } from '../automation/service.ts';
import { nextTimes } from '../automation/schedule/times.ts';
import { createAutomation, listAutomations, moveAutomation, readAutomation, updateAutomation } from '../data/automations/definitions.ts';
import type { Building } from '../data/automations/definitions.ts';
import { storedAutomation } from '../data/automations/stored.ts';
import type { HandlerInput, Handlers } from '../http/server.ts';
import { gateFor, pathId } from './content.ts';
import type { ContentContext } from './content.ts';

type Name = 'listAutomations' | 'createAutomation' | 'readAutomation' | 'updateAutomation' | 'moveAutomation' | 'publishAutomation' | 'switchAutomation' | 'removeAutomation' | 'testAutomation' | 'previewSchedule';
/** What everyone who builds automations needs. */
export interface BuildingContext extends ContentContext { access: Pick<AccessService, 'can'> }
interface AutomationsContext extends BuildingContext {
  automations: AutomationService;
  /** Tells open screens that the list or one of them is different. */ automationsChanged(baseId: Id<'base'>): void;
}
type Asked = Pick<HandlerInput, 'actor' | 'door' | 'params'>;
/** How many times a preview of a schedule shows. */
const PREVIEW = 5;

/** The route has checked that the person builds automations in this base. What they may use in one is checked with their gate. */
export function buildingFor(context: BuildingContext, input: Asked): Building {
  const baseId = pathId(input, 'baseId');
  // Of tokens only those have this right that were made for it: a script can use the secrets of the base and send them anywhere.
  const writesScripts = context.access.can(input.actor, 'script.edit', { level: 'base', id: baseId }).allowed;
  const sendsMail = context.access.can(input.actor, 'mail.send', { level: 'base', id: baseId }).allowed;
  return { store: context.store, gate: gateFor(context, input), baseId, writesScripts, sendsMail };
}

export function automationHandlers(context: AutomationsContext): Pick<Handlers, Name> {
  const { store, automations } = context;
  const building = (input: Asked) => buildingFor(context, input);
  /** Which one it is about, for the audit log. Without its name: whoever reads the log need not have access to the base. One that isn't there gets no further. */
  const named = (input: Asked & Pick<HandlerInput, 'note'>, details: Record<string, unknown> = {}): Id<'automation'> => {
    const id = pathId(input, 'automationId');
    storedAutomation(store.db, pathId(input, 'baseId'), id);
    input.note(details, id);
    return id;
  };
  const changed = (input: Asked, id: Id<'automation'>): AutomationView => {
    context.automationsChanged(pathId(input, 'baseId'));
    return readAutomation(building(input), id);
  };
  return {
    listAutomations: (input) => ({ automations: listAutomations(building(input)) }),
    readAutomation: (input) => readAutomation(building(input), pathId(input, 'automationId')),
    createAutomation: (input) => changed(input, createAutomation(building(input), input.body, (id) => { input.note({}, id); })),
    updateAutomation(input) {
      const id = pathId(input, 'automationId');
      updateAutomation(building(input), id, input.body);
      return changed(input, id);
    },
    moveAutomation(input) {
      moveAutomation(building(input), pathId(input, 'automationId'), input.body);
      context.automationsChanged(pathId(input, 'baseId'));
    },
    // The service tells the screens itself for these.
    async publishAutomation(input) {
      const id = named(input, { switchedOn: input.body.andSwitchOn });
      await automations.publish(building(input), id, input.body);
      return readAutomation(building(input), id);
    },
    async switchAutomation(input) {
      const id = named(input, { on: input.body.on });
      await automations.switchTo(building(input), id, input.body.on);
      return readAutomation(building(input), id);
    },
    removeAutomation(input) { automations.remove(building(input), named(input)); },
    async testAutomation(input) {
      const { stepId, recordId } = input.body;
      const id = named(input, { ...(stepId ? { stepId } : {}), ...(recordId ? { recordId } : {}) });
      return { runId: await automations.test(building(input), id, input.body) };
    },
    previewSchedule: (input) => ({ times: nextTimes(input.body.schedule, store.nowMs, PREVIEW).map((time) => new Date(time).toISOString()) }),
  };
}
