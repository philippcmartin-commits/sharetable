import { t } from '@toastable/shared';
import type { DashboardItem } from '@toastable/shared';

/** What something on a dashboard is, inside a sentence. */
export const ITEM_WORDS: Readonly<Record<DashboardItem['kind'], string>> = { number: t('number'), chart: t('chart'), list: t('list'), text: t('text'), button: t('button') };
export const HEIGHT_WORDS: Readonly<Record<DashboardItem['height'], string>> = { low: t('low|height'), medium: t('medium|height'), high: t('high|height') };
