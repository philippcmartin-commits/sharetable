import { t } from '@toastable/shared';
import type { InterfacePicture } from '@toastable/shared';

/** What the drawings for interfaces and bases are called. */
export const ICON_NAMES: Readonly<Record<NonNullable<InterfacePicture>['icon'], string>> = {
  screen: t('Screen'), chart: t('Chart'), people: t('People'), person: t('Person'), calendar: t('Calendar'), kanban: t('Board'), gallery: t('Gallery'), table: t('Table'), form: t('Form'), star: t('Star'),
  mail: t('Letter'), phone: t('Phone|picture'), currency: t('Money|picture'), clock: t('Clock'), checkbox: t('Check mark'), clipboard: t('Clipboard'),
};
