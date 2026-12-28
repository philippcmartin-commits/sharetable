import type { BaseDescription, TableDescription } from '@sharetable/shared';
import { isBehindPage } from '../api/door.ts';

/** On a page without the right to write them, nobody hears that there are comments. */
export const showsComments = (base: BaseDescription, table: TableDescription): boolean => !isBehindPage(base.id) || table.permissions.includes('comment.create');
