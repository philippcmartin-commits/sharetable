import type { PageType } from '@sharetable/shared';
import type { IconName } from '../parts/Icon.tsx';

export const PAGE_ICONS: Readonly<Record<PageType, IconName>> = { list: 'grid', dashboard: 'chart', record: 'longText', form: 'form', overview: 'home', extension: 'code' };
