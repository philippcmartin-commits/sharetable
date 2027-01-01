import { AppError, phrase } from '@toastable/shared';
import type { AccessService, Id, PageDraft, PageRouteName } from '@toastable/shared';
import type { AutomationService } from '../automation/service.ts';
import { pageClickState } from '../data/automations/clicks.ts';
import { pageCode } from '../data/extensions/places.ts';
import { act } from '../data/pages/acting.ts';
import type { PageRequest } from '../data/pages/building.ts';
import { buttonOn, needPublished } from '../data/pages/buttons.ts';
import { pageChoices } from '../data/pages/choices.ts';
import { listInterfaces, readPage, readPageDraft } from '../data/pages/describe.ts';
import { readItem, tableOfItem } from '../data/pages/item.ts';
import * as pages from '../data/pages/pages.ts';
import * as publishing from '../data/pages/publish.ts';
import type { Reads } from '../data/query/read.ts';
import type { HandlerInput, Handlers } from '../http/server.ts';
import { gateFor, pathId } from './content.ts';
import type { ContentContext } from './content.ts';

interface PagesContext extends ContentContext {
  reads: Pick<Reads, 'budget'>;
  access: Pick<AccessService, 'can' | 'canGrant'>; automations: Pick<AutomationService, 'click'>;
  /** Tells open screens that the interfaces of this base or the pages in them are different. */ interfacesChanged(baseId: Id<'base'>): void;
}
type Asked = Pick<HandlerInput, 'actor' | 'door' | 'params'>;

export function pageHandlers(context: PagesContext): Pick<Handlers, PageRouteName> {
  const { store } = context;
  const asking = (input: Asked): PageRequest => ({
    store, baseId: pathId(input, 'baseId'), gate: gateFor(context, input),
    gateAt: (door) => gateFor(context, { actor: input.actor, door }),
    may: (permission, scope) => context.access.can(input.actor, permission, scope).allowed, mayGive: (scope) => context.access.canGrant(input.actor, scope),
  });
  const place = (input: Asked) => ({ interfaceId: pathId(input, 'interfaceId'), pageId: pathId(input, 'pageId') });
  const changed = (input: Asked): void => { context.interfacesChanged(pathId(input, 'baseId')); };
  /** What builders get after each change, so that they go on with the right revision. */
  const drafted = (input: Asked, pageId: Id<'page'>): PageDraft => {
    changed(input);
    return readPageDraft(asking(input), { interfaceId: pathId(input, 'interfaceId'), pageId });
  };
  return {
    listInterfaces: (input) => ({ interfaces: listInterfaces(asking(input)) }),
    createInterface(input) {
      const id = pages.createInterface(asking(input), input.body, (made) => { input.note({}, made); });
      changed(input);
      return { id };
    },
    updateInterface(input) { pages.updateInterface(asking(input), pathId(input, 'interfaceId'), input.body); changed(input); },
    removeInterface(input) { pages.removeInterface(asking(input), pathId(input, 'interfaceId')); changed(input); },

    readPage: (input) => readPage(asking(input), place(input)),
    readPageDraft: (input) => readPageDraft(asking(input), place(input)),
    readPageCode: (input) => pageCode(asking(input), { ...place(input), draft: input.query.draft === '1' }),
    createPage: (input) => drafted(input, pages.createPage(asking(input), pathId(input, 'interfaceId'), input.body)),
    updatePage(input) {
      const { interfaceId, pageId } = place(input);
      pages.updatePage(asking(input), interfaceId, pageId, input.body);
      return drafted(input, pageId);
    },
    duplicatePage(input) { const { interfaceId, pageId } = place(input); return drafted(input, pages.duplicatePage(asking(input), interfaceId, pageId)); },
    removePage(input) { const { interfaceId, pageId } = place(input); pages.removePage(asking(input), interfaceId, pageId); changed(input); },
    planPublishing: (input) => publishing.planPublishing(asking(input), place(input), input.body),
    publishPage(input) {
      const { interfaceId, pageId } = place(input);
      input.note({ interfaceId, open: input.body.open });
      publishing.publishPage(asking(input), { interfaceId, pageId }, input.body);
      return drafted(input, pageId);
    },
    unpublishPage(input) {
      const { interfaceId, pageId } = place(input);
      input.note({ interfaceId });
      publishing.unpublishPage(asking(input), interfaceId, pageId);
      return drafted(input, pageId);
    },

    async readItem(input) {
      const asked = { ...place(input), item: Number(input.params['item']), draft: input.query.draft === '1' };
      const tableId = tableOfItem(asking(input), asked);
      await store.memory.ready(tableId);
      // Only now, because loading a table takes a moment in which rights and the page can change.
      return readItem(asking(input), { ...asked, filter: input.body.filter });
    },
    async searchPageChoices(input) {
      const { item, fieldId, search } = input.body;
      return pageChoices({ ...asking(input), budget: context.reads.budget }, { ...place(input), draft: input.query.draft === '1', item, fieldId, search });
    },
    async clickPageButton(input) {
      const { pageId } = place(input);
      const look = () => { const request = asking(input); return { request, ...buttonOn(request, { ...place(input), buttonId: input.params['buttonId'] ?? '' }) }; };
      const first = look();
      await store.memory.ready(first.tableId);
      // Again, because in that moment rights and the page can change. A page that is about another table by now is another page.
      const { request, tableId, button } = look();
      if (tableId !== first.tableId) throw new AppError('conflict', phrase('The page was changed at this moment. Try again'));
      const gate = request.gateAt({ via: 'page', pageId, draft: false });
      const recordId = pathId(input, 'recordId');
      if (button.automationId) return { runId: await context.automations.click(gate, { baseId: request.baseId, tableId, recordId }, { pageId, buttonId: button.id, automationId: button.automationId }) };
      act(store, gate, { tableId, recordId }, button);
      return { runId: null };
    },
    readPageClick(input) {
      const { baseId, gate } = asking(input);
      needPublished(context, place(input));
      return pageClickState(store.db, gate.userId, baseId, pathId(input, 'pageId'), pathId(input, 'runId'));
    },
  };
}
