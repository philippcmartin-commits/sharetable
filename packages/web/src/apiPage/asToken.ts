import { READ_ONLY_TYPES, TOKEN_RIGHT_PERMISSIONS } from '@sharetable/shared';
import type { FieldDescription, TableDescription, TokenRight, TokenView } from '@sharetable/shared';

/** What a token does in a base with all its tables, if it only reads. */
const READS: ReadonlySet<string> = new Set(['record.read', 'export']);
const allowed = (rights: readonly TokenRight[]): ReadonlySet<string> => new Set(rights.flatMap((right) => TOKEN_RIGHT_PERMISSIONS[right]));

/**
 * The tables of a base as one of the own tokens finds them, for this page only: what the person sees here, cut by what the token holds. The
 * server cuts for real (`access/table.ts`), and asks nobody here.
 */
export function asToken(tables: readonly TableDescription[], baseId: string, token: TokenView): TableDescription[] {
  if (token.baseIds.some((id) => id === baseId)) return token.canWrite ? [...tables] : tables.map((table) => cut(table, READS, () => false));
  const chosen = new Map(token.tables.map(({ tableId, rights }) => [tableId, rights]));
  const isRead = (field: FieldDescription): boolean => field.type !== 'link' || chosen.get(field.options.tableId)?.includes('read') === true;
  return tables.flatMap((table) => {
    const rights = chosen.get(table.id);
    if (!rights) return [];
    const fillable = (field: FieldDescription): boolean => isRead(field) && (field.type !== 'attachment' || rights.includes('files'));
    if (rights.includes('read')) return [cut(table, allowed(rights), fillable)];
    return [cut({ ...table, fields: table.fields.filter((field) => field.access === 'editable' && !READ_ONLY_TYPES.has(field.type) && fillable(field)) }, allowed(rights), () => true)];
  });
}
function cut(table: TableDescription, permissions: ReadonlySet<string>, canWrite: (field: FieldDescription) => boolean): TableDescription {
  const left = table.permissions.filter((permission) => permissions.has(permission));
  const writes = left.includes('record.create') || left.includes('record.update');
  return { ...table, permissions: left, fields: table.fields.map((field) => (writes && canWrite(field) ? field : { ...field, access: 'readOnly' })) };
}
/** Own tokens that do something in this base. */
export const tokensIn = (tokens: readonly TokenView[], baseId: string): TokenView[] => tokens.filter(({ baseIds, tables }) => baseIds.some((id) => id === baseId) || tables.some((table) => table.baseId === baseId));
