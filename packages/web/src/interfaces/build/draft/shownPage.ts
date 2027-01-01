import { hasRecords } from '@toastable/shared';
import type { PageConfig, PageDraft, PageSource } from '@toastable/shared';
import { sameContent } from '../../../drafts/sameContent.ts';

/** The same records come, wherever their fields stand. */
const withoutRows = ({ rows: _rows, ...source }: PageSource): object => source;
/** What decides which records are asked for and in which shape they come. Texts, widths and heights aren't among it. */
function asked(config: PageConfig): unknown {
  switch (config.type) {
    case 'list': return { type: config.type, source: withoutRows(config.source), layout: config.layout, color: config.color, buttons: config.buttons.map(({ id, showIf }) => [id, showIf]) };
    case 'record': return { type: config.type, source: withoutRows(config.source) };
    case 'dashboard': return config.items.map((item) => (!hasRecords(item) ? item.kind : { ...item, source: withoutRows(item.source), title: '', width: 0, height: '' }));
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
