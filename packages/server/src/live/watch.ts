import type { Id, LiveDoor, LiveRequest } from '@sharetable/shared';
import { doorQuery } from '../data/gate.ts';
import type { Gate } from '../data/gate.ts';
import type { Linking } from '../data/memory/stage.ts';
import { Eyes } from '../data/query/eyes.ts';
import type { Described } from './describe.ts';
import type { Changes, Feed } from './feed.ts';
import { Part, doorFrom } from './part.ts';
import type { Delivery, Found, News } from './part.ts';

/** One door of a watch and what this person may see through it at this moment. */
export interface OpenPart { part: Part; gate: Gate }

/** What one connection has on its screen: one base, some of its tables, each through the base or a page, and the records it named. */
export class Watch {
  readonly baseId: Id<'base'>;
  readonly feed: Feed;
  /** Up to here the connection knows the commits. */ position: number;
  /** What this person was told about the base and its pages, in short. */ about: Described = { base: null, list: null, open: new Map() };
  /** Named, but not to be seen. */ readonly missing: News[] = [];
  readonly #parts = new Map<string, Part>();

  constructor(request: LiveRequest, feed: Feed, stage: Linking | null, gate: Gate) {
    this.baseId = request.baseId; this.feed = feed; this.position = feed.end;
    const eyes = new Map<Part, Eyes>();
    for (const { tableId, door, records } of request.tables) {
      const key = doorQuery(doorFrom(door));
      let part = this.#parts.get(key);
      if (!part) this.#parts.set(key, part = new Part(door));
      if (stage && !eyes.has(part)) eyes.set(part, new Eyes(stage, gate.through(part.door)));
      this.missing.push(...part.add(tableId, records, eyes.get(part) ?? null));
    }
  }
  /** `gate`: this person now. Each door gets a gate of its own, for one look only. */
  through(gate: Gate): OpenPart[] { return [...this.#parts.values()].map((part) => ({ part, gate: gate.through(part.door) })); }
  /** Tables that `before` didn't watch through the same door. */
  newSince(before: Watch | null): { tables: Id<'table'>[]; pages: { tableId: Id<'table'>; door: LiveDoor }[] } {
    const parts = before ? before.#parts : new Map<string, Part>();
    const fresh = [...this.#parts].flatMap(([key, part]) => {
      const known = new Set(parts.get(key)?.tableIds);
      return [...part.tableIds].filter((id) => !known.has(id)).map((tableId) => ({ tableId, door: part.name }));
    });
    return { tables: fresh.flatMap(({ tableId, door }) => (door ? [] : [tableId])), pages: fresh.flatMap(({ tableId, door }) => (door ? [{ tableId, door }] : [])) };
  }
}

/** Works out what changed, door by door. See `Part.compare`. */
export async function compareAll(parts: readonly OpenPart[], stage: Linking, changes: Changes, delivery: Delivery): Promise<Map<Part, Found[]>> {
  const found = new Map<Part, Found[]>();
  for (const { part, gate } of parts) found.set(part, await part.compare(stage, changes, gate, delivery));
  return found;
}
