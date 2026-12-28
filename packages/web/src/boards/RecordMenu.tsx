import type { MouseEvent } from 'react';
import { t } from '@sharetable/shared';
import type { BaseDescription, Id, TableDescription } from '@sharetable/shared';
import { Menu } from '../parts/Menu.tsx';
import type { MenuItem } from '../parts/Menu.tsx';
import { whyNoDelete } from '../syncs/signs.ts';
import { mayDuplicate } from '../table/duplicating.ts';
import { cardAt } from './cards/Card.tsx';
import type { BoardActions } from './useBoard.ts';

export interface MenuAt { anchor: Element | DOMRect; id: string }
/** Where the menu of a right click or of the menu key belongs. null: not on a record, so the browser shows its own. */
export function menuAt(event: MouseEvent): MenuAt | null {
  const card = cardAt(event.target);
  if (!card) return null;
  event.preventDefault();
  return { anchor: event.clientX ? new DOMRect(event.clientX, event.clientY, 0, 0) : card.element, id: card.id };
}
interface Props {
  at: MenuAt; base: Pick<BaseDescription, 'id'>; table: TableDescription; actions: BoardActions; onOpen: (recordId: Id<'record'>) => void; onClose: () => void;
  /** What only this board can do with a record. */ children?: readonly MenuItem[];
}
/** What can be done with a record, in every board the same with more in between. */
export function RecordMenu({ at, base, table, actions, onOpen, onClose, children = [] }: Props) {
  return (
    <Menu anchor={at.anchor} label={t('Record')} onClose={onClose} items={[
      { label: t('Open record'), icon: 'expand', hint: t('Enter'), onSelect: () => { onOpen(at.id as Id<'record'>); } }, ...children,
      ...(mayDuplicate(table, base.id) ? [{ label: t('Duplicate record'), icon: 'copy' as const, line: true, onSelect: () => { void actions.duplicate(at.id); } }] : []),
      ...(table.permissions.includes('record.delete') ? [{ label: t('Delete record'), icon: 'trash' as const, danger: true, line: true, onSelect: () => { void actions.remove(at.id); } }]
        : whyNoDelete(table) ? [{ label: t('Delete record'), icon: 'trash' as const, line: true, why: whyNoDelete(table), onSelect: () => {} }] : []),
    ]} />
  );
}
