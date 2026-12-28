import { AppError } from '@sharetable/shared';
import type { BaseDescription, FieldDescription, TableDescription } from '@sharetable/shared';
import { ANSWER_MOST, lengthOf, withoutEmpty } from '../saying.ts';
import { tool } from '../tool.ts';
import type { Said, Tool } from '../tool.ts';
import { BASE, at, texts } from './shapes.ts';

export const BASE_TOOLS: readonly Tool[] = [
  tool('list_bases', {
    group: 'read', reads: true, takes: {},
    description: 'Start here. All workspaces and bases that your user can open, with IDs and what may be done there.',
    async run(ask) {
      const { workspaces } = await ask('listWorkspaces');
      return { data: withoutEmpty(workspaces) };
    },
  }),
  tool('describe_base', {
    group: 'read', reads: true, needs: ['base_id'], long: true, takes: { ...BASE, table_ids: texts('Only these tables, with everything about them') },
    description: 'Call this before you work in a base: its tables, fields with types and options, views and forms, all with IDs, and the instructions for this base. Of a large base you get less about each table; '
      + 'then ask again with table_ids. Things that your user may not see are not in it.',
    async run(ask, args) {
      const [base, { text }] = [await ask('readBase', { params: at(args) }), await readInstructions()];
      const wanted = args['table_ids'] as string[] | undefined;
      const tables = wanted ? base.tables.filter((table) => wanted.includes(table.id)) : base.tables;
      const missing = wanted && tables.length < new Set(wanted).size ? 'Not all of these tables exist, or your user can\'t see them.' : '';
      const { data, note } = asFits({ ...base, tables }, wanted !== undefined);
      return { note: [missing, note].filter((one) => one !== '').join(' '), instructions: text, data };

      /** Somebody with a role on a single table can't read them. */
      async function readInstructions(): Promise<{ text: string }> {
        return ask('readBaseInstructions', { params: at(args) }).catch((error: unknown) => {
          if (error instanceof AppError && (error.code === 'notFound' || error.code === 'notAllowed')) return { text: '' };
          // Any other reason has to be seen: without its instructions an AI would go on as if there were none.
          throw error;
        });
      }
    },
  }),
  tool('list_people', {
    group: 'read', reads: true, needs: ['base_id'], long: true, takes: BASE,
    description: 'People and groups that can stand in user fields of this base, with IDs. Mention somebody in a comment with @[usr…].',
    async run(ask, args) { return { data: withoutEmpty(await ask('peopleInBase', { params: at(args) })) }; },
  }),
];

type Look = (table: TableDescription) => unknown;
const LOOKS: readonly { look: Look; note: string }[] = [
  { look: (table) => ({ ...headOf(table), fields: table.fields.map(fullField), views: viewsOf(table) }), note: '' },
  { look: (table) => ({ ...headOf(table), fields: table.fields.map(shortField), views: viewsOf(table) }), note: 'This base is large, so options and descriptions of fields are left out. Ask again with table_ids for the tables you need.' },
  {
    look: (table) => ({ id: table.id, name: table.name, fields: table.fields.length, views: table.views.length }),
    note: 'This base is very large, so these are only its tables, with how many fields and views they have. Ask again with table_ids for the tables you need.',
  },
];
/** The most that fits. Whoever asked for single tables gets everything, if need be in parts. */
function asFits(base: BaseDescription, isChoice: boolean): Said & { note: string } {
  /** Said once above, if it is the same. */
  const asBase = (table: TableDescription): TableDescription => (String(table.permissions) === String(base.permissions) ? { ...table, permissions: [] } : table);
  const [full = { look: headOf, note: '' }, ...shorter] = LOOKS;
  const from = ({ look, note }: { look: Look; note: string }): { data: unknown; note: string } => ({
    data: withoutEmpty({ id: base.id, name: base.name, timeZone: base.timeZone, permissions: base.permissions, tables: base.tables.map((table) => look(asBase(table))) }), note,
  });
  const first = from(full);
  if (isChoice || lengthOf(first.data) <= ANSWER_MOST) return first;
  return shorter.map(from).find(({ data }) => lengthOf(data) <= ANSWER_MOST) ?? from(shorter.at(-1) ?? full);
}
const headOf = ({ id, name, description, permissions, primaryFieldId }: TableDescription): object => ({ id, name, description, permissions, primaryFieldId });
const shortField = ({ id, name, type, access }: FieldDescription): object => ({ id, name, type, ...(access === 'readOnly' ? { readOnly: true } : {}) });
const fullField = (field: FieldDescription): object => ({
  ...shortField(field), description: field.description, options: field.options, ...(field.default ? { default: field.default } : {}), ...(field.incomplete ? { incomplete: true } : {}),
});
const viewsOf = ({ views }: TableDescription): unknown[] => views.map(({ id, name, config, personal, state }) => ({ id, name, type: config?.type, ...(personal ? { personal } : {}), ...(state === 'complete' ? {} : { state }) }));
