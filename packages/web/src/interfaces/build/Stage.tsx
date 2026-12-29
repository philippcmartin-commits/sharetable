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
import { ItemTools } from './dashboard/ItemTools.tsx';
import { scaleFor } from './dashboard/arrange.ts';
import { ITEM_WORDS } from './dashboard/words.ts';
import type { Arranging } from './dashboard/useArranging.ts';
import { formTopic } from './draft/formTopic.ts';
import styles from './Builder.module.css';

const NOWHERE = { recordId: null, item: null, filter: null };
/** The page in the middle, with real records. What somebody opens in it stays here and isn't in the address. */
export function Stage({ page, isDrawn, arranging, isPreview }: { page: PageDraft; /** It is what was changed last. */ isDrawn: boolean; arranging: Arranging; /** A form as it is filled in,
  instead of its questions. */ isPreview: boolean }) {
  const { base, interfaceId, pages, config, item, choose, open } = useBuilding();
  const [spot, setSpot] = useState<PageWay['spot']>(NOWHERE);
  const way = useMemo((): PageWay => {
    const to = (pageId: PageDraft['id']) => interfacePlace(base.id, { interfaceId, pageId, isBuilding: true });
    return { spot, go: (next) => { setSpot((now) => ({ ...now, ...next })); }, pages, openPage: (pageId) => { goTo(to(pageId)); }, addressOf: (pageId) => pathOf(to(pageId)) };
  }, [spot, base.id, interfaceId, pages]);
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
  const nameOf = (index: number): string => (config.type === 'dashboard' && (config.items[index]?.title.trim() || ITEM_WORDS[config.items[index]?.kind ?? 'text'])) || '';
  const picking = { picked: isDrawn ? item : null, onPick: choose, tools: (index: number) => <ItemTools index={index} name={nameOf(index)} arranging={arranging} />, grid: arranging.grid,
    drop: arranging.drop };
  return (
    <div ref={frame} className={styles['stage']}>
      <div className={styles['stage']} style={scale === 1 ? undefined : { zoom: scale }}>
        <Page page={{ ...page, config: arranging.sized(page.config) }} way={way} isDraft {...(isDashboard ? { picking } : {})} />
      </div>
    </div>
  );
}
