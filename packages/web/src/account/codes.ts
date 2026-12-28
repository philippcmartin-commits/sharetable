import { t } from '@sharetable/shared';

/** Groups a TOTP secret in blocks of four to type in. */
export const groupSecret = (secret: string): string => (secret.match(/.{1,4}/g) ?? []).join(' ');

/** The text of the downloaded recovery codes file. */
export const recoveryFileText = (codes: readonly string[]): string =>
  `${t('ShareTable recovery codes')}\n${t('Each code signs you in once.')}\n\n${codes.join('\n')}\n`;
