import { t } from '@sharetable/shared';
import type { Expression } from '@sharetable/shared';
import { Menu } from '../../parts/Menu.tsx';
import type { MenuItem } from '../../parts/Menu.tsx';
import { HELPERS, helpersFor, unwrapped, withHelper, withoutHelper } from './changes.ts';
import { pillName, pillText } from './pillNames.ts';
import { shapeOf } from './scope.ts';
import type { Scope } from './scope.ts';
import { UNKNOWN } from './shapes.ts';
import styles from './Values.module.css';

/** What can be done with a pill: change its value in plain words, choose another one, remove it. */
export function PillMenu({ anchor, scope, expression, onChange, onOther, onRemove, onClose }: {
  anchor: Element; scope: Scope; expression: Expression | undefined; onChange: (next: Expression) => void; onOther: () => void; onRemove: () => void; onClose: () => void;
}) {
  if (!expression) return null;
  const name = pillName(expression, scope);
  const { fns } = unwrapped(expression);
  const used = fns.map((fn, at): MenuItem => ({ label: t('Without "{change}"', { change: name.signs[at] ?? HELPERS.find((one) => one.fn === fn)?.sign ?? fn }), icon: 'undo', onSelect: () => {
    onChange(withoutHelper(expression, at)); } }));
  const offered = name.problem ? [] : helpersFor(shapeOf(expression, scope) ?? UNKNOWN).filter(({ fn }) => fn !== fns.at(-1));
  const items: MenuItem[] = [
    ...used, ...offered.map((helper, at): MenuItem => ({ label: helper.name, line: at === 0 && used.length > 0, onSelect: () => { onChange(withHelper(expression, helper)); } })),
    { label: t('Choose another value'), icon: 'bolt', line: used.length + offered.length > 0, onSelect: onOther }, { label: t('Remove'), icon: 'trash', danger: true, onSelect: onRemove },
  ];
  return <Menu anchor={anchor} label={t('Value')} items={items} onClose={onClose} head={<div className={styles['head']}><strong>{pillText(name)}</strong>{name.problem && <p
    className={styles['trouble']}>{name.problem}</p>}</div>} />;
}
