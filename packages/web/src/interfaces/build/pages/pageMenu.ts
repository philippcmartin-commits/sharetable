import { t } from '@sharetable/shared';
import type { Id, InterfaceSummary, PageSummary } from '@sharetable/shared';
import type { MenuItem } from '../../../parts/Menu.tsx';
import { tell } from '../../../parts/Toasts.tsx';
import { askPage } from '../../askPage.ts';
import { copyPage, movePage, removePage, takeBack } from './pageActions.ts';

/** What can be done with a page as a whole, in the sidebar and in the builder. */
export function pageMenu(baseId: Id<'base'>, inside: InterfaceSummary, page: PageSummary, { isPublished }: { isPublished: boolean }): MenuItem[] {
  const at = inside.pages.findIndex(({ id }) => id === page.id);
  const move = (before: Id<'page'> | null): void => { tell(movePage(baseId, inside.id, page.id, before)); };
  return [
    { label: t('Rename'), icon: 'pencil', line: true, onSelect: () => { askPage({ kind: 'renamePage', baseId, inside, page }); } },
    { label: t('Duplicate'), icon: 'copy', onSelect: () => { tell(copyPage(baseId, inside, page)); } },
    ...(at > 0 ? [{ label: t('Move up'), icon: 'up', onSelect: () => { move(inside.pages[at - 1]?.id ?? null); } } as const] : []),
    ...(at >= 0 && at < inside.pages.length - 1 ? [{ label: t('Move down'), icon: 'down', onSelect: () => { move(inside.pages[at + 2]?.id ?? null); } } as const] : []),
    { label: t('Take back from readers'), icon: 'eyeOff', line: true, why: isPublished ? undefined : t('It isn\'t published.'), onSelect: () => { tell(takeBack(baseId, inside.id, page)); } },
    { label: t('Delete'), icon: 'trash', danger: true, onSelect: () => { tell(removePage(baseId, inside, page)); } },
  ];
}
