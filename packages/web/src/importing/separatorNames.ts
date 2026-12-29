import { t } from '@toastable/shared';
import type { Separator } from '@toastable/shared';

/** What stands between two values of a row, for a list to choose from. */
export const SEPARATOR_NAMES = [[',', t('Comma')], [';', t('Semicolon')], ['\t', t('Tab|separator')], ['|', t('Pipe')]] as const satisfies readonly (readonly [Separator, string])[];
