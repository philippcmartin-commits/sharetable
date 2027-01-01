import { useEffect, useMemo, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { t } from '@toastable/shared';
import type { BaseDescription, InterfaceSummary, PageDraft } from '@toastable/shared';
import { ApiError } from '../../api/ApiError.ts';
import { call } from '../../api/call.ts';
import { tellLost } from '../../drafts/lost.ts';
import { useUndoKeys } from '../../drafts/useUndoKeys.ts';
import { useMedia } from '../../parts/useMedia.ts';
import { live } from '../../state/live.ts';
import { useStore } from '../../state/store.ts';
import { BuildingContext, focusSettings } from './building.ts';
import type { Building } from './building.ts';
import { AddItem } from './dashboard/AddItem.tsx';
import { Dragged } from './dashboard/Dragged.tsx';
import { useArranging } from './dashboard/useArranging.ts';
import { useDragging } from './dashboard/useDragging.ts';
import { again, itemsIn } from './draft/again.ts';
import type { ItemAt } from './draft/again.ts';
import { OpenPageDraft } from './draft/OpenPageDraft.ts';
import type { BuildPlace, Section } from './draft/places.ts';
import { shownPage } from './draft/shownPage.ts';
import { partAt } from './draft/used.ts';
import { BuilderHead } from './head/BuilderHead.tsx';
import { Notices } from './head/Notices.tsx';
import { RecordBuilding } from './record/RecordBuilding.tsx';
import { SettingsPanel } from './settings/SettingsPanel.tsx';
import { Stage } from './Stage.tsx';
import styles from './Builder.module.css';

const SOON_MS = 300;
/** Open from the beginning: what a page is about. The rest says in its line what is set. */
const OPEN_FIRST: readonly Section[] = ['records', 'chart', 'fields', 'pages', 'extension', 'tables'];
/** A page as readers will see it, and beside it the settings of the page or of what is chosen on it. */
export function Builder({ base, inside, first }: { base: BaseDescription; inside: InterfaceSummary; first: PageDraft }) {
  const params = { baseId: base.id, interfaceId: inside.id, pageId: first.id };
  const [open] = useState(() => { const made: OpenPageDraft = new OpenPageDraft(first, {
    read: () => call('readPageDraft', { params }), save: (draft, ifRevision) => call('updatePage', { params, body: { draft, ifRevision: String(ifRevision) } }),
  }, () => { tellLost(first.name, () => made); }); return made; });
  const state = useStore(open.state);
  const { view } = state;
  const config = state.history.now;
  const isForm = config.type === 'form';
  const isNarrow = useMedia('(max-width: 999px)');
  const isOver = isNarrow || isForm;
  const [isPanelOpen, setPanelOpen] = useState(!isOver);
  const [chosen, setChosen] = useState<ItemAt | null>(null);
  const [sections, setSections] = useState<Partial<Record<Section, boolean>>>({});
  const [wanted, setWanted] = useState<Section | null>(null);
  const [isGone, setGone] = useState(false);
  const [isPreview, setPreview] = useState(false);
  const [said, setSaid] = useState('');
  const items = itemsIn(config);
  const item = chosen && again(state.history, chosen, items);
  // It goes along with whatever changes the page, step by step, and nothing is chosen any more once it is gone.
  if (chosen && chosen.items !== items) setChosen(item === null ? null : { items, index: item });
  useEffect(() => { open.open(); return () => { void open.close(); }; }, [open]);
  useUndoKeys(open);
  const { baseId, interfaceId, pageId } = params;
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = (): void => {
      call('readPageDraft', { params: { baseId, interfaceId, pageId } }).then((next) => { setGone(false); open.update(next); }, (error: unknown) => { if (error instanceof ApiError
        && error.code === 'notFound') setGone(true); });
    };
    // Own changes are told too, and several come shortly after each other.
    const stop = live.listen((news) => { if (news.type === 'again' || news.type === 'access' || news.type === 'structure' || news.type === 'interfaces') { clearTimeout(timer);
      timer = setTimeout(read, SOON_MS); } });
    return () => { clearTimeout(timer); stop(); };
  }, [baseId, interfaceId, pageId, open]);

  const page = useMemo(() => shownPage(view, config), [view, config]);
  const isDrawn = page.config === config;
  const chooseAt = (next: number | null): void => { setChosen(next === null ? null : { items: itemsIn(open.draft), index: next }); };
  const choose = (next: number | null): void => { chooseAt(next); if (next !== null && !isOver) setPanelOpen(true); };
  const arranging = useArranging({ open, choose, drawn: page.config, isDrawn, onSaid: (text) => { setSaid((before) => (before === text ? `${text}\u00a0` : text)); } });
  const chooseSeen = (seen: ItemAt): void => { const next = again(open.state.get().history, seen); if (next !== null) choose(next); };
  const dragging = useDragging({ base, config, drawn: page.config, isDrawn, arranging, choose: chooseSeen });
  const building: Building = {
    base, inside, interfaceId, pageId, pages: inside.pages, open, state, config, item, choose,
    inDraft: (at) => (at === null ? null : again(open.state.get().history, { items: itemsIn(page.config), index: at }) ?? undefined),
    isOpen: (section) => sections[section] ?? (OPEN_FIRST.includes(section) || (section === 'about' && partAt(config, null) === null) || (section === 'layout' && item === null
      && config.type === 'dashboard')),
    setOpen: (section, isOpen) => { setSections((before) => ({ ...before, [section]: isOpen })); },
    goTo: ({ item: at, section }: BuildPlace) => {
      // What is missing is said about the version that was saved.
      chooseAt(at === null ? null : again(open.state.get().history, { items: itemsIn(view.config), index: at }));
      // The questions of a form have no group of settings: they are the page itself.
      if (section === 'questions') { setPreview(false); setPanelOpen(false); return; }
      setSections((before) => ({ ...before, [section]: true })); setPanelOpen(true); setWanted(section);
    },
    wanted, arrived: () => { setWanted(null); }, hasRoom: !isOver, openSettings: () => { setPanelOpen(true); },
  };
  const closePanel = (): void => { setPanelOpen(false); focusSettings(); };
  const onKeyDown = (event: KeyboardEvent): void => { if (event.key === 'Escape' && !event.defaultPrevented && isPanelOpen && isOver) closePanel(); };
  return (
    <BuildingContext value={building}><RecordBuilding>
      <div className={styles['builder']} data-settings={isPanelOpen ? (isOver ? 'over' : 'beside') : undefined}>
        <BuilderHead isPanelOpen={isPanelOpen} onPanel={() => { if (isPanelOpen) closePanel(); else setPanelOpen(true); }} isPreview={isPreview} onPreview={isForm ? setPreview : null} />
        <div className={styles['below']}>
          <div className={styles['middle']}>
            <Notices isGone={isGone} />
            {config.type === 'dashboard' && <div className={styles['tools']}><AddItem dragging={dragging} /></div>}
            <Stage page={page} isDrawn={isDrawn} arranging={arranging} dragging={dragging} isPreview={isPreview} />
          </div>
          {isPanelOpen && <aside aria-label={t('Settings of the page')} className={styles['settings']} onKeyDown={onKeyDown}><SettingsPanel arranging={arranging} onClose={closePanel} /></aside>}
        </div>
      </div>
      <Dragged dragging={dragging} />
      <p role="status" className="unseen">{said}</p>
      <p id="arranging-keys" className="unseen">{t('Arrow keys move it, arrow keys with Shift change its size, Delete takes it off the dashboard.')}</p>
    </RecordBuilding></BuildingContext>
  );
}
