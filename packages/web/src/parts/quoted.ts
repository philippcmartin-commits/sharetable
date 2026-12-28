import { list, t } from '@sharetable/shared';

/** One name in the quotes of the language. */
export const quoted = (name: string): string => t('"{name}"', { name });
/** "a", "b" and "c" */
export const quotedList = (names: readonly string[]): string => list(names.map(quoted));
