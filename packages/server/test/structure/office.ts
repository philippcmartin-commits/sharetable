import type { FieldDescription, Id, TableDescription } from '@sharetable/shared';
import * as structure from '../../src/data/structure/index.ts';
import { input, workshop } from './workshop.ts';

type FieldId = Id<'field'>;
/** Clients with a secret rate, projects linked to them, and people with different roles in the base. */
export function office() {
  const w = workshop();
  const clients = w.table('Clients', input('Name', 'text'), input('Rate', 'number', { precision: 0 }), input('Status', 'text'));
  const projects = w.table('Projects', input('Title', 'text'), input('Client', 'link', { tableId: clients.id }));
  const [name, rate, status] = clients.fieldIds as [FieldId, FieldId, FieldId];
  const [title, client] = projects.fieldIds as [FieldId, FieldId];
  const back = w.fieldNamed(clients.id, 'Projects').id;
  const person = (role: string, scope: Parameters<typeof w.grant>[1] = w.base): Id<'user'> => { const id = w.user(); w.grant(id, scope, role as 'owner'); return id; };
  const [creator, editor, viewer] = ['creator', 'editor', 'viewer'].map((role) => person(role)) as [Id<'user'>, Id<'user'>, Id<'user'>];
  const describeFor = (who: Id<'user'>) => structure.readBase(w.context, w.as(who), w.base.id);
  const tableFor = (who: Id<'user'>, id: Id<'table'>): TableDescription => { const found = describeFor(who).tables.find((one) => one.id === id); if (!found) throw new Error('Not visible'); return found; };
  const fieldFor = (who: Id<'user'>, table: Id<'table'>, id: FieldId): FieldDescription | undefined => tableFor(who, table).fields.find((one) => one.id === id);
  return { ...w, w, clients: clients.id, projects: projects.id, name, rate, status, title, client, back, creator, editor, viewer, person, describeFor, tableFor, fieldFor };
}
/** 'done', or the code of the error. */
export const code = (work: () => unknown): string => { try { work(); return 'done'; } catch (error) { return (error as { code?: string }).code ?? String(error); } };
