import type { PageConfig, PageDraft } from '@sharetable/shared';
import { sameContent } from '../../../drafts/sameContent.ts';

/** What decides which records are asked for and in which shape they come. Texts, widths and heights aren't among it. */
function asked(config: PageConfig): unknown {
  switch (config.type) {
    case 'list': return { type: config.type, source: config.source, layout: config.layout, color: config.color, buttons: config.buttons.map(({ id }) => id) };
    case 'record': return { type: config.type, source: config.source };
    case 'dashboard': return config.items.map((item) => (item.kind === 'text' ? 'text' : { ...item, title: '', width: 0, height: '' }));
    case 'form': return { type: config.type, tableId: config.tableId, fields: config.fields };
    case 'overview': return config.type;
    case 'extension': return config;
  }
}
/**
 * The page as it is drawn while it is built. Records come through the draft that the server has, so a change of what is asked for is drawn once it is saved;
 * otherwise a chart would for a moment have the numbers of another one. Everything else is drawn at once.
 */
export const shownPage = (view: PageDraft, draft: PageConfig): PageDraft => (draft !== view.config && sameContent(asked(draft), asked(view.config)) ? { ...view, config: draft } : view);
