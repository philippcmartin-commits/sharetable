
import type { FieldDescription, ReadCell } from '@sharetable/shared';
import { guessedOption, idOfNew, isNew } from './newItems.ts';

const withName = (value: unknown): value is { id: string; name: string } => typeof value === 'object' && value !== null && 'id' in value && 'name' in value;
/** How a value that was just entered will look, until the server has answered. undefined: only the server knows. */
export function guess(field: FieldDescription, value: unknown): ReadCell | undefined {
  if (value === null) return null;
  switch (field.type) {
    case 'text': case 'longText': case 'url': case 'email': case 'phone': case 'date': case 'dateTime': return typeof value === 'string' ? value : undefined;
    case 'number': case 'currency': case 'percent': case 'duration': case 'rating': return typeof value === 'number' ? value : undefined;
    case 'checkbox': return value === true ? true : null;
    case 'singleSelect': case 'multiSelect': {
      const { options } = field.options;
      let count = options.length;
      const find = (id: unknown) => {
        if (isNew(id)) { count += 1; return guessedOption(id.name, count - 1); }
        return options.find((option) => option.id === (withName(id) ? id.id : id));
      };
      if (!Array.isArray(value)) return find(value);
      const found = value.map(find);
      return found.every((option) => option !== undefined) ? found : undefined;
    }
    case 'link': {
      const all: unknown = Array.isArray(value) ? value.map((one: unknown) => (isNew(one) ? { id: idOfNew(one.name), name: one.name } : one)) : value;
      return (Array.isArray(all) ? all.every(withName) : withName(all)) ? all as ReadCell : undefined;
    }
    case 'singleUser': case 'multiUser': case 'attachment':
      return (Array.isArray(value) ? value.every(withName) : withName(value)) ? value as ReadCell : undefined;
    default: return undefined;
  }
}
