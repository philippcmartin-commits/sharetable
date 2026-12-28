import { z } from 'zod';
import { idSchema } from '../model/ids.ts';
import { nameSchema } from '../model/names.ts';
import { ruleFilterSchema } from '../model/filters.ts';
import { BUILT_IN_ROLES, INSTALLATION_PERMISSIONS, SCOPED_PERMISSIONS, SEPARATE_PERMISSIONS } from './permissions.ts';

export const principalSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('user'), id: idSchema('user') }),
  z.strictObject({ type: z.literal('group'), id: idSchema('group') }),
]);
/** Rules can also name a role: everyone whose role is this one, on the table or, through a page, on its interface. */
export const roleRefSchema = z.union([z.enum(BUILT_IN_ROLES), idSchema('role')]);
export const rulePrincipalSchema = z.union([
  principalSchema,
  z.strictObject({ type: z.literal('role'), id: roleRefSchema }),
  /** The default for a field or table. Also covers roles and groups that are created later. */ z.strictObject({ type: z.literal('everyone') }),
]);

export const scopeSchema = z.discriminatedUnion('level', [
  z.strictObject({ level: z.literal('workspace'), id: idSchema('workspace') }),
  z.strictObject({ level: z.literal('base'), id: idSchema('base') }),
  z.strictObject({ level: z.literal('table'), id: idSchema('table') }),
  z.strictObject({ level: z.literal('interface'), id: idSchema('interface') }),
]);
export type Scope = z.infer<typeof scopeSchema>;

export const roleGrantSchema = z.strictObject({ principal: principalSchema, scope: scopeSchema, role: roleRefSchema });
export const separateGrantSchema = z.strictObject({ principal: principalSchema, scope: scopeSchema, permission: z.enum(SEPARATE_PERMISSIONS) });
export const installationGrantSchema = z.strictObject({ principal: principalSchema, permission: z.enum(INSTALLATION_PERMISSIONS) });
export const customRoleSchema = z.strictObject({
  name: nameSchema(80), rank: z.int().min(1).max(99), permissions: z.array(z.enum(SCOPED_PERMISSIONS)),
});

export const FIELD_ACCESS = ['hidden', 'readOnly', 'editable'] as const;
export type FieldAccess = (typeof FIELD_ACCESS)[number];
export const fieldRuleSchema = z.strictObject({ principal: rulePrincipalSchema, fieldId: idSchema('field'), access: z.enum(FIELD_ACCESS) });
export const ruleFilterSchemaOrNone = z.union([z.literal('none'), ruleFilterSchema]);
export const recordRuleSchema = z.strictObject({
  principal: rulePrincipalSchema, tableId: idSchema('table'),
  /** "none" for everyone plus filters for some groups is the safe way to start. */
  records: z.union([z.enum(['all', 'none']), ruleFilterSchema]),
});
