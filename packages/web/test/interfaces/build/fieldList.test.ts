import { describe, expect, it } from 'vitest';
import type { Id, PageSource } from '@sharetable/shared';
import { movedBefore, withShown } from '../../../src/interfaces/build/settings/fieldList.ts';
import { source, when } from './invented.ts';

const id = (name: string) => name as Id<'field'>;
const words = (fields: PageSource['fields']): string => fields.map(({ fieldId, shown, editable }) => (shown ? `${fieldId}${editable ? '!' : ''}` : `(${fieldId})`)).join(' ');
const { fields } = source([{ fieldId: 'title', editable: true }, { fieldId: 'notes', shown: false }, 'state', { fieldId: 'client', editable: true, linkChoices: when('name') }]);

describe('fields on a page', () => {
  it('what is hidden can\'t be changed any more, also not once it is shown again', () => {
    const hidden = withShown(fields, [id('title'), id('client')], false);
    expect(words(hidden)).toBe('(title) (notes) state (client)');
    expect(hidden[3]).toMatchObject({ editable: false, linkChoices: null });
    expect(words(withShown(hidden, [id('title')], true))).toBe('(notes) state (client) title');
  });
  it('new ones come last and only to be read, those that are shown already stay as they are', () => {
    expect(words(withShown(fields, [id('title'), id('notes'), id('due')], true))).toBe('title! state client! notes due');
  });
  it('move before another one or to the end', () => {
    expect(words(movedBefore(fields, id('client'), id('title')))).toBe('client! title! (notes) state');
    expect(words(movedBefore(fields, id('title'), null))).toBe('(notes) state client! title!');
    expect(words(movedBefore(fields, id('gone'), id('title')))).toBe(words(fields));
    expect(words(movedBefore(fields, id('title'), id('gone')))).toBe(words(fields));
  });
});
