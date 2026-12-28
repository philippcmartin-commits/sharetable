import { t } from '@sharetable/shared';
import type { MoveSource } from '../state/place.ts';

/** `text`: what comes along, in a sentence. */
export const SOURCES: Record<MoveSource, { title: string; text: string }> = {
  // no text: names stay as they are.
  airtable: { title: 'Airtable', text: t('Tables, records, files, links, views, comments and most formulas and automations. You need a token, and this app says how to make one.') },
  // no text: names stay as they are.
  baserow: { title: 'Baserow', text: t('Tables, rows, files, links and most formulas of one database. Views and people come along if you sign in there.') },
  csv: { title: t('CSV files'), text: t('Each file becomes a table. Every spreadsheet can save its sheets as CSV files.') },
  zip: { title: t('ZIP file of ShareTable'), text: t('A whole base from this or another ShareTable: tables, records, files, views, automations and interfaces.') },
};
