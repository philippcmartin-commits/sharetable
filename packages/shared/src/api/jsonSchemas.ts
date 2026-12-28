import { z } from 'zod';
import { automationDefinitionSchema } from '../automation/definition.ts';
import { pageConfigSchema } from '../model/pages.ts';
import { viewConfigSchema } from '../model/views.ts';

const SHAPES = { view: viewConfigSchema, page: pageConfigSchema, automation: automationDefinitionSchema } as const;
export type ShapeName = keyof typeof SHAPES;

/** The shape of something large as JSON Schema 2020-12, for programs that have to build it. Rules that a schema can't say are left out; the server names them when it refuses. */
export function jsonSchemaOf(name: ShapeName): Record<string, unknown> {
  const { $schema: _, ...rest } = z.toJSONSchema(SHAPES[name], { io: 'input', reused: 'ref', cycles: 'ref', unrepresentable: 'any' });
  return rest;
}
