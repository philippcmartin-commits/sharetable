import type { ToRunner } from '../../../shared/src/index.ts';
import { isIdle, receive } from './calls.ts';
import { console } from './console.ts';
import { enterHost, host } from './host.ts';
import type { Begin, Host, Most } from './host.ts';
import { addMissing, missing, missingClasses } from './missing.ts';
import { Base } from './model/base.ts';
import { Field } from './model/field.ts';
import { QueryResult, Record } from './model/query.ts';
import { Table } from './model/table.ts';
import { View } from './model/view.ts';
import { describeThrown } from './problems.ts';
import { makeInput, makeOutput } from './step.ts';
import { clearTimeout, setInterval, setTimeout, tick } from './timers.ts';
import { AbortController, AbortSignal } from './web/abort.ts';
import { atob, btoa } from './web/base64.ts';
import { Body } from './web/body.ts';
import { structuredClone } from './web/clone.ts';
import { Request, Response, fetch } from './web/fetch.ts';
import { Headers } from './web/headers.ts';
import { crypto } from './web/random.ts';
import { URLSearchParams } from './web/searchParams.ts';
import { URL } from './web/url.ts';
import { TextDecoder, TextEncoder } from './web/utf8.ts';
import { freezeOwnWorld, guardClass, guarded, publicClass, publicObject } from './world/boundary.ts';
import { enterWorld, world } from './world/world.ts';
import type { World } from './world/world.ts';

/** What the process around the isolate can call. */
export interface Inside {
  /** `ScriptStart` without the code, as JSON. */ begin(start: string): void;
  /** The code of the step is over, or threw this. */ ended(threw: boolean, thrown?: unknown): void;
  /** A line of the server. */ receive(line: string): void;
  tick(): void;
  /** Nothing is under way that the script waits for. */ isIdle(): boolean;
}

/** Runs once, before the start is known, so that a waiting runner has done all the work. */
export function setUp(given: World, outside: Host, most: string): Inside {
  enterWorld(given);
  enterHost(outside, JSON.parse(most) as Most);
  addMissing(Base, 'base');
  addMissing(Table, 'table');
  addMissing(Field, 'field');
  addMissing(Response, 'response');
  for (const kind of [Base, Table, View, Field, QueryResult, Record, Body]) guardClass(kind);
  for (const kind of [URL, URLSearchParams, TextEncoder, TextDecoder, AbortController, AbortSignal, Headers, Request, Response]) world.define(kind.name, publicClass(kind));
  for (const [name, kind] of Object.entries(missingClasses())) world.define(name, publicClass(kind, name));
  const functions = { fetch, atob, btoa, structuredClone, setTimeout, clearTimeout, setInterval, clearInterval: clearTimeout, ...missing('') };
  for (const [name, run] of Object.entries(functions)) world.define(name, guarded(name, run as () => unknown));
  world.define('console', publicObject(console));
  world.define('crypto', publicObject(crypto));
  freezeOwnWorld();
  return { begin, ended: (threw, thrown) => { if (threw) failed(thrown); else host.ended(''); }, receive: (line) => { receive(JSON.parse(line) as Exclude<ToRunner, { type: 'start' }>); }, tick: safeTick, isIdle };
}

function begin(start: string): void {
  const data = JSON.parse(start) as Begin;
  world.define('base', new Base(data));
  world.define('input', publicObject(makeInput(data)));
  world.define('output', publicObject(makeOutput()));
}
const failed = (thrown: unknown): void => { host.ended(JSON.stringify(describeThrown(thrown))); };
/** Nobody waits for the function of a timer, so an error in it ends the script. */
function safeTick(): void {
  try { tick(); } catch (thrown) { failed(thrown); }
}
