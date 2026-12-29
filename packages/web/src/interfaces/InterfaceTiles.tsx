import type { InterfaceSummary } from '@toastable/shared';
import { Go } from '../shell/Go.tsx';
import { interfacePlace } from '../state/place.ts';
import { InterfaceMark } from './InterfaceMark.tsx';
import styles from './InterfaceTiles.module.css';

/** Interfaces to choose from, each with what it is for. */
export const InterfaceTiles = ({ interfaces }: { interfaces: readonly InterfaceSummary[] }) => (
  <ul className={styles['tiles']}>
    {interfaces.map((one) => { const { id, baseId, name, description, pages } = one; return (
      <li key={id}><Go to={interfacePlace(baseId, { interfaceId: id, pageId: pages[0]?.id ?? null })}>
        <InterfaceMark of={one} /><span><strong>{name}</strong>{description.trim() !== '' && <small>{description}</small>}</span>
      </Go></li>
    ); })}
  </ul>
);
