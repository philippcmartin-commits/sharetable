import { t, tCount } from '@toastable/shared';
import type { MenuItem } from '../parts/Menu.tsx';

/** null: this person may not, or it makes no sense here. */
export interface CellActions {
  onEdit: (() => void) | null; /** The address in the cell. */ link: string | null; onOpen: () => void;
  /** Puts the address of the record on the clipboard. */ onCopyLink: (() => void) | null; /** The comments of this one. */ onComments: (() => void) | null; comments: number;
  isChecked: boolean; onCheck: () => void; allChecked: boolean; onCheckAll: () => void;
  onAdd: (() => void) | null; onDuplicate: (() => void) | null; onDelete: (() => void) | null; /** Records that are copied or deleted: this one, or all with a tick. */ count: number; onColumnMenu: (() => void) | null;
  /** What a sync keeps from everybody is shown, with the reason. */ why?: { edit?: string | undefined; add?: string | undefined; remove?: string | undefined };
}
/** Everything that a click can do in a row, so that it can be done with the keyboard as well. */
export function cellMenu({ onEdit, link, onOpen, onCopyLink, onComments, comments, isChecked, onCheck, allChecked, onCheckAll, onAdd, onDuplicate, onDelete, count, onColumnMenu, why = {} }: CellActions): MenuItem[] {
  const closed = (label: string, icon: 'pencil' | 'plus' | 'trash', reason: string | undefined): MenuItem[] => (reason ? [{ label, icon, why: reason, onSelect: () => {} }] : []);
  return [
    { label: t('Open record'), icon: 'expand', hint: t('Space'), onSelect: onOpen },
    ...(onComments ? [{ label: comments > 0 ? tCount(comments, '{count} comment', '{count} comments') : t('Comments'), icon: 'comment' as const, onSelect: onComments }] : []),
    ...(onCopyLink ? [{ label: t('Copy link'), icon: 'link' as const, onSelect: onCopyLink }] : []),
    ...(onEdit ? [{ label: t('Edit cell'), icon: 'pencil' as const, hint: t('Enter'), onSelect: onEdit }] : closed(t('Edit cell'), 'pencil', why.edit)),
    ...(link !== null ? [{ label: t('Open link'), icon: 'link' as const, onSelect: () => { window.open(link, '_blank', 'noopener,noreferrer'); } }] : []),
    { label: isChecked ? t('Take the tick away') : t('Choose record'), icon: 'checkbox', hint: t('Shift+Space'), line: true, onSelect: onCheck },
    { label: allChecked ? t('Take all ticks away') : t('Choose all records'), icon: 'multiSelect', onSelect: onCheckAll },
    ...(onAdd ? [{ label: t('New record'), icon: 'plus' as const, hint: t('Shift+Enter'), line: true, onSelect: onAdd }] : closed(t('New record'), 'plus', why.add)),
    ...(onDuplicate ? [{ label: count > 1 ? tCount(count, 'Duplicate {count} record', 'Duplicate {count} records') : t('Duplicate record'), icon: 'copy' as const, onSelect: onDuplicate }] : []),
    ...(onColumnMenu ? [{ label: t('More about this column'), icon: 'down' as const, hint: t('Alt+Down'), onSelect: onColumnMenu }] : []),
    ...(onDelete ? [{ label: count > 1 ? tCount(count, 'Delete {count} record', 'Delete {count} records') : t('Delete record'), icon: 'trash' as const, danger: true, line: true, onSelect: onDelete }]
      : closed(t('Delete record'), 'trash', why.remove)),
  ];
}
interface GroupActions { isClosed: boolean; onToggle: () => void; onAdd: (() => void) | null }
export const groupMenu = ({ isClosed, onToggle, onAdd }: GroupActions): MenuItem[] => [
  { label: isClosed ? t('Open group') : t('Close group'), icon: isClosed ? 'right' : 'down', hint: t('Enter'), onSelect: onToggle },
  ...(onAdd ? [{ label: t('New record in this group'), icon: 'plus' as const, hint: t('Shift+Enter'), onSelect: onAdd }] : []),
];
