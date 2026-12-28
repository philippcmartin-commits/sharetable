import type { PageDraft } from '@sharetable/shared';
import { withoutEmpty } from '../saying.ts';
import { tool } from '../tool.ts';
import type { Said, Tool } from '../tool.ts';
import { withOptionIds } from './optionNames.ts';
import { BASE, DESCRIPTION, NAME, PAGE, REVISION, at, sent, texts } from './shapes.ts';
import { filledPage } from './viewConfigs.ts';

const DRAFT = { type: 'object', description: 'Begins with "type": list, dashboard, record, form or overview. Only named fields are on the page. All parts: read_guide "pages"' } as const;

/** What is missing in it, so that nobody has to read it again. */
function savedPage(word: string, { id, revision, problems, publishRefusal, linkWarnings }: PageDraft): Said {
  return { note: `${word} It is a draft: readers see nothing of it until it is published.`, data: withoutEmpty({ id, revision, problems, publishRefusal, whenPublished: linkWarnings }) };
}

export const PAGE_TOOLS: readonly Tool[] = [
  tool('list_pages', {
    group: 'read', reads: true, needs: ['base_id'], long: true, takes: BASE,
    description: 'The interfaces of a base and their pages, with IDs. An interface shows chosen records to people who don\'t have the base itself.',
    async run(ask, args) { return { data: withoutEmpty((await ask('listInterfaces', { params: at(args) })).interfaces) }; },
  }),
  tool('read_page', {
    group: 'read', reads: true, needs: ['base_id', 'interface_id', 'page_id'], long: true, takes: PAGE,
    description: 'A page as it is being built: all settings, what is missing, whether it is published. Only for those who may build pages.',
    async run(ask, args) {
      const { id, name, revision, isPublished, hasChanges, publishRefusal, linkWarnings, problems, config } = await ask('readPageDraft', { params: at(args) });
      return { data: { id, name, revision, isPublished, hasChanges, publishRefusal, ...(linkWarnings.length > 0 ? { whenPublished: linkWarnings } : {}), problems, config } };
    },
  }),
  tool('create_interface', {
    group: 'structure', needs: ['base_id', 'name'], takes: { ...BASE, name: NAME, description: DESCRIPTION },
    description: 'Creates an empty interface. Nobody has access to it until a person gives it in the app.',
    async run(ask, args) { return { note: 'Created.', data: await ask('createInterface', { params: at(args), body: sent({ name: args['name'], description: args['description'] }) }) }; },
  }),
  tool('create_page', {
    group: 'structure', needs: ['base_id', 'interface_id', 'name', 'draft'], takes: { ...BASE, interface_id: PAGE.interface_id, name: NAME, draft: DRAFT },
    description: 'Creates a draft of a page. Example for draft: {"type":"list","source":{"tableId":"tbl…","fields":["fld…",{"fieldId":"fld…","editable":true}],"allowComments":true}}.',
    async run(ask, args) { return savedPage('Created.', await ask('createPage', { params: at(args), body: { name: args['name'], draft: await withOptionIds(ask, args, filledPage(args['draft'] as Record<string, unknown>)) } })); },
  }),
  tool('update_page', {
    group: 'structure', needs: ['base_id', 'interface_id', 'page_id', 'revision'], takes: { ...PAGE, name: NAME, draft: { type: 'object', description: 'Only the parts that change, each one whole' }, revision: REVISION },
    description: 'Changes the draft of a page. Call read_page before.',
    async run(ask, args) {
      const params = at(args);
      const before = await ask('readPageDraft', { params });
      const draft = args['draft'] === undefined ? undefined : await withOptionIds(ask, args, filledPage(args['draft'] as Record<string, unknown>, before.config));
      return savedPage('Saved.', await ask('updatePage', { params, body: sent({ name: args['name'], draft, ifRevision: args['revision'] }) }));
    },
  }),
  tool('publish_page', {
    group: 'publishing', needs: ['base_id', 'interface_id', 'page_id', 'revision'], takes: {
      ...PAGE, revision: REVISION,
      open_tables: texts('IDs of tables of which people from outside may see every record. Only after your user has said yes to each of them by name'),
    },
    description: 'Shows the draft to everybody who has the interface. Tell your user before what they will see and what they can change there. '
      + 'Refused if people who have only the interface would see all records of a table without a rule that limits them: the answer names the tables. Ask your user then; limits are set in the app.',
    async run(ask, args) {
      const { revision, problems } = await ask('publishPage', { params: at(args), body: { ifRevision: args['revision'], open: args['open_tables'] ?? [] } });
      return { note: 'Published.', data: withoutEmpty({ revision, problems }) };
    },
  }),
];
