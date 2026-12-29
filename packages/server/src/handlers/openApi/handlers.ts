import { readBase } from '../../data/structure/index.ts';
import type { Builder } from '../../data/structure/index.ts';
import type { Handlers } from '../../http/server.ts';
import { gateFor, pathId } from '../content.ts';
import type { StructureParts } from '../structure.ts';
import { openApiDocument } from './build.ts';

/** The route `readOpenApi`: the OpenAPI file of one base, from the same `readBase` as the page in the browser. */
export function openApiHandlers(context: Omit<StructureParts, 'uploads'>): Pick<Handlers, 'readOpenApi'> {
  return {
    readOpenApi: (input) => {
      const builder: Builder = {
        gate: gateFor(context, input),
        may: (permission, scope) => context.access.can(input.actor, permission, scope).allowed,
        mayInTrash: (permission, scope) => context.access.canInTrash(input.actor, permission, scope),
        made: (id) => { input.note({}, id); },
      };
      return openApiDocument(readBase(context, builder, pathId(input, 'baseId')));
    },
  };
}
