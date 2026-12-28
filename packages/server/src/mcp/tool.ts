import { AppError } from '@sharetable/shared';
import type { AiGroup } from '@sharetable/shared';
import type { Ask } from './ask.ts';
import { isObject } from './messages.ts';
import { TOOL_ROUTES } from './toolRoutes.ts';
import type { RouteBehind, ToolName } from './toolRoutes.ts';

/** JSON Schema, only as much of it as the tools need. Written by hand and short, because every connected AI reads all of it before it does anything. */
export interface Shape {
  type?: 'string' | 'integer' | 'boolean' | 'object' | 'array'; description?: string; enum?: readonly string[];
  items?: Shape; properties?: Record<string, Shape>; required?: readonly string[]; maxLength?: number; maximum?: number; default?: string | number | boolean;
}
export type Arguments = Readonly<Record<string, unknown>>;
/** What a tool has to say. */
export interface Said {
  /** In the words of the server. Never has a name or a value from a base. */ note?: string;
  /** Written by those who manage the base, for an AI to follow. */ instructions?: string;
  data?: unknown;
}
interface Description<N extends ToolName> {
  group: AiGroup; /** Changes nothing. */ reads?: true; /** Can take something away. */ destroys?: true; description: string;
  takes: Record<string, Shape>; needs?: readonly string[];
  /** The answer can be long, so it comes in parts and the tool takes `part`. */ long?: true;
  run(ask: Ask<RouteBehind<N>>, args: Arguments): Promise<Said> | Said;
}
export interface Tool {
  name: ToolName; group: AiGroup; reads: boolean; destroys: boolean; description: string;
  input: { type: 'object'; properties: Record<string, Shape>; required: readonly string[]; additionalProperties: false };
  run(ask: Ask<never>, args: Arguments): Promise<Said> | Said;
}

const PART: Shape = { type: 'string', description: 'If an answer came in parts: the text that it names for the next one' };
export const tool = <N extends ToolName>(name: N, { group, reads, destroys, description, takes, needs = [], long, run }: Description<N>): Tool => ({
  name, group, reads: reads === true, destroys: destroys === true, description, run: run as Tool['run'],
  input: { type: 'object', properties: long ? { ...takes, part: PART } : takes, required: needs, additionalProperties: false },
});
export const routesOf = (name: ToolName): (typeof TOOL_ROUTES)[ToolName] => TOOL_ROUTES[name];

const KINDS: Record<NonNullable<Shape['type']>, { is(value: unknown): boolean; said: string }> = {
  string: { is: (value) => typeof value === 'string', said: 'a text' }, integer: { is: Number.isSafeInteger, said: 'a whole number' }, boolean: { is: (value) => typeof value === 'boolean', said: 'true or false' },
  object: { is: isObject, said: 'an object (not a text with JSON in it)' }, array: { is: Array.isArray, said: 'a list (not a text with JSON in it)' },
};
/** The names and kinds of the arguments. What is inside them is checked by the route, which knows more and says it better. */
export function checkArguments({ input: { properties, required } }: Pick<Tool, 'input'>, args: Arguments): void {
  const refuse = (message: string, name: string): never => { throw new AppError('invalidRequest', message, { path: [name.slice(0, 60)] }); };
  for (const name of Object.keys(args)) if (!Object.hasOwn(properties, name)) refuse(`There is no such argument. This tool takes ${Object.keys(properties).join(', ') || 'none'}`, name);
  for (const name of required) if (args[name] === undefined) refuse('This argument is missing', name);
  for (const [name, { type, enum: choices, maxLength = Infinity }] of Object.entries(properties)) {
    const value = args[name];
    if (value === undefined) continue;
    if (type && !KINDS[type].is(value)) refuse(`Expected ${KINDS[type].said}`, name);
    if (choices && !choices.includes(String(value))) refuse(`Expected one of ${choices.join(', ')}`, name);
    if (typeof value === 'string' && value.length > maxLength) refuse(`At most ${maxLength} characters`, name);
  }
}
