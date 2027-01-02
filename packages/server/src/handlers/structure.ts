import { AppError, isId, LOOK_PICTURE_LIMITS } from '@toastable/shared';
import type { AccessService, CreatedTable, Id, StructureRouteName } from '@toastable/shared';
import { readDependencies } from '../data/dependencies/read.ts';
import type { FileContext } from '../data/attachments/upload.ts';
import { readPicture } from '../data/looks/read.ts';
import { uploadPicture } from '../data/looks/upload.ts';
import { onceAlongside } from '../data/records/idempotency.ts';
import * as structure from '../data/structure/index.ts';
import type { Builder, StructureContext } from '../data/structure/index.ts';
import { FileAnswer } from '../http/answers.ts';
import type { HandlerInput, Handlers } from '../http/server.ts';
import { sentFile } from './attachments.ts';
import { gateFor, pathId } from './content.ts';
import type { ContentContext } from './content.ts';

export interface StructureParts extends ContentContext, StructureContext {
  access: Pick<AccessService, 'can' | 'canInTrash'>;
  /** For pictures of a look. */ uploads: Omit<FileContext, 'store'>;
  /** Tells open screens that the list of automations is another one. */ automationsChanged?(baseId: Id<'base'>): void;
}

/** `readOpenApi` and the two that duplicate have their own files next door. */
export function structureHandlers(context: StructureParts): Pick<Handlers, Exclude<StructureRouteName, 'readOpenApi' | 'duplicateTable' | 'duplicateField'>> {
  const { access } = context;
  const builder = (input: Pick<HandlerInput, 'actor' | 'door' | 'note'>): Builder => ({
    gate: gateFor(context, input),
    may: (permission, scope) => access.can(input.actor, permission, scope).allowed,
    mayInTrash: (permission, scope) => access.canInTrash(input.actor, permission, scope),
    // The audit log names the new thing, not the place it was made in.
    made: (id) => { input.note({}, id); },
  });
  type Input = { params: Record<string, string> };
  const table = (input: Input) => ({ baseId: pathId(input, 'baseId'), tableId: pathId(input, 'tableId') });
  const field = (input: Input) => ({ ...table(input), fieldId: pathId(input, 'fieldId') });
  return {
    listWorkspaces: (input) => ({ workspaces: structure.listWorkspaces(context, builder(input)) }),
    listDestinations: (input) => structure.listDestinations(context, builder(input)),
    createWorkspace: (input) => structure.createWorkspace(context, builder(input), input.body.name),
    updateWorkspace(input) { structure.updateWorkspace(context, builder(input), pathId(input, 'workspaceId'), input.body.name); },
    removeWorkspace(input) { structure.removeWorkspace(context, builder(input), pathId(input, 'workspaceId')); },
    listTrashedPlaces: (input) => ({ places: structure.listTrashedPlaces(context, builder(input)) }),
    restorePlace(input) { input.note({}, input.body.id); structure.restorePlace(context, builder(input), input.body.id); },
    createBase: (input) => structure.createBase(context, builder(input), pathId(input, 'workspaceId'), input.body),
    readBase: (input) => structure.readBase(context, builder(input), pathId(input, 'baseId')),
    updateBase(input) { structure.updateBase(context, builder(input), pathId(input, 'baseId'), input.body); },
    uploadPicture: (input) => uploadPicture({ ...context, ...context.uploads }, () => builder(input), { baseId: pathId(input, 'baseId'), place: input.query.place }, () => sentFile(input, LOOK_PICTURE_LIMITS.bytes)),
    readPicture: async (input) => new FileAnswer(await readPicture({ db: context.db, files: context.uploads.files }, builder(input), pathId(input, 'baseId'), pathId(input, 'pictureId'))),
    removeBase(input) { structure.removeBase(context, builder(input), pathId(input, 'baseId')); },

    createTable(input) {
      const [baseId, asks] = [pathId(input, 'baseId'), builder(input)];
      const make = (): CreatedTable => structure.createTable(context, asks, baseId, input.body);
      // Without the right it is refused in there, also a repeat.
      if (!asks.may('schema.manage', { level: 'base', id: baseId })) return make();
      return onceAlongside(context.store, asks.gate, { key: input.idempotencyKey, request: ['createTable', baseId, input.body] }, make, (db) => structure.madeTable(db, baseId, input.body.name));
    },
    updateTable(input) { const { baseId, tableId } = table(input); return structure.updateTable(context, builder(input), baseId, tableId, input.body); },
    removeTable(input) { const { baseId, tableId } = table(input); structure.removeTable(context, builder(input), baseId, tableId); },
    createField: (input) => structure.createField(context, builder(input), table(input), input.body),
    updateField: (input) => structure.updateField(context, builder(input), field(input), input.body),
    removeField(input) { structure.removeField(context, builder(input), field(input)); },

    checkFormula: (input) => structure.checkFormula(context, builder(input), table(input), input.body),
    createView: (input) => structure.createView(context, builder(input), table(input), input.body),
    updateView(input) { structure.updateView(context, builder(input), table(input), pathId(input, 'viewId'), input.body); },
    removeView(input) { structure.removeView(context, builder(input), table(input), pathId(input, 'viewId')); },

    readUses: (input) => structure.readUses(context, builder(input), pathId(input, 'baseId'), input.query.id),
    readDependencies: (input) => readDependencies(context, builder(input), pathId(input, 'baseId'), pathId(input, 'fieldId')),
    listTrash: (input) => ({ items: structure.listTrash(context, builder(input), pathId(input, 'baseId')) }),
    movePlace(input) { structure.movePlace(context, builder(input), pathId(input, 'baseId'), input.body.id, input.body.before); },
    restore(input) {
      const { body } = input;
      // A table, a page or an automation that comes back opens things again. A token can't delete them either.
      if (input.actor.kind === 'token' && !('ids' in body)) throw new AppError('notAllowed', 'With an API token only records can be restored, as "ids"');
      if ('id' in body) input.note({ open: body.open }, body.id); else input.note({ recordIds: body.ids });
      const answer = structure.restore(context, builder(input), pathId(input, 'baseId'), 'id' in body ? body.id : body.ids, 'id' in body ? body.open : []);
      if ('id' in body && isId('automation', body.id)) context.automationsChanged?.(pathId(input, 'baseId'));
      return answer;
    },
  };
}
