import { t } from '@sharetable/shared';
import type { PageSummary } from '@sharetable/shared';
import styles from './Links.module.css';

/** The pages that are ticked, by ID. true: everybody may read the code of the extension that the page runs. */
export type ChosenPages = ReadonlyMap<string, boolean>;

export function PageChoice({ pages, chosen, isFixed, onChange }: { pages: readonly PageSummary[]; chosen: ChosenPages; /** Which ones is settled already. */ isFixed: boolean; onChange: (chosen: ChosenPages) => void }) {
  const withPage = (id: string, extension: boolean): ChosenPages => new Map(chosen).set(id, extension);
  const without = (id: string): ChosenPages => new Map([...chosen].filter(([one]) => one !== id));
  return (
    <fieldset className={styles['pages']}>
      <legend>{t('Pages')}</legend>
      {pages.map(({ id, name, type }) => (
        <div key={id}>
          <label className={styles['check']}><input type="checkbox" checked={chosen.has(id)} disabled={isFixed} onChange={({ target }) => { onChange(target.checked ? withPage(id, false) : without(id)); }} /><span>{name}</span></label>
          {type === 'extension' && chosen.has(id) && (
            <label className={styles['inner']}><input type="checkbox" checked={chosen.get(id)} onChange={({ target }) => { onChange(withPage(id, target.checked)); }} />
              <span>{t('Run its extension. Everybody with the link can read its code and the settings of this page, and later versions of it too.')}</span></label>
          )}
        </div>
      ))}
    </fieldset>
  );
}
