import { t } from '@sharetable/shared';

/** The colours that people can give to things, with their names. The values are in tokens.css. */
export const HUES = [
  ['red', t('Red')], ['orange', t('Orange')], ['yellow', t('Yellow')], ['green', t('Green')], ['teal', t('Teal')],
  ['blue', t('Blue')], ['purple', t('Purple')], ['pink', t('Pink')], ['brown', t('Brown')], ['gray', t('Grey')],
] as const;
