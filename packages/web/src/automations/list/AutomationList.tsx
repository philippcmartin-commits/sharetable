import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { AutomationSummary, BaseDescription, Id } from '@sharetable/shared';
import { names } from '../../look/names.ts';
import { Button } from '../../parts/Button.tsx';
import { Icon } from '../../parts/Icon.tsx';
import { MenuButton } from '../../parts/Menu.tsx';
import type { MenuItem } from '../../parts/Menu.tsx';
import { NameDialog } from '../../parts/NameDialog.tsx';
import { tell } from '../../parts/Toasts.tsx';
import { Go } from '../../shell/Go.tsx';
import { useDragOrder } from '../../shell/useDragOrder.ts';
import { basePlace } from '../../state/place.ts';
import { ScriptsMenu } from '../secrets/ScriptsMenu.tsx';
import { stateWords } from '../head/stateWords.ts';
import { TRIGGER_WORDS } from '../steps/stepWords.ts';
import { create, move, switchState } from './automationActions.ts';
import { rowWords, sectionsOf } from './sections.ts';
import type { Section } from './sections.ts';
import styles from './List.module.css';

const SEARCH_FROM = 8;
interface Around { base: BaseDescription; openId: Id<'automation'> | null; itemsFor: (one: AutomationSummary) => MenuItem[]; onChanged: () => void }
export function AutomationList({ all, onOpen, ...around }: Around & { all: readonly AutomationSummary[]; onOpen: (id: Id<'automation'>) => void }) {
  const { base, onChanged } = around;
  const [text, setText] = useState('');
  const [isNew, setNew] = useState(false);
  const sections = sectionsOf(all, text);
  return (
    <nav aria-label={t('Automations')} className={styles['list']}>
      <header><h2>{t('Automations')}</h2><span><Button icon="plus" onClick={() => { setNew(true); }}>{t('New')}</Button><ScriptsMenu base={base} /></span></header>
      {all.length > 0 && <Go to={basePlace(base.id, { part: 'automations', runs: 'all' })} className={styles['runs']}><Icon name="history" />{t('All runs')}</Go>}
      {all.length >= SEARCH_FROM && <input type="search" aria-label={t('Search automations')} placeholder={t('Search')} value={text} onChange={({ target }) => { setText(target.value); }} />}
      {sections.map((section) => <OneSection key={section.name} section={section} isAlone={sections.length === 1} {...around} />)}
      {all.length > 0 && sections.length === 0 && <p className={styles['none']}>{t('Nothing found.')}</p>}
      {isNew && <NameDialog title={t('New automation')} button={t('Create')} onClose={() => { setNew(false); }} onSave={async (name) => {
        const open = all.find(({ id }) => id === around.openId);
        const made = await create(base.id, name, open?.section ?? '');
        onChanged(); onOpen(made.id);
      }} />}
    </nav>
  );
}
function OneSection({ section: { name, automations }, isAlone, base, openId, itemsFor, onChanged }: Around & { section: Section; isAlone: boolean }) {
  const drag = useDragOrder(automations.map(({ id }) => id), (id, before) => { tell(move(base.id, id, before).then(onChanged)); });
  const title = name || t('Without a section');
  const now = Date.now();
  const place = (automationId: Id<'automation'>, runs: Id<'run'> | null = null) => basePlace(base.id, { part: 'automations', automationId, runs });
  return (
    <section aria-label={title}>
      {!(isAlone && name === '') && <h3>{title}</h3>}
      <ul>
        {automations.map((one) => {
          const words = rowWords(one, now);
          const isOn = one.state !== 'off';
          return (
            <li key={one.id} className={names(styles['row'], one.id === openId && styles['open'])} {...drag(one.id, automations.length > 1)}>
              <div className={styles['entry']}>
                <Icon name={one.trigger ? TRIGGER_WORDS[one.trigger].icon : 'bolt'} />
                <span>
                  <Go to={place(one.id)} className={styles['name']} current={one.id === openId}>{one.name}</Go>
                  <small className={words.isBad ? styles['bad'] : undefined}>
                    {words.runId ? <Go to={place(one.id, words.runId)} className={styles['last']} label={t('{text}, last run of {name}', { text: words.text, name: one.name })}>{words.text}</Go> : words.text}
                    {one.hasChanges && one.liveVersion !== null && ` · ${t('changes not published')}`}
                  </small>
                </span>
              </div>
              <button type="button" role="switch" aria-checked={isOn} aria-label={t('{name} is on', { name: one.name })} title={one.liveVersion === null ? t('Publish it first') : stateWords(one).short}
                disabled={one.liveVersion === null} className={styles['switch']}
                onClick={() => { tell(switchState(base.id, one, !isOn).then(onChanged)); }} />
              <MenuButton label={t('More about {name}', { name: one.name })} items={itemsFor(one)} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
