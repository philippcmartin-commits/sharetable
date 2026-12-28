import { Readable } from 'node:stream';
import type { AccessService, ExtensionDraft, ExtensionPlaceView, ExtensionRouteName, Id, RouteName } from '@sharetable/shared';
import * as extensions from '../data/extensions/extensions.ts';
import type { Writing } from '../data/extensions/extensions.ts';
import { createPlace, placeCode, readPlace, removePlace, updatePlace } from '../data/extensions/places.ts';
import { basesUsing, storedExtension } from '../data/extensions/stored.ts';
import { listUsable, readUsable } from '../data/extensions/usable.ts';
import type { PageRequest } from '../data/pages/building.ts';
import { missing } from '../data/structure/request.ts';
import { FileAnswer } from '../http/answers.ts';
import type { HandlerInput, Handlers } from '../http/server.ts';
import { gateFor, pathId } from './content.ts';
import type { ContentContext } from './content.ts';

interface ExtensionsContext extends ContentContext { access: Pick<AccessService, 'can'> }
type Asked = Pick<HandlerInput, 'actor' | 'door' | 'params'>;
type Noted = Asked & Pick<HandlerInput, 'note'>;

export function extensionHandlers(context: ExtensionsContext): Pick<Handlers, ExtensionRouteName> {
  const { store, access } = context;
  const { db } = store;
  /** The guard has checked `extension.edit` in this workspace, and lets no token through. */
  const writing = (input: Asked): Writing => {
    if (input.actor.kind !== 'user') throw missing();
    return { db, now: () => new Date(store.nowMs).toISOString(), workspaceId: pathId(input, 'workspaceId'), userId: input.actor.userId };
  };
  const idIn = (input: Asked): Id<'extension'> => pathId(input, 'extensionId');
  /** Which one it is about, for the audit log. One that isn't there gets no further. */
  const named = (input: Noted, where: 'live' | 'trash' = 'live'): Id<'extension'> => {
    const id = idIn(input);
    storedExtension(db, pathId(input, 'workspaceId'), id, where);
    input.note({}, id);
    return id;
  };
  /** Open screens show another version, or that it is gone. Bases tell their places like their views. */
  const tell = (id: Id<'extension'>): void => { for (const baseId of new Set(basesUsing(db, id))) store.viewsChanged(baseId); };
  const drafted = (input: Asked, id = idIn(input)): ExtensionDraft => extensions.readExtension(writing(input), id);

  const base = (input: Asked): PageRequest => ({
    store, baseId: pathId(input, 'baseId'), gate: gateFor(context, input), gateAt: (door) => gateFor(context, { actor: input.actor, door }),
    may: (permission, scope) => access.can(input.actor, permission, scope).allowed,
  });
  const asking = (input: Asked) => { const { baseId, gate, may } = base(input); return { db, baseId, gate, may }; };
  const placeIn = (input: Asked): Id<'extensionPlace'> => pathId(input, 'extensionPlaceId');
  const placed = (input: Asked, id: Id<'extensionPlace'>): ExtensionPlaceView => { store.viewsChanged(pathId(input, 'baseId')); return readPlace(base(input), id); };
  const version = (input: HandlerInput<RouteName>): number => Number(input.params['version']);

  return {
    listExtensions: (input) => extensions.listExtensions(writing(input)),
    createExtension: (input) => drafted(input, extensions.createExtension(writing(input), input.body, (id) => { input.note({}, id); })),
    addExtensionFile(input) {
      const { name, description, files } = input.body;
      return drafted(input, extensions.createExtension(writing(input), { name, description, files }, (id) => { input.note({}, id); }));
    },
    readExtension: (input) => drafted(input),
    updateExtension(input) {
      const id = idIn(input);
      extensions.updateExtension(writing(input), id, input.body);
      // Its name stands above each place where it is used.
      if (input.body.name !== undefined) tell(id);
      return drafted(input);
    },
    previewExtension: (input) => extensions.previewExtension(writing(input), idIn(input)),
    async publishExtension(input) {
      const id = named(input);
      await extensions.publishExtension(writing(input), id, input.body, { stillMay: () => { input.checkAgain(); }, made: (number) => { input.note({ version: number }, id); } });
      tell(id);
      return drafted(input);
    },
    listExtensionVersions: (input) => ({ versions: extensions.listVersions(writing(input), idIn(input)) }),
    readExtensionVersion: (input) => extensions.readVersion(writing(input), idIn(input), version(input)),
    draftFromVersion(input) { extensions.draftFromVersion(writing(input), idIn(input), version(input), input.body); return drafted(input); },
    saveExtensionFile(input) {
      const file = extensions.extensionFile(writing(input), idIn(input));
      const bytes = Buffer.from(JSON.stringify(file, null, 2));
      return new FileAnswer({ stream: Readable.from([bytes]), filename: `${file.name}.extension.json`, mediaType: 'application/json', size: bytes.length });
    },
    removeExtension(input) { const id = named(input); extensions.removeExtension(writing(input), id); tell(id); },
    restoreExtension(input) { const id = named(input, 'trash'); extensions.restoreExtension(writing(input), id); tell(id); },

    listUsableExtensions: (input) => ({ extensions: listUsable(asking(input)) }),
    readUsableExtension: (input) => readUsable(asking(input), idIn(input)),
    createExtensionPlace(input) {
      const { extensionId, version: chosen } = input.body.use;
      return placed(input, createPlace(base(input), input.body, (id) => { input.note({ extensionId, version: chosen }, id); }));
    },
    readExtensionPlace: (input) => readPlace(base(input), placeIn(input)),
    readPlaceCode: (input) => placeCode(base(input), placeIn(input)),
    updateExtensionPlace(input) {
      const { use } = input.body;
      updatePlace(base(input), placeIn(input), input.body, (id) => { input.note(use ? { extensionId: use.extensionId, version: use.version } : {}, id); });
      return placed(input, placeIn(input));
    },
    removeExtensionPlace(input) {
      removePlace(base(input), placeIn(input), (id) => { input.note({}, id); });
      store.viewsChanged(pathId(input, 'baseId'));
    },
  };
}
