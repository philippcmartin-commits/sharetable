import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { t } from '@toastable/shared';
import type { PageDraft } from '@toastable/shared';
import { FormEditor } from '../../forms/build/FormEditor.tsx';
import { Empty } from '../../parts/Loading.tsx';
import { goTo, interfacePlace, pathOf } from '../../state/place.ts';
import { Page } from '../Page.tsx';
import { PageHead } from '../PageHead.tsx';
import type { PageWay } from '../way.ts';
import { useBuilding } from './building.ts';
import { BlankPage } from './dashboard/AddItem.tsx';
import { Placeholder } from './dashboard/Dragged.tsx';
import { ItemTools } from './dashboard/ItemTools.tsx';
import { scaleFor } from './dashboard/arrange.ts';
import { ITEM_WORDS } from './dashboard/words.ts';
import type { ItemAt } from './draft/again.ts';
import type { Arranging } from './dashboard/useArranging.ts';
import type { Dragging } from './dashboard/useDragging.ts';
import { again, itemsIn } from './draft/again.ts';
import { formTopic } from './draft/formTopic.ts';
import { useOpener, wantedOn } from './record/chosen.ts';
import styles from './Builder.module.css';

const NOWHERE = { recordId: null, item: null, filter: null };
/** The page in the middle, with real records. What somebody opens in it stays here and isn't in the address. */
export function Stage({ page, isDrawn, arranging, dragging, isPreview }: { page: PageDraft; /** It is what was changed last. */ isDrawn: boolean; arranging: Arranging; dragging: Dragging; /** A form as it is filled in,
  instead of its questions. */ isPreview: boolean }) {
  const { base, interfaceId, pages, config, item, choose, inDraft, open } = useBuilding();
  const drawn = itemsIn(page.config);
  const [{ spot, items }, setOpened] = useState<{ spot: PageWay['spot']; items: typeof drawn }>(() => ({ spot: { ...NOWHERE, recordId: wantedOn(page.id) }, items: drawn }));
  const drawnAt = (at: ItemAt): number | null => again(open.state.get().history, at, drawn);
  // What is open of an item stays open when that one stands elsewhere, and is closed when it is gone.
  if (items !== drawn) {
    const at = spot.item === null ? null : drawnAt({ items, index: spot.item });
    setOpened({ spot: at === spot.item ? spot : at === null ? NOWHERE : { ...spot, item: at }, items: drawn });
  }
  useOpener((at, recordId) => { setOpened({ spot: { item: at === null ? null : drawnAt({ items: itemsIn(config), index: at }), recordId, filter: null }, items: drawn }); });
  const way = useMemo((): PageWay => {
    const to = (pageId: PageDraft['id']) => interfacePlace(base.id, { interfaceId, pageId, isBuilding: true });
    return { spot, go: (next) => { setOpened((now) => ({ ...now, spot: { ...now.spot, ...next } })); }, pages, openPage: (pageId) => { goTo(to(pageId)); }, addressOf: (pageId) => pathOf(to(pageId)) };
  }, [spot, base.id, interfaceId, pages]);
  const sized = arranging.sized(page.config);
  // The same as long as nothing in it changes, so that lists don't begin anew with each place that something is dragged over.
  const shown = useMemo(() => ({ ...page, config: sized }), [page, sized]);
  const frame = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const isDashboard = config.type === 'dashboard';
  useLayoutEffect(() => {
    const element = frame.current;
    if (!element) return;
    const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
    const measure = (): void => { setScale(isDashboard ? scaleFor(element.clientWidth / rem) : 1); };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return () => { observer.disconnect(); };
  }, [isDashboard]);
  if (config.type === 'form' && !isPreview) {
    const table = base.tables.find(({ id }) => id === config.tableId);
    return (
      <div className={styles['stage']}>
        <PageHead name={page.name} description={config.description} />
        {table ? <FormEditor base={base} table={table} place={interfaceId} config={config} onChange={(changes) => { open.edit((now) => ({ ...now, ...changes }) as typeof now, t('the change of the form'), formTopic(config,
          changes)); }} />
          : <Empty title={t('No table')}><p>{t('The table of this form was deleted, or you can\'t open it. Choose another one in the settings.')}</p></Empty>}
      </div>
    );
  }
  const nameOf = (index: number): string => drawn[index]?.title.trim() || ITEM_WORDS[drawn[index]?.kind ?? 'text'];
  const { held } = dragging;
  const picking = {
    picked: isDrawn ? item : null, onPick: (index: number) => { const at = inDraft(index); if (at !== undefined) choose(at); }, grid: arranging.grid,
    tools: (index: number) => <ItemTools index={index} name={nameOf(index)} arranging={arranging} dragging={dragging} />,
    onHold: dragging.onTitle, orderOf: dragging.orderOf, lifted: held?.phase === 'held' ? held.from : null, placeholder: <Placeholder held={held} />, blank: <BlankPage dragging={dragging} />,
  };
  return (
    <div ref={frame} className={styles['stage']}>
      <div className={styles['stage']} style={scale === 1 ? undefined : { zoom: scale }}>
        <Page page={shown} way={way} isDraft {...(isDashboard ? { picking } : {})} />
      </div>
    </div>
  );
}
